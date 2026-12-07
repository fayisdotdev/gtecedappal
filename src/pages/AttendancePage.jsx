import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { CalendarDays, Check, Clock3, LockKeyhole, UnlockKeyhole, Users } from "lucide-react";
import { supabase } from "../lib/supabase.js";
import { useAuth } from "../lib/AuthContext.jsx";
import { errorText, formatDate, formatHours, isEffectivelyLocked, localDateString } from "../lib/domain.js";
import { useToast } from "../components/Toast.jsx";
import { EmptyState, ErrorState, FormField, LoadingState, PageHeader } from "../components/ui.jsx";

const STATUS_OPTIONS = [
  { value: "present", label: "Present", className: "mark-present" },
  { value: "absent", label: "Absent", className: "mark-absent" },
  { value: "late", label: "Late", className: "mark-late" },
  { value: "excused", label: "Excused", className: "mark-excused" },
];

export default function AttendancePage() {
  const { profile } = useAuth();
  const { notify } = useToast();
  const [searchParams] = useSearchParams();
  const canControl = ["manager", "hod"].includes(profile.role);
  const [batches, setBatches] = useState([]);
  const [selectedBatch, setSelectedBatch] = useState(searchParams.get("batch") || "");
  const [students, setStudents] = useState([]);
  const [statuses, setStatuses] = useState({});
  const [sessions, setSessions] = useState([]);
  const [courses, setCourses] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [sessionDate, setSessionDate] = useState(localDateString());
  const [editingSession, setEditingSession] = useState(null);
  const [startTime, setStartTime] = useState("09:00");
  const [duration, setDuration] = useState(90);
  const [mode, setMode] = useState("regular_90m");
  const [topic, setTopic] = useState("");
  const [remarks, setRemarks] = useState({});
  const [reasonBySession, setReasonBySession] = useState({});
  const [loading, setLoading] = useState(true);
  const [studentsLoading, setStudentsLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const [batchResult, sessionResult, courseResult, departmentResult] = await Promise.all([
        supabase.from("batches").select("id, department_id, course_id, teacher_id, batch_name, schedule_info, academic_year").eq("is_active", true).order("batch_name"),
        supabase.from("attendance_sessions").select("id, batch_id, teacher_id, session_date, start_time, end_time, duration_minutes, session_mode, topic_covered, is_locked, lock_override_until, created_at").order("session_date", { ascending: false }).limit(50),
        supabase.from("courses").select("id, name"),
        supabase.from("departments").select("id, name, code").eq("is_active", true),
      ]);
      for (const result of [batchResult, sessionResult, courseResult, departmentResult]) {
        if (result.error) throw result.error;
      }
      const nextBatches = batchResult.data ?? [];
      setBatches(nextBatches);
      setSessions(sessionResult.data ?? []);
      setCourses(courseResult.data ?? []);
      setDepartments(departmentResult.data ?? []);
      if (!selectedBatch && profile.role === "teacher") {
        setSelectedBatch(nextBatches[0]?.id ?? "");
      }
    } catch (loadError) {
      setError(errorText(loadError));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, [profile.id]);

  useEffect(() => {
    if (!selectedBatch) {
      setStudents([]);
      setStatuses({});
      return undefined;
    }
    let active = true;
    setStudentsLoading(true);
    const savedSession = editingSession?.batch_id === selectedBatch && editingSession?.session_date === sessionDate
      ? editingSession
      : null;
    Promise.all([
      supabase.from("batch_enrollments").select("student_id").eq("batch_id", selectedBatch).eq("is_active", true),
      savedSession
        ? supabase.from("attendance_records").select("student_id, status, remarks").eq("session_id", savedSession.id)
        : Promise.resolve({ data: [], error: null }),
    ]).then(async ([enrollmentResult, recordResult]) => {
      if (enrollmentResult.error) throw enrollmentResult.error;
      if (recordResult.error) throw recordResult.error;
      const ids = (enrollmentResult.data ?? []).map((item) => item.student_id);
      if (!ids.length) {
        if (active) {
          setStudents([]);
          setStatuses({});
        }
        return;
      }
      const { data: studentRows, error: studentError } = await supabase.from("students").select("id, roll_number, full_name").in("id", ids).order("full_name");
      if (studentError) throw studentError;
      if (!active) return;
      setStudents(studentRows ?? []);
      const saved = new Map((recordResult.data ?? []).map((row) => [row.student_id, row]));
      setStatuses(Object.fromEntries(ids.map((id) => [id, saved.get(id)?.status || "present"])));
      setRemarks(Object.fromEntries(ids.map((id) => [id, saved.get(id)?.remarks || ""])));
    }).catch((loadError) => {
      if (active) notify(loadError.message || "Could not load batch students.", "error");
    }).finally(() => {
      if (active) setStudentsLoading(false);
    });
    return () => { active = false; };
  }, [selectedBatch, sessionDate, editingSession, notify]);

  const selected = batches.find((batch) => batch.id === selectedBatch);
  const assignedBatches = useMemo(() => batches, [batches]);

  function chooseDuration(value, sessionMode) {
    setDuration(value);
    setMode(sessionMode);
  }

  function changeCustomDuration(value) {
    const minutes = Number(value);
    setDuration(minutes);
    setMode(minutes === 90 ? "regular_90m" : minutes >= 360 ? "full_day" : "extended");
  }

  function setAllPresent() {
    setStatuses(Object.fromEntries(students.map((student) => [student.id, "present"])));
  }

  async function submitSession(event) {
    event.preventDefault();
    if (!selectedBatch || students.length === 0) return;
    setBusy(true);
    try {
      const records = students.map((student) => ({
        student_id: student.id,
        status: statuses[student.id] || "present",
        remarks: remarks[student.id] || "",
      }));
      const { error: rpcError } = editingSession
        ? await supabase.rpc("edit_attendance_records", {
            p_session_id: editingSession.id,
            p_records: records,
          })
        : await supabase.rpc("create_attendance_session", {
            p_batch_id: selectedBatch,
            p_session_date: sessionDate,
            p_start_time: startTime,
            p_duration_minutes: Number(duration),
            p_session_mode: mode,
            p_topic_covered: topic.trim(),
            p_records: records,
          });
      if (rpcError) throw rpcError;
      notify(editingSession ? "Attendance changes saved." : `Attendance saved for ${students.length} students.`);
      setEditingSession(null);
      setTopic("");
      setRemarks({});
      await load();
    } catch (submitError) {
      notify(errorText(submitError), "error");
    } finally {
      setBusy(false);
    }
  }

  function editSession(session) {
    setEditingSession(session);
    setSelectedBatch(session.batch_id);
    setSessionDate(session.session_date);
    setStartTime(session.start_time.slice(0, 5));
    setDuration(session.duration_minutes);
    setMode(session.session_mode);
    setTopic(session.topic_covered || "");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function startNewSession() {
    setEditingSession(null);
    setSessionDate(localDateString());
    setStartTime("09:00");
    setDuration(90);
    setMode("regular_90m");
    setTopic("");
    setRemarks({});
    setStatuses(Object.fromEntries(students.map((student) => [student.id, "present"])));
  }

  async function unlock(session) {
    const reason = reasonBySession[session.id]?.trim();
    if (!reason) {
      notify("Add a reason before unlocking a session.", "error");
      return;
    }
    setBusy(true);
    try {
      const { error: rpcError } = await supabase.rpc("override_attendance_session", {
        p_session_id: session.id,
        p_reason: reason,
        p_unlock: true,
      });
      if (rpcError) throw rpcError;
      notify("Session temporarily unlocked. The action was added to the audit log.");
      setReasonBySession((current) => ({ ...current, [session.id]: "" }));
      await load();
    } catch (unlockError) {
      notify(errorText(unlockError), "error");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <LoadingState label="Loading attendance workspace…" />;
  if (error) return <ErrorState error={error} onRetry={load} />;

  return (
    <>
      <PageHeader eyebrow="DAILY REGISTER" title={profile.role === "teacher" ? "Start attendance" : "Attendance control"} description={profile.role === "teacher" ? "Select your class, set the session length, then mark your roster." : "Review sessions and manage attendance lock overrides."} />
      {(["teacher", "hod"].includes(profile.role) || editingSession) && (
        <form className="panel attendance-form" onSubmit={submitSession}>
          <div className="panel-heading">
            <div><p className="eyebrow">{editingSession ? "EDIT ATTENDANCE" : "NEW SESSION"}</p><h2>{selected?.batch_name || "Choose your batch"}</h2></div>
            <div className="button-row">
              {editingSession && <button type="button" className="button button-secondary" onClick={startNewSession}>Cancel edit</button>}
              <button type="button" className="button button-secondary" onClick={setAllPresent} disabled={!students.length}><Check size={17} />Mark all present</button>
            </div>
          </div>
          <div className="session-controls">
            <FormField label="Batch"><select required disabled={Boolean(editingSession)} value={selectedBatch} onChange={(event) => setSelectedBatch(event.target.value)}><option value="">Select assigned batch</option>{assignedBatches.map((batch) => <option key={batch.id} value={batch.id}>{batch.batch_name} · {courses.find((course) => course.id === batch.course_id)?.name}</option>)}</select></FormField>
            <FormField label="Session date"><input type="date" required disabled={Boolean(editingSession)} value={sessionDate} onChange={(event) => setSessionDate(event.target.value)} /></FormField>
            <FormField label="Start time"><input type="time" required disabled={Boolean(editingSession)} value={startTime} onChange={(event) => setStartTime(event.target.value)} /></FormField>
          </div>
          <div className="duration-section">
            <div><p className="field-title">Session duration</p><p className="muted">Minimum 90 minutes · maximum 480 minutes</p></div>
            <div className="duration-pills">
              <button type="button" className={duration === 90 ? "duration-pill selected" : "duration-pill"} onClick={() => chooseDuration(90, "regular_90m")}>1 hr 30 mins</button>
              <button type="button" className={duration === 180 ? "duration-pill selected" : "duration-pill"} onClick={() => chooseDuration(180, "extended")}>3 hours</button>
              <button type="button" className={duration === 360 ? "duration-pill selected" : "duration-pill"} onClick={() => chooseDuration(360, "full_day")}>Full Day · 6 hrs</button>
            </div>
            <FormField label="Custom minutes"><input type="number" min={90} max={480} step={15} value={duration} onChange={(event) => changeCustomDuration(event.target.value)} /></FormField>
            <span className="duration-summary"><Clock3 size={16} />{formatHours(Number(duration))} · {mode.replaceAll("_", " ")}</span>
          </div>
          <FormField label="Topic covered (optional)"><input maxLength={240} value={topic} onChange={(event) => setTopic(event.target.value)} placeholder="Add today's lesson topic" /></FormField>

          <div className="roster-header"><div><h3>Student roster</h3><span>{students.length} enrolled</span></div><span className="roster-note">Present is selected by default</span></div>
          {studentsLoading ? <LoadingState label="Loading enrolled students…" /> : students.length === 0 ? <EmptyState icon={Users} title="No students in this batch" description="Enroll students in Academic setup before starting attendance." /> : (
            <div className="roster-list">
              {students.map((student) => (
                <article className="roster-card" key={student.id}>
                  <div className="roster-student"><span className="avatar">{student.full_name?.slice(0, 1)}</span><div><strong>{student.full_name}</strong><small>{student.roll_number || "No roll number"}</small></div></div>
                  <div className="status-buttons" role="group" aria-label={`Attendance status for ${student.full_name}`}>
                    {STATUS_OPTIONS.map((status) => <button key={status.value} type="button" aria-pressed={statuses[student.id] === status.value} className={`${status.className} ${statuses[student.id] === status.value ? "status-selected" : ""}`} onClick={() => setStatuses((current) => ({ ...current, [student.id]: status.value }))}>{status.label}</button>)}
                  </div>
                </article>
              ))}
            </div>
          )}
          <div className="attendance-submit-bar"><div><strong>{students.filter((student) => statuses[student.id] === "present" || statuses[student.id] === "late").length} present</strong><span> · {students.length} records to save</span></div><button className="button button-primary" disabled={busy || studentsLoading || !selectedBatch || students.length === 0}>{busy ? "Saving…" : editingSession ? "Save attendance changes" : "Save attendance session"}</button></div>
        </form>
      )}

      {profile.role === "teacher" && <TeacherSessionHistory sessions={sessions.filter((session) => batches.some((batch) => batch.id === session.batch_id))} onEdit={editSession} />}

      {profile.role !== "teacher" && (
        <section className="panel table-panel">
          <div className="panel-heading"><div><p className="eyebrow">SESSION CONTROL</p><h2>Recent sessions</h2></div><span className="muted">{sessions.length} shown</span></div>
          {sessions.length === 0 ? <EmptyState icon={CalendarDays} title="No sessions yet" description="Sessions will appear here after teachers submit attendance." /> : (
            <div className="session-list">
              {sessions.map((session) => {
                const batch = batches.find((item) => item.id === session.batch_id);
                const locked = isEffectivelyLocked(session);
                return (
                  <article className="session-row" key={session.id}>
                    <div className="session-date-badge"><strong>{new Date(`${session.session_date}T12:00:00`).getDate()}</strong><span>{new Date(`${session.session_date}T12:00:00`).toLocaleString(undefined, { month: "short" })}</span></div>
                    <div className="session-info"><strong>{batch?.batch_name || "Batch"}</strong><span>{formatDate(session.session_date)} · {session.start_time.slice(0, 5)} · {formatHours(session.duration_minutes)} · {session.topic_covered || "No topic listed"}</span></div>
                    <span className={`tag ${locked ? "tag-amber" : "tag-green"}`}>{locked ? <><LockKeyhole size={13} />Locked</> : "Open"}</span>
                    <button className="text-button" onClick={() => editSession(session)}>Edit marks</button>
                    {canControl && locked && <div className="session-override">
                      <input value={reasonBySession[session.id] || ""} onChange={(event) => setReasonBySession((current) => ({ ...current, [session.id]: event.target.value }))} placeholder="Reason required" aria-label="Override reason" />
                      <button className="button button-secondary button-small" disabled={busy} onClick={() => unlock(session)}><UnlockKeyhole size={15} />Unlock 24h</button>
                    </div>}
                  </article>
                );
              })}
            </div>
          )}
          {profile.role === "hod" && <p className="panel-hint">Only sessions in your department are visible. Unlock actions are audited.</p>}
        </section>
      )}

      {canControl && (
        <section className="panel table-panel">
          <div className="panel-heading"><div><p className="eyebrow">APPROVAL QUEUE</p><h2>Pending override requests</h2></div></div>
          <OverrideQueue onReviewed={load} />
        </section>
      )}
    </>
  );
}

function OverrideQueue({ onReviewed }) {
  const { notify } = useToast();
  const { profile } = useAuth();
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    supabase.from("attendance_override_requests").select("id, session_id, requested_by, reason, created_at").eq("status", "pending").order("created_at", { ascending: true })
      .then(({ data, error: loadError }) => {
        if (loadError) throw loadError;
        if (active) setRequests(data ?? []);
      }).catch((loadError) => {
        if (active) setError(loadError.message);
      }).finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [profile.id]);

  async function review(request, approved) {
    try {
      const { error: rpcError } = await supabase.rpc("review_attendance_override", {
        p_request_id: request.id,
        p_approve: approved,
      });
      if (rpcError) throw rpcError;
      notify(approved ? "Override approved and session unlocked." : "Override request declined.");
      setRequests((current) => current.filter((item) => item.id !== request.id));
      onReviewed();
    } catch (reviewError) {
      notify(errorText(reviewError), "error");
    }
  }

  if (loading) return <LoadingState label="Loading requests…" />;
  if (error) return <p className="inline-error">{error}</p>;
  if (!requests.length) return <EmptyState icon={LockKeyhole} title="No pending requests" description="There are no attendance lock requests waiting for review." />;
  return <div className="request-list">{requests.map((request) => <div className="request-row" key={request.id}><div><strong>Attendance session override</strong><span>{request.reason} · {formatDate(request.created_at.slice(0, 10))}</span></div><div className="button-row"><button className="button button-secondary button-small" onClick={() => review(request, false)}>Decline</button><button className="button button-primary button-small" onClick={() => review(request, true)}>Approve</button></div></div>)}</div>;
}

function TeacherSessionHistory({ sessions, onEdit }) {
  const { profile } = useAuth();
  const { notify } = useToast();
  const [requests, setRequests] = useState([]);
  const [reasons, setReasons] = useState({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    supabase.from("attendance_override_requests").select("session_id, status").eq("requested_by", profile.id)
      .then(({ data, error }) => {
        if (error) throw error;
        if (active) setRequests(data ?? []);
      }).catch((error) => {
        if (active) notify(error.message || "Could not load override requests.", "error");
      });
    return () => { active = false; };
  }, [profile.id, notify]);

  async function requestOverride(session) {
    const reason = reasons[session.id]?.trim();
    if (!reason) {
      notify("Enter a reason for the override request.", "error");
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.rpc("request_attendance_override", {
        p_session_id: session.id,
        p_reason: reason,
      });
      if (error) throw error;
      notify("Override request sent to your department HOD.");
      setRequests((current) => [...current, { session_id: session.id, status: "pending" }]);
      setReasons((current) => ({ ...current, [session.id]: "" }));
    } catch (error) {
      notify(error.message || "Could not submit override request.", "error");
    } finally {
      setBusy(false);
    }
  }

  if (!sessions.length) return null;
  return (
    <section className="panel table-panel">
      <div className="panel-heading"><div><p className="eyebrow">HISTORY</p><h2>Recent sessions</h2></div></div>
      <div className="session-list">
        {sessions.slice(0, 15).map((session) => {
          const locked = isEffectivelyLocked(session);
          const hasPending = requests.some((item) => item.session_id === session.id && item.status === "pending");
          return (
            <article className="session-row" key={session.id}>
              <div className="session-date-badge"><strong>{new Date(`${session.session_date}T12:00:00`).getDate()}</strong><span>{new Date(`${session.session_date}T12:00:00`).toLocaleString(undefined, { month: "short" })}</span></div>
              <div className="session-info"><strong>{session.topic_covered || "Attendance session"}</strong><span>{formatDate(session.session_date)} · {formatHours(session.duration_minutes)}</span></div>
              <span className={`tag ${locked ? "tag-amber" : "tag-green"}`}>{locked ? "Locked" : "Open"}</span>
              {!locked && <button className="text-button" onClick={() => onEdit(session)}>Edit marks</button>}
              {locked && !hasPending && <div className="session-override"><input value={reasons[session.id] || ""} onChange={(event) => setReasons((current) => ({ ...current, [session.id]: event.target.value }))} placeholder="Why do you need an edit?" aria-label="Override request reason" /><button className="button button-secondary button-small" disabled={busy} onClick={() => requestOverride(session)}>Request unlock</button></div>}
              {hasPending && <span className="tag tag-amber">Request pending</span>}
            </article>
          );
        })}
      </div>
    </section>
  );
}
