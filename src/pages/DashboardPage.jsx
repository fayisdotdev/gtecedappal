import { useEffect, useMemo, useState } from "react";
import { Activity, BookOpen, CalendarDays, Clock3, GraduationCap, ShieldCheck, Users } from "lucide-react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase.js";
import { useAuth } from "../lib/AuthContext.jsx";
import { formatDate, formatHours, isEffectivelyLocked, localDateString, ROLE_LABELS } from "../lib/domain.js";
import { EmptyState, ErrorState, LoadingState, PageHeader, StatCard } from "../components/ui.jsx";

function sumAttendance(rows) {
  const eligible = rows.filter((row) => row.status !== "excused");
  const present = eligible.filter((row) => row.status === "present" || row.status === "late");
  const scheduledMinutes = eligible.reduce((sum, row) => sum + Number(row.duration_minutes || 0), 0);
  const presentMinutes = present.reduce((sum, row) => sum + Number(row.duration_minutes || 0), 0);
  return {
    count: eligible.length ? Math.round((present.length / eligible.length) * 100) : 0,
    hours: scheduledMinutes ? Math.round((presentMinutes / scheduledMinutes) * 100) : 0,
    scheduledMinutes,
    presentMinutes,
  };
}

export default function DashboardPage() {
  const { profile } = useAuth();
  const [data, setData] = useState({ departments: [], batches: [], rows: [], students: 0, staff: 0, requests: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const today = localDateString();
      const trailingDate = new Date();
      trailingDate.setDate(trailingDate.getDate() - 30);
      const since = localDateString(trailingDate);
      const [departments, batches, rows, students, staff, requests] = await Promise.all([
        supabase.from("departments").select("id, name, code, is_active").eq("is_active", true).order("name"),
        supabase.from("batches").select("id, department_id, course_id, teacher_id, batch_name, is_active").eq("is_active", true).order("batch_name"),
        supabase.from("attendance_report_rows").select("session_id, session_date, duration_minutes, department_id, batch_id, student_id, full_name, status").gte("session_date", since).lte("session_date", today),
        supabase.from("students").select("id", { count: "exact", head: true }).eq("is_active", true),
        supabase.from("profiles").select("id", { count: "exact", head: true }).eq("is_active", true),
        supabase.from("attendance_override_requests").select("id, status, created_at").eq("status", "pending"),
      ]);
      for (const result of [departments, batches, rows, students, staff, requests]) {
        if (result.error) throw result.error;
      }
      setData({
        departments: departments.data ?? [],
        batches: batches.data ?? [],
        rows: rows.data ?? [],
        students: students.count ?? 0,
        staff: staff.count ?? 0,
        requests: requests.data ?? [],
      });
    } catch (loadError) {
      setError(loadError.message || "Dashboard data could not be loaded.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, [profile.id]);

  const todayRows = useMemo(() => data.rows.filter((row) => row.session_date === localDateString()), [data.rows]);
  const todayRate = sumAttendance(todayRows);
  const departmentStats = data.departments.map((department) => {
    const rows = todayRows.filter((row) => row.department_id === department.id);
    return { ...department, ...sumAttendance(rows), total: rows.length };
  });
  const lowAttendance = useMemo(() => {
    const grouped = new Map();
    for (const row of data.rows) {
      const current = grouped.get(row.student_id) ?? { name: row.full_name, rows: [] };
      current.rows.push(row);
      grouped.set(row.student_id, current);
    }
    return [...grouped.entries()]
      .map(([id, value]) => ({ id, name: value.name, ...sumAttendance(value.rows) }))
      .filter((student) => student.scheduledMinutes > 0 && student.hours < 75)
      .sort((a, b) => a.hours - b.hours)
      .slice(0, 5);
  }, [data.rows]);

  if (loading) return <LoadingState />;
  if (error) return <ErrorState error={error} onRetry={load} />;

  const isTeacher = profile.role === "teacher";
  const isHod = profile.role === "hod";
  return (
    <>
      <PageHeader
        eyebrow={formatDate(localDateString())}
        title={`Good day, ${profile.full_name.split(" ")[0]}`}
        description={`${ROLE_LABELS[profile.role]} workspace · ${isTeacher ? "Your assigned classes at a glance." : "A clear view of today's institutional activity."}`}
        actions={<span className="status-pill"><span className="status-dot" /> Live overview</span>}
      />

      {isTeacher ? (
        <TeacherOverview batches={data.batches} />
      ) : isHod ? (
        <HodOverview departmentStats={departmentStats} requests={data.requests} batches={data.batches} />
      ) : (
        <>
          <section className="stats-grid">
            <StatCard label="Active students" value={data.students} note="Across active enrollments" icon={GraduationCap} tone="violet" />
            <StatCard label="Active staff" value={data.staff} note="Approved profiles" icon={Users} tone="blue" />
            <StatCard label="Today's attendance" value={`${todayRate.hours}%`} note="Weighted by contact hours" icon={Activity} tone="green" />
            <StatCard label="Sessions today" value={new Set(todayRows.map((row) => row.session_id)).size} note={`${data.batches.length} active batches`} icon={CalendarDays} tone="amber" />
          </section>
          <section className="dashboard-grid">
            <div className="panel department-panel">
              <div className="panel-heading">
                <div><p className="eyebrow">TODAY</p><h2>Departments</h2></div>
                <span className="muted">{departmentStats.length} active</span>
              </div>
              {departmentStats.length === 0 ? <EmptyState icon={BookOpen} title="No departments yet" description="Create a department to start organizing courses and batches." /> : (
                <div className="department-bars">
                  {departmentStats.map((department) => (
                    <div className="department-bar-row" key={department.id}>
                      <div className="department-bar-label"><strong>{department.name}</strong><span>{department.total ? `${department.hours}% · ${department.total} marks` : "No sessions yet"}</span></div>
                      <div className="bar-track"><span style={{ width: `${department.hours}%` }} /></div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="panel alerts-panel">
              <div className="panel-heading">
                <div><p className="eyebrow">ATTENTION</p><h2>Low attendance</h2></div>
                <span className="alert-count">{lowAttendance.length}</span>
              </div>
              <p className="panel-hint">Below 75% of scheduled contact hours in the last 30 days.</p>
              {lowAttendance.length === 0 ? <EmptyState icon={ShieldCheck} title="No alerts right now" description="Students below the attendance threshold will appear here." /> : (
                <div className="alert-list">
                  {lowAttendance.map((student) => <div className="alert-row" key={student.id}><span className="avatar avatar-small">{student.name?.slice(0, 1)}</span><strong>{student.name}</strong><span className="alert-percent">{student.hours}%</span></div>)}
                </div>
              )}
            </div>
          </section>
          {profile.role === "manager" && data.requests.length > 0 && (
            <div className="info-banner"><Clock3 size={18} /><span>{data.requests.length} attendance override request(s) are waiting for review.</span><Link to="/attendance">Review sessions</Link></div>
          )}
        </>
      )}
    </>
  );
}

function TeacherOverview({ batches }) {
  const { profile } = useAuth();
  const [assigned, setAssigned] = useState([]);
  const [courses, setCourses] = useState({});
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([
      supabase.from("batches").select("id, department_id, course_id, batch_name, schedule_info, academic_year").eq("is_active", true).order("batch_name"),
      supabase.from("courses").select("id, name"),
    ]).then(([batchResult, courseResult]) => {
      if (!active) return;
      if (batchResult.error) throw batchResult.error;
      if (courseResult.error) throw courseResult.error;
      setAssigned(batchResult.data ?? []);
      setCourses(Object.fromEntries((courseResult.data ?? []).map((course) => [course.id, course.name])));
    }).catch((loadError) => {
      if (active) setError(loadError.message);
    });
    return () => { active = false; };
  }, [profile.id, batches]);

  return (
    <section className="panel teacher-batches-panel">
      <div className="panel-heading">
        <div><p className="eyebrow">YOUR CLASSES</p><h2>My assigned batches</h2></div>
        <span className="muted">{assigned.length} active</span>
      </div>
      {error && <p className="inline-error">{error}</p>}
      {assigned.length === 0 ? <EmptyState icon={BookOpen} title="No batches assigned yet" description="Ask your department head or manager to assign a batch to you." /> : (
        <div className="batch-card-grid">
          {assigned.map((batch) => (
            <article className="batch-card" key={batch.id}>
              <div className="batch-card-top"><span className="batch-icon"><BookOpen size={19} /></span><span className="batch-year">{batch.academic_year || "Current year"}</span></div>
              <h3>{batch.batch_name}</h3>
              <p>{courses[batch.course_id] || "Course"}{batch.schedule_info ? ` · ${batch.schedule_info}` : ""}</p>
              <Link className="button button-primary button-full" to={`/attendance?batch=${batch.id}`}>Start attendance session <ArrowRightIcon /></Link>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

function ArrowRightIcon() {
  return <span aria-hidden="true">→</span>;
}

function HodOverview({ departmentStats, requests, batches }) {
  const { profile } = useAuth();
  const ownBatches = batches.filter((batch) => batch.is_active && batch.department_id === profile.department_id);
  const ownStats = departmentStats.find((department) => department.id === profile.department_id);
  return (
    <>
      <section className="stats-grid">
        <StatCard label="Department attendance" value={`${ownStats?.hours ?? 0}%`} note="Weighted contact hours today" icon={Activity} tone="green" />
        <StatCard label="Active batches" value={ownBatches.length} note="Scheduled for your department" icon={BookOpen} tone="violet" />
        <StatCard label="Override requests" value={requests.length} note="Pending review" icon={Clock3} tone="amber" />
      </section>
      <div className="info-banner"><ShieldCheck size={18} /><span>Attendance approvals and reports are limited to your assigned department.</span><Link to="/reports">Open department reports</Link></div>
    </>
  );
}
