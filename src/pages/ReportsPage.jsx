import { useEffect, useMemo, useState } from "react";
import { Download, Filter, Users } from "lucide-react";
import { supabase } from "../lib/supabase.js";
import { useAuth } from "../lib/AuthContext.jsx";
import { formatHours, localDateString } from "../lib/domain.js";
import { EmptyState, ErrorState, FormField, LoadingState, PageHeader } from "../components/ui.jsx";

function safeCsvCell(value) {
  const text = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

export default function ReportsPage() {
  const { profile } = useAuth();
  const [departments, setDepartments] = useState([]);
  const [batches, setBatches] = useState([]);
  const [rows, setRows] = useState([]);
  const [departmentId, setDepartmentId] = useState(profile.department_id || "");
  const [batchId, setBatchId] = useState("");
  const [fromDate, setFromDate] = useState(() => {
    const date = new Date();
    date.setDate(date.getDate() - 30);
    return localDateString(date);
  });
  const [toDate, setToDate] = useState(localDateString());
  const [studentQuery, setStudentQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const [departmentResult, batchResult] = await Promise.all([
        supabase.from("departments").select("id, name, code, is_active").eq("is_active", true).order("name"),
        supabase.from("batches").select("id, department_id, batch_name, is_active").eq("is_active", true).order("batch_name"),
      ]);
      if (departmentResult.error) throw departmentResult.error;
      if (batchResult.error) throw batchResult.error;
      setDepartments(departmentResult.data ?? []);
      setBatches(batchResult.data ?? []);

      const reportRows = [];
      for (let offset = 0; ; offset += 1000) {
        let reportQuery = supabase.from("attendance_report_rows").select("session_id, session_date, duration_minutes, department_id, batch_id, batch_name, course_name, student_id, full_name, roll_number, status");
        if (fromDate) reportQuery = reportQuery.gte("session_date", fromDate);
        if (toDate) reportQuery = reportQuery.lte("session_date", toDate);
        if (profile.role === "hod") reportQuery = reportQuery.eq("department_id", profile.department_id);
        if (departmentId) reportQuery = reportQuery.eq("department_id", departmentId);
        if (batchId) reportQuery = reportQuery.eq("batch_id", batchId);
        const { data, error: reportError } = await reportQuery.order("session_date", { ascending: false }).range(offset, offset + 999);
        if (reportError) throw reportError;
        reportRows.push(...(data ?? []));
        if (!data || data.length < 1000) break;
      }
      setRows(reportRows);
    } catch (loadError) {
      setError(loadError.message || "Attendance report could not be loaded.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, [profile.id, departmentId, batchId, fromDate, toDate]);

  const availableBatches = batches.filter((batch) => !departmentId || batch.department_id === departmentId);
  const report = useMemo(() => {
    const search = studentQuery.trim().toLowerCase();
    const filtered = rows.filter((row) => !search || [row.full_name, row.roll_number, row.course_name, row.batch_name].some((value) => value?.toLowerCase().includes(search)));
    const grouped = new Map();
    for (const row of filtered) {
      const record = grouped.get(row.student_id) ?? {
        student_id: row.student_id,
        full_name: row.full_name,
        roll_number: row.roll_number,
        department_id: row.department_id,
        sessions: new Set(),
        attendedSessions: new Set(),
        scheduledMinutes: 0,
        attendedMinutes: 0,
        batches: new Set(),
      };
      if (row.status !== "excused") {
        record.sessions.add(row.session_id);
        record.scheduledMinutes += Number(row.duration_minutes);
      }
      if (row.status === "present" || row.status === "late") {
        record.attendedSessions.add(row.session_id);
        record.attendedMinutes += Number(row.duration_minutes);
      }
      record.batches.add(row.batch_name);
      grouped.set(row.student_id, record);
    }
    return [...grouped.values()].map((record) => ({
      ...record,
      sessionPercent: record.sessions.size ? Math.round((record.attendedSessions.size / record.sessions.size) * 100) : null,
      hourPercent: record.scheduledMinutes ? Math.round((record.attendedMinutes / record.scheduledMinutes) * 100) : null,
    })).sort((a, b) => (a.hourPercent ?? 101) - (b.hourPercent ?? 101) || a.full_name.localeCompare(b.full_name));
  }, [rows, studentQuery]);

  const totals = report.reduce((total, item) => ({
    students: total.students + 1,
    attendedMinutes: total.attendedMinutes + item.attendedMinutes,
    scheduledMinutes: total.scheduledMinutes + item.scheduledMinutes,
    attendedSessions: total.attendedSessions + item.attendedSessions.size,
    scheduledSessions: total.scheduledSessions + item.sessions.size,
  }), { students: 0, attendedMinutes: 0, scheduledMinutes: 0, attendedSessions: 0, scheduledSessions: 0 });
  const totalHoursRate = totals.scheduledMinutes ? Math.round(totals.attendedMinutes / totals.scheduledMinutes * 100) : 0;

  function exportCsv() {
    const header = ["Roll number", "Student", "Sessions attended", "Sessions scheduled", "Session attendance %", "Hours attended", "Hours scheduled", "Contact-hour attendance %", "Batches"];
    const data = report.map((item) => [
      item.roll_number,
      item.full_name,
      item.attendedSessions.size,
      item.sessions.size,
      item.sessionPercent == null ? "" : `${item.sessionPercent}%`,
      (item.attendedMinutes / 60).toFixed(2),
      (item.scheduledMinutes / 60).toFixed(2),
      item.hourPercent == null ? "" : `${item.hourPercent}%`,
      [...item.batches].join("; "),
    ]);
    const csv = [header, ...data].map((line) => line.map(safeCsvCell).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `attendance-report-${fromDate}-to-${toDate}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  if (loading) return <LoadingState label="Calculating attendance reports…" />;
  if (error) return <ErrorState error={error} onRetry={load} />;

  return (
    <>
      <PageHeader eyebrow="REPORTING & INSIGHTS" title="Attendance reports" description="Compare session participation with actual contact hours across the selected period." actions={<button className="button button-primary" onClick={exportCsv} disabled={!report.length}><Download size={17} />Export CSV</button>} />
      <section className="report-summary">
        <article><span>Students in report</span><strong>{totals.students}</strong></article>
        <article><span>Sessions attended</span><strong>{totals.attendedSessions}</strong></article>
        <article><span>Contact hours attended</span><strong>{formatHours(totals.attendedMinutes)}</strong></article>
        <article><span>Weighted attendance</span><strong>{totalHoursRate}%</strong></article>
      </section>
      <section className="panel report-panel">
        <div className="report-filters">
          <div className="filter-title"><Filter size={17} /><strong>Filter report</strong></div>
          <div className="report-filter-grid">
            <FormField label="Department"><select value={departmentId} disabled={profile.role === "hod"} onChange={(event) => { setDepartmentId(event.target.value); setBatchId(""); }}><option value="">All departments</option>{departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}</select></FormField>
            <FormField label="Batch"><select value={batchId} onChange={(event) => setBatchId(event.target.value)}><option value="">All batches</option>{availableBatches.map((batch) => <option key={batch.id} value={batch.id}>{batch.batch_name}</option>)}</select></FormField>
            <FormField label="From"><input type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} /></FormField>
            <FormField label="To"><input type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} /></FormField>
            <FormField label="Student"><input value={studentQuery} onChange={(event) => setStudentQuery(event.target.value)} placeholder="Name or roll number" /></FormField>
          </div>
        </div>
        {report.length === 0 ? <EmptyState icon={Users} title="No attendance records in this range" description="Try widening the date range or changing your filters." /> : (
          <div className="table-scroll"><table><thead><tr><th>Student</th><th>Sessions attended</th><th>Session %</th><th>Hours attended</th><th>Contact-hour %</th><th>Batch</th></tr></thead>
            <tbody>{report.map((student) => <tr key={student.student_id}>
              <td><div className="table-person"><span className="avatar avatar-small">{student.full_name?.slice(0, 1)}</span><div><strong>{student.full_name}</strong><small>{student.roll_number || "No roll number"}</small></div></div></td>
              <td>{student.attendedSessions.size} / {student.sessions.size}</td>
              <td><span className={`tag ${student.sessionPercent != null && student.sessionPercent < 75 ? "tag-red" : "tag-green"}`}>{student.sessionPercent == null ? "—" : `${student.sessionPercent}%`}</span></td>
              <td>{formatHours(student.attendedMinutes)} / {formatHours(student.scheduledMinutes)}</td>
              <td><span className={`tag ${student.hourPercent != null && student.hourPercent < 75 ? "tag-red" : "tag-green"}`}>{student.hourPercent == null ? "—" : `${student.hourPercent}%`}</span></td>
              <td>{[...student.batches].join(", ")}</td>
            </tr>)}</tbody>
          </table></div>
        )}
        <p className="report-footnote">Excused records are excluded from attendance denominators. Contact-hour totals use each session’s recorded duration.</p>
      </section>
    </>
  );
}
