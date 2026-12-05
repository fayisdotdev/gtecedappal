import React, { useEffect, useMemo, useRef, useState } from "react";
import { isSupabaseConfigured, supabase } from "./lib/supabase.js";

const logoUrl = `${import.meta.env.BASE_URL}images/gtec-edappal-logo.png`;

function localDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatTime(time) {
  if (!time) return "";
  const [hours, minutes] = time.slice(0, 5).split(":").map(Number);
  const suffix = hours >= 12 ? "PM" : "AM";
  return `${hours % 12 || 12}:${String(minutes).padStart(2, "0")} ${suffix}`;
}

function formatDate(dateString) {
  const [year, month, day] = dateString.split("-");
  return `${day}/${month}/${year}`;
}

function fromStudentRow(row) {
  return {
    id: row.id,
    name: row.name,
    course: row.course,
    batchTime: row.batch_time.slice(0, 5),
  };
}

function fromAttendanceRow(row) {
  return {
    id: row.id,
    studentId: row.student_id,
    status: row.status,
    isLate: row.is_late,
    time: row.arrival_time?.slice(0, 5) ?? "",
  };
}

function errorMessage(error) {
  return error instanceof Error ? error.message : "An unexpected error occurred.";
}

function Icon({ name, size = 18 }) {
  const paths = {
    calendar: (
      <>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M16 3v4M8 3v4M3 10h18" />
      </>
    ),
    search: (
      <>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-4-4" />
      </>
    ),
    download: (
      <>
        <path d="M12 3v12m-5-5 5 5 5-5" />
        <path d="M5 17v4h14v-4" />
      </>
    ),
    plus: <path d="M12 5v14m-7-7h14" />,
    close: <path d="m18 6-12 12M6 6l12 12" />,
    clock: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    ),
    logout: (
      <>
        <path d="M10 17l5-5-5-5m5 5H3" />
        <path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6" />
      </>
    ),
    eye: (
      <>
        <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
        <circle cx="12" cy="12" r="3" />
      </>
    ),
    eyeOff: (
      <>
        <path d="m3 3 18 18M10.6 10.6a2 2 0 0 0 2.8 2.8" />
        <path d="M9.9 5.2A10.7 10.7 0 0 1 12 5c6.4 0 10 7 10 7a15.7 15.7 0 0 1-3.1 3.8M6.2 6.2C3.5 8.1 2 12 2 12s3.6 7 10 7c1.4 0 2.7-.4 3.8-1" />
      </>
    ),
    menu: (
      <>
        <circle cx="5" cy="12" r="1" />
        <circle cx="12" cy="12" r="1" />
        <circle cx="19" cy="12" r="1" />
      </>
    ),
  };

  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths[name]}
    </svg>
  );
}

function StudentDialog({ courses, onClose, onAdd }) {
  const dialogRef = useRef(null);
  const [name, setName] = useState("");
  const [course, setCourse] = useState("");
  const [batchTime, setBatchTime] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      await onAdd({
        name: name.trim(),
        course: course.trim(),
        batchTime,
      });
      onClose();
    } catch (submitError) {
      setError(errorMessage(submitError));
    } finally {
      setSaving(false);
    }
  }

  return (
    <dialog
      className="student-dialog"
      ref={dialogRef}
      aria-labelledby="dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose();
      }}
    >
      <div className="dialog-heading">
        <div>
          <p className="dialog-kicker">Your class list</p>
          <h2 id="dialog-title">Add a student</h2>
        </div>
        <button
          className="icon-button"
          type="button"
          aria-label="Close"
          onClick={onClose}
        >
          <Icon name="close" />
        </button>
      </div>
      <p className="dialog-description">
        Add their course and usual batch start time to your register.
      </p>
      <form className="student-form" onSubmit={handleSubmit}>
        <label>
          Student name
          <input
            autoFocus
            required
            maxLength={80}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. Riya Sharma"
          />
        </label>
        <label>
          Course
          <input
            required
            maxLength={80}
            list="existing-courses"
            value={course}
            onChange={(event) => setCourse(event.target.value)}
            placeholder="e.g. Mathematics"
          />
          <datalist id="existing-courses">
            {courses.map((existingCourse) => (
              <option key={existingCourse} value={existingCourse} />
            ))}
          </datalist>
        </label>
        <label>
          Usual batch start
          <input
            required
            type="time"
            value={batchTime}
            onChange={(event) => setBatchTime(event.target.value)}
          />
        </label>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="dialog-actions">
          <button
            className="button button-quiet"
            type="button"
            onClick={onClose}
            disabled={saving}
          >
            Cancel
          </button>
          <button className="button button-primary" type="submit" disabled={saving}>
            {saving ? "Adding…" : "Add student"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

function LoginPage({ onSignedIn }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInError) throw signInError;
      onSignedIn();
    } catch (signInError) {
      setError(errorMessage(signInError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-card" aria-labelledby="login-title">
        <a className="brand login-brand" href="/" aria-label="GTEC Edappal home">
          <img className="brand-logo" src={logoUrl} alt="" />
          <span>GTEC Edappal</span>
        </a>
        <p className="login-kicker">Teacher workspace</p>
        <h1 id="login-title">Welcome back</h1>
        <p className="login-description">
          Sign in to manage your students and mark attendance.
        </p>
        <form className="login-form" onSubmit={handleSubmit}>
          <label>
            Email address
            <input
              autoComplete="username"
              autoFocus
              required
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@school.com"
            />
          </label>
          <label>
            Password
            <span className="password-input-wrap">
              <input
                id="teacher-password"
                autoComplete="current-password"
                required
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Enter your password"
              />
              <button
                className="password-visibility-button"
                type="button"
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                aria-controls="teacher-password"
                onClick={() => setShowPassword((visible) => !visible)}
              >
                <Icon name={showPassword ? "eyeOff" : "eye"} size={19} />
              </button>
            </span>
          </label>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button
            className="button button-primary login-submit"
            type="submit"
            disabled={busy}
          >
            {busy ? "Signing in…" : "Sign in"}
          </button>
        </form>
        <p className="login-invite-note">
          Teacher accounts are created by your administrator. Public sign-up is
          disabled.
        </p>
      </section>
    </main>
  );
}

function ConfigurationMessage() {
  return (
    <main className="login-page">
      <section className="login-card setup-card" aria-labelledby="setup-title">
        <a className="brand login-brand" href="/" aria-label="GTEC Edappal home">
          <img className="brand-logo" src={logoUrl} alt="" />
          <span>GTEC Edappal</span>
        </a>
        <p className="login-kicker">One-time setup</p>
        <h1 id="setup-title">Connect your Supabase project</h1>
        <p className="login-description">
          Add your project URL and publishable key to the local <code>.env</code>{" "}
          file, then restart the Vite server.
        </p>
        <div className="setup-instructions">
          <p>Use these variable names:</p>
          <code>VITE_SUPABASE_URL</code>
          <code>VITE_SUPABASE_ANON_KEY</code>
          <p>
            Run the numbered SQL files in the <code>supabase</code> folder in
            Supabase SQL Editor.
          </p>
        </div>
      </section>
    </main>
  );
}

export default function App() {
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState("");
  const [students, setStudents] = useState([]);
  const [attendance, setAttendance] = useState({});
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState("");
  const [reloadRegister, setReloadRegister] = useState(0);
  const [notice, setNotice] = useState("");
  const [savingId, setSavingId] = useState("");
  const [bulkSaving, setBulkSaving] = useState(false);
  const [selectedDate, setSelectedDate] = useState(localDateKey);
  const [selectedStudentIds, setSelectedStudentIds] = useState(() => new Set());
  const [query, setQuery] = useState("");
  const [courseFilter, setCourseFilter] = useState("all");
  const [batchFilter, setBatchFilter] = useState("all");
  const [showDialog, setShowDialog] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const accountMenuRef = useRef(null);
  const menuTriggerRef = useRef(null);

  useEffect(() => {
    setSelectedStudentIds(new Set());
  }, [selectedDate, session?.user?.id]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    function closeOnOutsideClick(event) {
      if (!accountMenuRef.current?.contains(event.target)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("pointerdown", closeOnOutsideClick);
    return () => document.removeEventListener("pointerdown", closeOnOutsideClick);
  }, [menuOpen]);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setAuthLoading(false);
      return undefined;
    }

    let active = true;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setAuthLoading(false);
      setAuthError("");
    });

    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setAuthError(error.message);
        } else {
          setSession(data.session);
        }
        setAuthLoading(false);
      })
      .catch((error) => {
        if (!active) return;
        setAuthError(errorMessage(error));
        setAuthLoading(false);
      });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!session?.user?.id) {
      setStudents([]);
      setAttendance({});
      setDataLoading(false);
      setDataError("");
      return undefined;
    }

    let active = true;
    setDataLoading(true);
    setDataError("");
    setStudents([]);
    setAttendance({});

    Promise.all([
      supabase
        .from("students")
        .select("id, name, course, batch_time")
        .order("name"),
      supabase
        .from("attendance")
          .select("id, student_id, status, is_late, arrival_time")
        .eq("attendance_date", selectedDate),
    ])
      .then(([studentResult, attendanceResult]) => {
        if (!active) return;
        if (studentResult.error) throw studentResult.error;
        if (attendanceResult.error) throw attendanceResult.error;

        setStudents((studentResult.data ?? []).map(fromStudentRow));
        setAttendance(
          Object.fromEntries(
            (attendanceResult.data ?? []).map((row) => {
              const record = fromAttendanceRow(row);
              return [record.studentId, record];
            }),
          ),
        );
      })
      .catch((error) => {
        if (!active) return;
        setDataError(errorMessage(error));
      })
      .finally(() => {
        if (active) setDataLoading(false);
      });

    return () => {
      active = false;
    };
  }, [session?.user?.id, selectedDate, reloadRegister]);

  const courses = useMemo(
    () => [...new Set(students.map((student) => student.course))].sort(),
    [students],
  );
  const batches = useMemo(
    () => [...new Set(students.map((student) => student.batchTime))].sort(),
    [students],
  );
  const visibleStudents = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return students
      .filter((student) => {
        const matchesQuery =
          !normalizedQuery ||
          student.name.toLowerCase().includes(normalizedQuery) ||
          student.course.toLowerCase().includes(normalizedQuery);
        const matchesCourse =
          courseFilter === "all" || student.course === courseFilter;
        const matchesBatch =
          batchFilter === "all" || student.batchTime === batchFilter;
        return matchesQuery && matchesCourse && matchesBatch;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [students, query, courseFilter, batchFilter]);

  const counts = useMemo(() => {
    const records = students.map((student) => attendance[student.id]);
    const present = records.filter((record) => record?.status === "present").length;
    const absent = records.filter((record) => record?.status === "absent").length;
    const late = records.filter(
      (record) => record?.status === "present" && record.isLate,
    ).length;
    return { marked: present + absent, present, absent, late };
  }, [students, attendance]);
  const allVisibleSelected =
    visibleStudents.length > 0 &&
    visibleStudents.every((student) => selectedStudentIds.has(student.id));
  const someVisibleSelected = visibleStudents.some((student) =>
    selectedStudentIds.has(student.id),
  );
  const visibleStudentIds = new Set(visibleStudents.map((student) => student.id));
  const hiddenSelectedCount = [...selectedStudentIds].filter(
    (studentId) => !visibleStudentIds.has(studentId),
  ).length;

  function toggleStudentSelection(studentId) {
    setSelectedStudentIds((previous) => {
      const next = new Set(previous);
      if (next.has(studentId)) next.delete(studentId);
      else next.add(studentId);
      return next;
    });
  }

  function toggleVisibleSelection() {
    setSelectedStudentIds((previous) => {
      const next = new Set(previous);
      if (allVisibleSelected) {
        visibleStudents.forEach((student) => next.delete(student.id));
      } else {
        visibleStudents.forEach((student) => next.add(student.id));
      }
      return next;
    });
  }

  async function addStudent(student) {
    const { data, error } = await supabase
      .from("students")
      .insert({
        name: student.name,
        course: student.course,
        batch_time: student.batchTime,
      })
      .select("id, name, course, batch_time")
      .single();
    if (error) throw error;
    setStudents((previous) =>
      [...previous, fromStudentRow(data)].sort((a, b) =>
        a.name.localeCompare(b.name),
      ),
    );
  }

  async function saveAttendance(student, status, isLate, time) {
    setNotice("");
    setSavingId(student.id);
    try {
      const { data, error } = await supabase
        .from("attendance")
        .upsert(
          {
            teacher_id: session.user.id,
            student_id: student.id,
            attendance_date: selectedDate,
            status,
            is_late: status === "present" && isLate,
            arrival_time:
              status === "present" && isLate && time ? time : null,
          },
          { onConflict: "student_id,attendance_date" },
        )
        .select("id, student_id, status, is_late, arrival_time")
        .single();
      if (error) throw error;

      const record = fromAttendanceRow(data);
      setAttendance((previous) => ({
        ...previous,
        [student.id]: record,
      }));
    } catch (error) {
      setNotice(`Attendance could not be saved: ${errorMessage(error)}`);
    } finally {
      setSavingId("");
    }
  }

  async function updateStatus(student, status) {
    const existing = attendance[student.id];
    const isLate = status === "present" && Boolean(existing?.isLate);
    const time = isLate ? existing?.time ?? "" : "";
    await saveAttendance(student, status, isLate, time);
  }

  async function updateTime(student, time) {
    const existing = attendance[student.id];
    await saveAttendance(
      student,
      existing?.status || "present",
      Boolean(existing?.isLate),
      time,
    );
  }

  async function updateLateStatus(student, isLate) {
    await saveAttendance(
      student,
      "present",
      isLate,
      "",
    );
  }

  async function bulkUpdateStatus(status) {
    const selectedStudents = students.filter((student) =>
      selectedStudentIds.has(student.id),
    );
    if (selectedStudents.length === 0) return;

    setBulkSaving(true);
    setNotice("");
    try {
      const rows = selectedStudents.map((student) => {
        const existing = attendance[student.id];
        const keepLate =
          status === "present" &&
          existing?.status === "present" &&
          Boolean(existing.isLate);
        return {
          teacher_id: session.user.id,
          student_id: student.id,
          attendance_date: selectedDate,
          status,
          is_late: keepLate,
          arrival_time: keepLate && existing.time ? existing.time : null,
        };
      });
      const { data, error } = await supabase
        .from("attendance")
        .upsert(rows, { onConflict: "student_id,attendance_date" })
        .select("id, student_id, status, is_late, arrival_time");
      if (error) throw error;
      if (!data || data.length !== selectedStudents.length) {
        throw new Error("Supabase did not return all updated attendance records.");
      }

      const updatedRecords = data.map(fromAttendanceRow);
      setAttendance((previous) => ({
        ...previous,
        ...Object.fromEntries(
          updatedRecords.map((record) => [record.studentId, record]),
        ),
      }));
      setSelectedStudentIds(new Set());
    } catch (error) {
      setNotice(`Selected attendance could not be saved: ${errorMessage(error)}`);
    } finally {
      setBulkSaving(false);
    }
  }

  function moveDate(days) {
    const date = new Date(`${selectedDate}T12:00:00`);
    date.setDate(date.getDate() + days);
    setSelectedDate(localDateKey(date));
  }

  function exportCsv() {
    const rows = [
      [
        "Student",
        "Course",
        "Batch time",
        "Date",
        "Attendance",
        "Late",
        "Arrival time",
      ],
      ...visibleStudents.map((student) => {
        const record = attendance[student.id];
        return [
          student.name,
          student.course,
          formatTime(student.batchTime),
          formatDate(selectedDate),
          record?.status ?? "Not marked",
          record?.isLate ? "Yes" : "No",
          record?.isLate ? formatTime(record.time) : "",
        ];
      }),
    ];
    const csv = rows
      .map((row) =>
        row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(","),
      )
      .join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `attendance-${selectedDate}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function signOut() {
    setSigningOut(true);
    setNotice("");
    try {
      const { error } = await supabase.auth.signOut();
      if (error) setNotice(`Could not sign out: ${error.message}`);
    } catch (error) {
      setNotice(`Could not sign out: ${errorMessage(error)}`);
    } finally {
      setSigningOut(false);
    }
  }

  if (!isSupabaseConfigured) return <ConfigurationMessage />;

  if (authLoading) {
    return (
      <main className="login-page">
        <p className="loading-message">Connecting to your teacher workspace…</p>
      </main>
    );
  }

  if (!session) {
    return (
      <>
        {authError && (
          <p className="auth-error-banner" role="alert">
            Supabase sign-in could not be checked: {authError}
          </p>
        )}
        <LoginPage onSignedIn={() => setAuthError("")} />
      </>
    );
  }

  const isToday = selectedDate === localDateKey();
  const markedPercent = students.length
    ? Math.round((counts.marked / students.length) * 100)
    : 0;
  const teacherInitial = (session.user.email?.trim().charAt(0) || "T").toUpperCase();

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="GTEC Edappal home">
          <img className="brand-logo" src={logoUrl} alt="" />
          <span>GTEC Edappal</span>
        </a>
        <div
          className="account-menu-wrap"
          ref={accountMenuRef}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setMenuOpen(false);
              menuTriggerRef.current?.focus();
            }
          }}
        >
          <button
            className="menu-trigger"
            type="button"
            aria-label="Teacher menu"
            aria-expanded={menuOpen}
            aria-controls="teacher-menu"
            ref={menuTriggerRef}
            onClick={() => setMenuOpen((open) => !open)}
          >
            <span className="teacher-avatar" aria-hidden="true">
              {teacherInitial}
            </span>
            <span>Menu</span>
            <Icon name="menu" size={18} />
          </button>
          {menuOpen && (
            <div className="teacher-menu" id="teacher-menu">
              <p className="teacher-menu-email">{session.user.email}</p>
              <button
                className="teacher-menu-item"
                type="button"
                disabled={dataLoading || Boolean(dataError)}
                onClick={() => {
                  setMenuOpen(false);
                  setShowDialog(true);
                }}
              >
                <Icon name="plus" size={17} />
                Add student
              </button>
              <button
                className="teacher-menu-item"
                type="button"
                onClick={signOut}
                disabled={signingOut}
              >
                <Icon name="logout" size={17} />
                {signingOut ? "Signing out…" : "Sign out"}
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="page-content">
        <section className="page-heading" aria-labelledby="page-title">
          <div>
            <p className="date-line">
              <Icon name="calendar" size={16} />
              {formatDate(selectedDate)}
            </p>
            <h1 id="page-title">Attendance register</h1>
            <p className="page-subtitle">
              Your students, their courses, and today&apos;s class times.
            </p>
          </div>
        </section>

        <section className="summary-strip" aria-label="Attendance summary">
          <div className="summary-item">
            <span className="summary-number">{students.length}</span>
            <span className="summary-label">Students</span>
          </div>
          <div className="summary-item summary-present">
            <span className="summary-number">{counts.present}</span>
            <span className="summary-label">Present</span>
          </div>
          <div className="summary-item summary-absent">
            <span className="summary-number">{counts.absent}</span>
            <span className="summary-label">Absent</span>
          </div>
          <div className="summary-item summary-late">
            <span className="summary-number">{counts.late}</span>
            <span className="summary-label">Late</span>
          </div>
          <div className="summary-progress">
            <div className="progress-copy">
              <span>Register marked</span>
              <strong>{markedPercent}%</strong>
            </div>
            <div
              className="progress-track"
              role="progressbar"
              aria-label="Attendance marked"
              aria-valuenow={markedPercent}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <span style={{ width: `${markedPercent}%` }} />
            </div>
          </div>
        </section>

        {(notice || dataError) && (
          <p className="save-notice" role="alert">
            {dataError ? `Could not load your register: ${dataError}` : notice}
            {dataError && (
              <button
                className="retry-button"
                type="button"
                onClick={() => setReloadRegister((attempt) => attempt + 1)}
              >
                Retry
              </button>
            )}
          </p>
        )}

        <section className="register-panel" aria-labelledby="register-title">
          <div className="register-heading">
            <div>
              <h2 id="register-title">
                {isToday ? "Today's register" : "Daily register"}
              </h2>
              <p>Mark attendance; late status and arrival time are optional.</p>
            </div>
            <button
              className="button button-outline export-button"
              type="button"
              onClick={exportCsv}
              disabled={dataLoading || Boolean(dataError)}
              aria-label="Export CSV"
            >
              <Icon name="download" size={17} />
              Export CSV
            </button>
          </div>

          <div className="toolbar">
            <div className="date-picker">
              <button
                className="date-step"
                type="button"
                aria-label="Previous day"
                disabled={bulkSaving}
                onClick={() => moveDate(-1)}
              >
                ‹
              </button>
              <label className="date-input-wrap">
                <span className="sr-only">Attendance date, day/month/year</span>
                <input
                  type="date"
                  value={selectedDate}
                  aria-label="Attendance date, day/month/year"
                  disabled={bulkSaving}
                  onChange={(event) => {
                    if (event.target.value) setSelectedDate(event.target.value);
                  }}
                />
                <span className="date-display" aria-hidden="true">
                  <span>{formatDate(selectedDate)}</span>
                  <Icon name="calendar" size={15} />
                </span>
              </label>
              <button
                className="date-step"
                type="button"
                aria-label="Next day"
                disabled={bulkSaving}
                onClick={() => moveDate(1)}
              >
                ›
              </button>
              {!isToday && (
                <button
                  className="today-button"
                  type="button"
                  disabled={bulkSaving}
                  onClick={() => setSelectedDate(localDateKey())}
                >
                  Today
                </button>
              )}
            </div>

            <div className="table-filters">
              <label className="search-field">
                <Icon name="search" size={17} />
                <span className="sr-only">Search students</span>
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Find a student"
                />
              </label>
              <label className="select-wrap">
                <span className="sr-only">Filter by course</span>
                <select
                  value={courseFilter}
                  onChange={(event) => setCourseFilter(event.target.value)}
                >
                  <option value="all">All courses</option>
                  {courses.map((course) => (
                    <option key={course} value={course}>
                      {course}
                    </option>
                  ))}
                </select>
              </label>
              <label className="select-wrap">
                <span className="sr-only">Filter by batch time</span>
                <select
                  value={batchFilter}
                  onChange={(event) => setBatchFilter(event.target.value)}
                >
                  <option value="all">All batches</option>
                  {batches.map((time) => (
                    <option key={time} value={time}>
                      {formatTime(time)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          <div className="bulk-toolbar">
            <label className="bulk-select-all">
              <input
                type="checkbox"
                checked={allVisibleSelected}
                ref={(element) => {
                  if (element) {
                    element.indeterminate =
                      someVisibleSelected && !allVisibleSelected;
                  }
                }}
                aria-label="Select all visible students"
                disabled={
                  visibleStudents.length === 0 ||
                  dataLoading ||
                  Boolean(dataError) ||
                  bulkSaving
                }
                onChange={toggleVisibleSelection}
              />
              <span>Select visible students</span>
            </label>
            {selectedStudentIds.size > 0 ? (
              <div className="bulk-action-group">
                <span className="bulk-count">
                  {selectedStudentIds.size} selected
                  {hiddenSelectedCount > 0 &&
                    ` · ${hiddenSelectedCount} outside filters`}
                </span>
                <button
                  className="bulk-status-button bulk-present-button"
                  type="button"
                  disabled={
                    bulkSaving ||
                    dataLoading ||
                    Boolean(dataError) ||
                    Boolean(savingId)
                  }
                  onClick={() => bulkUpdateStatus("present")}
                >
                  {bulkSaving ? "Saving…" : "Mark present"}
                </button>
                <button
                  className="bulk-status-button bulk-absent-button"
                  type="button"
                  disabled={
                    bulkSaving ||
                    dataLoading ||
                    Boolean(dataError) ||
                    Boolean(savingId)
                  }
                  onClick={() => bulkUpdateStatus("absent")}
                >
                  {bulkSaving ? "Saving…" : "Mark absent"}
                </button>
              </div>
            ) : (
              <span className="bulk-hint">
                Choose students to mark them together.
              </span>
            )}
          </div>

          <div className="table-scroll">
            <table className="attendance-table">
              <thead>
                <tr>
                  <th scope="col">Student</th>
                  <th scope="col">Course</th>
                  <th scope="col">Batch time</th>
                  <th scope="col">Attendance</th>
                  <th scope="col">
                    <span className="arrival-heading">
                      Late / arrival time
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {visibleStudents.map((student) => {
                  const record = attendance[student.id];
                  const late = record?.status === "present" && record.isLate;
                  const isSaving = savingId === student.id;
                  return (
                    <tr key={student.id}>
                      <td className="student-cell">
                        <label className="student-select-label">
                          <input
                            type="checkbox"
                            checked={selectedStudentIds.has(student.id)}
                            aria-label={`Select ${student.name}`}
                            disabled={
                              bulkSaving ||
                              dataLoading ||
                              Boolean(dataError) ||
                              Boolean(savingId)
                            }
                            onChange={() =>
                              toggleStudentSelection(student.id)
                            }
                          />
                          <span className="sr-only">
                            Select {student.name}
                          </span>
                        </label>
                        <span
                          className={`student-initial initial-${student.name.charCodeAt(0) % 5}`}
                        >
                          {student.name.trim().charAt(0).toUpperCase()}
                        </span>
                        <span className="student-name">{student.name}</span>
                      </td>
                      <td className="course-cell">
                        <span className="mobile-cell-label">Course</span>
                        <span className="course-name">{student.course}</span>
                      </td>
                      <td className="batch-cell">
                        <span className="mobile-cell-label">Batch starts</span>
                        <span className="batch-time">
                          {formatTime(student.batchTime)}
                        </span>
                      </td>
                      <td className="attendance-cell">
                        <span className="mobile-cell-label">Attendance</span>
                        <div
                          className="attendance-toggle"
                          role="group"
                          aria-label={`Attendance for ${student.name}`}
                        >
                          <button
                            className={
                              record?.status === "present"
                                ? "status-button is-present"
                                : "status-button"
                            }
                            type="button"
                            aria-pressed={record?.status === "present"}
                            disabled={
                              isSaving ||
                              bulkSaving ||
                              dataLoading ||
                              Boolean(dataError)
                            }
                            onClick={() => updateStatus(student, "present")}
                          >
                            Present
                          </button>
                          <button
                            className={
                              record?.status === "absent"
                                ? "status-button is-absent"
                                : "status-button"
                            }
                            type="button"
                            aria-pressed={record?.status === "absent"}
                            disabled={
                              isSaving ||
                              bulkSaving ||
                              dataLoading ||
                              Boolean(dataError)
                            }
                            onClick={() => updateStatus(student, "absent")}
                          >
                            Absent
                          </button>
                        </div>
                      </td>
                      <td className="arrival-column-cell">
                        <span className="mobile-cell-label">
                          Late / arrival time
                        </span>
                        {record?.status === "present" ? (
                          <div className="late-controls">
                            <label className="late-checkbox">
                              <input
                                type="checkbox"
                                checked={Boolean(record.isLate)}
                                disabled={
                                  isSaving ||
                                  bulkSaving ||
                                  dataLoading ||
                                  Boolean(dataError)
                                }
                                onChange={(event) =>
                                  updateLateStatus(student, event.target.checked)
                                }
                              />
                              <span>Late</span>
                            </label>
                            {late && (
                              <label className="arrival-cell">
                                <span className="sr-only">
                                  Optional arrival time for {student.name}
                                </span>
                                <input
                                  className="arrival-input"
                                  type="time"
                                  aria-label={`Optional arrival time for ${student.name}`}
                                  value={record.time}
                                  disabled={
                                    isSaving ||
                                    bulkSaving ||
                                    dataLoading ||
                                    Boolean(dataError)
                                  }
                                  onChange={(event) =>
                                    updateTime(student, event.target.value)
                                  }
                                />
                                <span className="optional-time">Optional</span>
                              </label>
                            )}
                          </div>
                        ) : (
                          <span className="no-late-status">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {dataLoading ? (
              <div className="empty-state" role="status">
                <h3>Loading your register</h3>
                <p>Fetching your students and attendance from Supabase.</p>
              </div>
            ) : !dataError && visibleStudents.length === 0 ? (
              <div className="empty-state">
                <h3>
                  {students.length === 0 ? "Your class list is empty" : "No students found"}
                </h3>
                <p>
                  {students.length === 0
                    ? "Use the teacher menu to add your first student and start marking attendance."
                    : "Try another name or adjust the course and batch filters."}
                </p>
              </div>
            ) : null}
          </div>
          <div className="table-footer">
            <span>
              Showing <strong>{visibleStudents.length}</strong> of{" "}
              <strong>{students.length}</strong> students
            </span>
            <span className="storage-label">
              <span className="storage-dot" />
              Synced with Supabase
            </span>
          </div>
        </section>
        <p className="page-footnote">
          Your records are private to your teacher account. Mark a student late
          when needed; entering their arrival time is optional.
        </p>
      </main>
      {showDialog && (
        <StudentDialog
          courses={courses}
          onClose={() => setShowDialog(false)}
          onAdd={addStudent}
        />
      )}
    </div>
  );
}
