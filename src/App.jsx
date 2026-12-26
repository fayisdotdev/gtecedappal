import React, { useEffect, useMemo, useState } from "react";
import { isSupabaseConfigured, supabase } from "./lib/supabase.js";

function localDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function shiftDate(date, days) {
  const [year, month, day] = date.split("-").map(Number);
  return localDateKey(new Date(year, month - 1, day + days, 12));
}

function formatDate(date) {
  return new Intl.DateTimeFormat(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(new Date(`${date}T12:00:00`));
}

function formatClassTime(time) {
  if (!time) return "";
  const [hours, minutes] = time.slice(0, 5).split(":").map(Number);
  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(2000, 0, 1, hours, minutes));
}

function classScheduleKey(startTime, endTime) {
  return `${startTime?.slice(0, 5) ?? ""}|${endTime?.slice(0, 5) ?? ""}`;
}

function errorMessage(error) {
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error !== null && "message" in error) {
    const message = error.message;
    if (typeof message === "string" && message.trim()) return message;
  }
  return "Something went wrong. Try again.";
}

function Brand({ compact = false }) {
  const logoUrl = `${import.meta.env.BASE_URL}images/gtec-edappal-logo.png`;

  return (
    <a className={`brand${compact ? " brand-compact" : ""}`} href="/" aria-label="GTEC Edappal">
      <img src={logoUrl} alt="" />
      <span>GTEC <strong>Edappal</strong></span>
    </a>
  );
}

function ConfigurationMessage() {
  return (
    <main className="configuration-page">
      <Brand />
      <section className="configuration-note">
        <h1>Connect your attendance book</h1>
        <p>
          Add your Supabase project URL and anon key to the local{" "}
          <code>.env</code> file, then restart the app.
        </p>
      </section>
    </main>
  );
}

function AuthPage() {
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  function switchMode(signingUp) {
    setIsSignUp(signingUp);
    setError("");
    setNotice("");
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");

    try {
      if (isSignUp) {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
        });
        if (signUpError) throw signUpError;

        if (!data.session) {
          setNotice("Check your email to confirm your account, then sign in.");
          setIsSignUp(false);
          setPassword("");
        }
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInError) throw signInError;
      }
    } catch (submitError) {
      setError(errorMessage(submitError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="welcome-panel">
        <Brand />
        <div className="welcome-copy">
          <p className="welcome-label">A simpler class register</p>
          <h1>Know who’s<br />in the room.</h1>
          <p>Add your students once. Take attendance as the day unfolds.</p>
        </div>
        <div className="register-mark" aria-hidden="true">
          <span className="register-rule" />
          <span className="register-row"><i /><i /><b /></span>
          <span className="register-row"><i /><i /><b /></span>
          <span className="register-row"><i /><i /><b /></span>
          <span className="register-row"><i /><i /><b /></span>
        </div>
        <p className="welcome-footnote">Your class list, ready when you are.</p>
      </section>

      <section className="auth-panel" aria-labelledby="auth-title">
        <div className="auth-box">
          <p className="auth-eyebrow">{isSignUp ? "Get started" : "Your classroom"}</p>
          <h2 id="auth-title">{isSignUp ? "Create an account" : "Welcome back"}</h2>
          <p className="auth-intro">
            {isSignUp
              ? "Make an account to start your class register."
              : "Sign in to take today’s attendance."}
          </p>

          <form className="auth-form" onSubmit={handleSubmit}>
            <label htmlFor="email">Email address</label>
            <input
              autoComplete="email"
              autoFocus
              id="email"
              required
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
            />
            <label htmlFor="password">Password</label>
            <input
              autoComplete={isSignUp ? "new-password" : "current-password"}
              id="password"
              minLength={6}
              required
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="At least 6 characters"
            />
            {error && <p className="message message-error" role="alert">{error}</p>}
            {notice && <p className="message message-success" role="status">{notice}</p>}
            <button className="button button-primary auth-submit" disabled={busy} type="submit">
              {busy ? "Please wait…" : isSignUp ? "Create account" : "Sign in"}
            </button>
          </form>

          <p className="auth-switch">
            {isSignUp ? "Already have an account?" : "New to the register?"}{" "}
            <button type="button" onClick={() => switchMode(!isSignUp)}>
              {isSignUp ? "Sign in" : "Create an account"}
            </button>
          </p>
        </div>
      </section>
    </main>
  );
}

function AttendancePage({ user }) {
  const [students, setStudents] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [selectedDate, setSelectedDate] = useState(localDateKey);
  const [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [studentName, setStudentName] = useState("");
  const [studentCourse, setStudentCourse] = useState("");
  const [studentSchedule, setStudentSchedule] = useState("");
  const [studentPhone, setStudentPhone] = useState("");
  const [studentDetails, setStudentDetails] = useState("");
  const [courseCatalog, setCourseCatalog] = useState([]);
  const [scheduleCatalog, setScheduleCatalog] = useState([]);
  const [newCourse, setNewCourse] = useState("");
  const [newScheduleStart, setNewScheduleStart] = useState("");
  const [newScheduleEnd, setNewScheduleEnd] = useState("");
  const [optionsError, setOptionsError] = useState("");
  const [savingCourse, setSavingCourse] = useState(false);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [addingStudent, setAddingStudent] = useState(false);
  const [showAddStudent, setShowAddStudent] = useState(false);
  const [showOptionManager, setShowOptionManager] = useState(false);
  const [courseFilter, setCourseFilter] = useState("all");
  const [scheduleFilter, setScheduleFilter] = useState("all");
  const [confirmDeleteStudentId, setConfirmDeleteStudentId] = useState("");
  const [deletingStudentId, setDeletingStudentId] = useState("");
  const [savingIds, setSavingIds] = useState(() => new Set());
  const [actionError, setActionError] = useState("");
  const [signingOut, setSigningOut] = useState(false);

  const attendanceByStudent = useMemo(
    () => new Map(attendance.map((record) => [record.student_id, record.status])),
    [attendance],
  );
  const courses = useMemo(
    () => [...new Set(students.map((student) => student.course?.trim()).filter(Boolean))].sort(),
    [students],
  );
  const studentCourseOptions = useMemo(() => {
    const names = new Map();
    [...courseCatalog.map((course) => course.name), ...students.map((student) => student.course)]
      .filter(Boolean)
      .forEach((name) => {
        const trimmedName = name.trim();
        const key = trimmedName.toLocaleLowerCase();
        if (!names.has(key)) names.set(key, trimmedName);
      });
    return [...names.values()].sort((left, right) => left.localeCompare(right));
  }, [courseCatalog, students]);
  const schedules = useMemo(() => {
    const scheduleLabels = new Map();
    students.forEach((student) => {
      if (!student.class_time) return;
      const key = classScheduleKey(student.class_time, student.class_end_time);
      const label = `${formatClassTime(student.class_time)}${
        student.class_end_time ? ` – ${formatClassTime(student.class_end_time)}` : ""
      }`;
      scheduleLabels.set(key, label);
    });
    return [...scheduleLabels].sort(([left], [right]) => left.localeCompare(right));
  }, [students]);
  const studentScheduleOptions = useMemo(() => {
    const options = new Map();
    [...scheduleCatalog, ...students].forEach((item) => {
      if (!item.class_time) return;
      const startTime = item.start_time?.slice(0, 5) ?? item.class_time?.slice(0, 5);
      const endTime = item.end_time?.slice(0, 5) ?? item.class_end_time?.slice(0, 5) ?? "";
      const key = classScheduleKey(startTime, endTime);
      options.set(key, {
        key,
        startTime,
        endTime,
        label: `${formatClassTime(startTime)}${endTime ? ` – ${formatClassTime(endTime)}` : ""}`,
      });
    });
    return [...options.values()].sort((left, right) => left.startTime.localeCompare(right.startTime));
  }, [scheduleCatalog, students]);
  const filteredStudents = useMemo(
    () =>
      students.filter(
        (student) =>
          (courseFilter === "all" || student.course === courseFilter) &&
          (scheduleFilter === "all" ||
            classScheduleKey(student.class_time, student.class_end_time) === scheduleFilter),
      ),
    [students, courseFilter, scheduleFilter],
  );
  const filteredStudentIds = useMemo(
    () => new Set(filteredStudents.map((student) => student.id)),
    [filteredStudents],
  );
  const filteredAttendance = attendance.filter((record) => filteredStudentIds.has(record.student_id));
  const presentCount = filteredAttendance.filter((record) => record.status === "present").length;
  const absentCount = filteredAttendance.filter((record) => record.status === "absent").length;
  const unmarkedCount = Math.max(filteredStudents.length - presentCount - absentCount, 0);
  const classTimes = useMemo(
    () => [...new Set(students.map((student) => student.class_time?.slice(0, 5)).filter(Boolean))].sort(),
    [students],
  );
  const classEndTimes = useMemo(
    () => [...new Set(students.map((student) => student.class_end_time?.slice(0, 5)).filter(Boolean))].sort(),
    [students],
  );

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError("");
    setActionError("");
    setStudents([]);
    setAttendance([]);

    async function loadRegister() {
      const [studentResult, attendanceResult] = await Promise.all([
        supabase
          .from("class_students")
          .select("id, name, course, class_time, class_end_time, phone, details")
          .eq("teacher_id", user.id)
          .order("name"),
        supabase
          .from("class_attendance")
          .select("student_id, status")
          .eq("teacher_id", user.id)
          .eq("attendance_date", selectedDate),
      ]);

      if (studentResult.error) throw studentResult.error;
      if (attendanceResult.error) throw attendanceResult.error;
      const [courseResult, scheduleResult] = await Promise.all([
        supabase
          .from("class_courses")
          .select("id, name")
          .eq("teacher_id", user.id)
          .order("name"),
        supabase
          .from("class_schedules")
          .select("id, start_time, end_time")
          .eq("teacher_id", user.id)
          .order("start_time"),
      ]);
      if (courseResult.error) throw courseResult.error;
      if (scheduleResult.error) throw scheduleResult.error;
      if (active) {
        setStudents(studentResult.data ?? []);
        setAttendance(attendanceResult.data ?? []);
        setCourseCatalog(courseResult.data ?? []);
        setScheduleCatalog(scheduleResult.data ?? []);
      }
    }

    loadRegister()
      .catch((loadError) => {
        if (active) setLoadError(errorMessage(loadError));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [user.id, selectedDate, reload]);

  async function addStudent(event) {
    event.preventDefault();
    const name = studentName.trim();
    const course = studentCourse.trim();
    const phone = studentPhone.trim();
    const details = studentDetails.trim();
    const selectedSchedule = studentScheduleOptions.find((item) => item.key === studentSchedule);
    if (!name || !course || !selectedSchedule) return;

    setAddingStudent(true);
    setActionError("");
    try {
      const { data, error } = await supabase
        .from("class_students")
        .insert({
          teacher_id: user.id,
          name,
          course,
          class_time: selectedSchedule.startTime,
          class_end_time: selectedSchedule.endTime || null,
          phone: phone || null,
          details: details || null,
        })
        .select("id, name, course, class_time, class_end_time, phone, details")
        .single();
      if (error) throw error;
      setStudents((current) => [...current, data].sort((a, b) => a.name.localeCompare(b.name)));
      setCourseFilter("all");
      setScheduleFilter("all");
      setStudentName("");
      setStudentCourse("");
      setStudentSchedule("");
      setStudentPhone("");
      setStudentDetails("");
      setShowAddStudent(false);
    } catch (addError) {
      setActionError(errorMessage(addError));
    } finally {
      setAddingStudent(false);
    }
  }

  async function addCourseOption(event) {
    event.preventDefault();
    const name = newCourse.trim();
    if (!name) return;
    if (courseCatalog.some((course) => course.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      setOptionsError("That course is already saved.");
      return;
    }

    setSavingCourse(true);
    setOptionsError("");
    try {
      const { data, error } = await supabase
        .from("class_courses")
        .insert({ teacher_id: user.id, name })
        .select("id, name")
        .single();
      if (error) throw error;
      setCourseCatalog((current) => [...current, data].sort((a, b) => a.name.localeCompare(b.name)));
      setStudentCourse(data.name);
      setNewCourse("");
    } catch (saveError) {
      setOptionsError(errorMessage(saveError));
    } finally {
      setSavingCourse(false);
    }
  }

  async function deleteCourseOption(course) {
    setOptionsError("");
    const { error } = await supabase
      .from("class_courses")
      .delete()
      .eq("id", course.id)
      .eq("teacher_id", user.id);
    if (error) {
      setOptionsError(errorMessage(error));
      return;
    }
    setCourseCatalog((current) => current.filter((item) => item.id !== course.id));
  }

  async function addScheduleOption(event) {
    event.preventDefault();
    if (!newScheduleStart || !newScheduleEnd) return;
    const key = classScheduleKey(newScheduleStart, newScheduleEnd);
    if (scheduleCatalog.some(
      (item) =>
        classScheduleKey(item.start_time, item.end_time) === key,
    )) {
      setOptionsError("That class schedule is already saved.");
      return;
    }

    setSavingSchedule(true);
    setOptionsError("");
    try {
      const { data, error } = await supabase
        .from("class_schedules")
        .insert({
          teacher_id: user.id,
          start_time: newScheduleStart,
          end_time: newScheduleEnd,
        })
        .select("id, start_time, end_time")
        .single();
      if (error) throw error;
      setScheduleCatalog((current) => [...current, data]);
      setStudentSchedule(key);
      setNewScheduleStart("");
      setNewScheduleEnd("");
    } catch (saveError) {
      setOptionsError(errorMessage(saveError));
    } finally {
      setSavingSchedule(false);
    }
  }

  async function deleteScheduleOption(schedule) {
    setOptionsError("");
    const { error } = await supabase
      .from("class_schedules")
      .delete()
      .eq("id", schedule.id)
      .eq("teacher_id", user.id);
    if (error) {
      setOptionsError(errorMessage(error));
      return;
    }
    setScheduleCatalog((current) => current.filter((item) => item.id !== schedule.id));
  }

  async function deleteStudent(student) {
    if (deletingStudentId) return;
    setDeletingStudentId(student.id);
    setActionError("");

    try {
      const { error } = await supabase
        .from("class_students")
        .delete()
        .eq("id", student.id)
        .eq("teacher_id", user.id);
      if (error) throw error;
      setStudents((current) => current.filter((item) => item.id !== student.id));
      setAttendance((current) => current.filter((record) => record.student_id !== student.id));
      setConfirmDeleteStudentId("");
    } catch (deleteError) {
      setActionError(errorMessage(deleteError));
    } finally {
      setDeletingStudentId("");
    }
  }

  async function setStudentAttendance(studentId, status) {
    if (savingIds.has(studentId)) return;
    const currentStatus = attendanceByStudent.get(studentId);
    setSavingIds((current) => new Set(current).add(studentId));
    setActionError("");

    try {
      if (currentStatus === status) {
        const { error } = await supabase
          .from("class_attendance")
          .delete()
          .eq("teacher_id", user.id)
          .eq("student_id", studentId)
          .eq("attendance_date", selectedDate);
        if (error) throw error;
        setAttendance((current) => current.filter((record) => record.student_id !== studentId));
      } else {
        const { data, error } = await supabase
          .from("class_attendance")
          .upsert(
            {
              teacher_id: user.id,
              student_id: studentId,
              attendance_date: selectedDate,
              status,
            },
            { onConflict: "student_id,attendance_date" },
          )
          .select("student_id, status")
          .single();
        if (error) throw error;
        setAttendance((current) => [
          ...current.filter((record) => record.student_id !== studentId),
          data,
        ]);
      }
    } catch (saveError) {
      setActionError(errorMessage(saveError));
    } finally {
      setSavingIds((current) => {
        const next = new Set(current);
        next.delete(studentId);
        return next;
      });
    }
  }

  async function signOut() {
    setSigningOut(true);
    const { error } = await supabase.auth.signOut();
    if (error) {
      setActionError(errorMessage(error));
      setSigningOut(false);
    }
  }

  return (
    <div className="app-page">
      <header className="app-header">
        <Brand compact />
        <div className="account">
          <span className="account-email">{user.email}</span>
          <button className="button button-quiet sign-out" disabled={signingOut} onClick={signOut} type="button">
            {signingOut ? "Signing out…" : "Sign out"}
          </button>
        </div>
      </header>

      <main className="register">
        <div className="register-heading">
          <div>
            <p className="date-caption">Your class register</p>
            <h1>Attendance</h1>
            <p className="register-date">{formatDate(selectedDate)}</p>
          </div>
          <div className="date-picker">
            <span>Date</span>
            <div className="date-controls">
              <button
                aria-label="Previous day"
                className="date-stepper"
                onClick={() => setSelectedDate((date) => shiftDate(date, -1))}
                type="button"
              >
                ‹
              </button>
              <input
                aria-label="Attendance date"
                type="date"
                value={selectedDate}
                onChange={(event) => setSelectedDate(event.target.value)}
              />
              <button
                aria-label="Next day"
                className="date-stepper"
                onClick={() => setSelectedDate((date) => shiftDate(date, 1))}
                type="button"
              >
                ›
              </button>
            </div>
          </div>
        </div>

        <section className="register-summary" aria-label="Attendance summary">
          <div className="summary-total"><strong>{filteredStudents.length}</strong><span>students</span></div>
          <div className="summary-count summary-present"><i />{presentCount} present</div>
          <div className="summary-count summary-absent"><i />{absentCount} absent</div>
          <div className="summary-count summary-unmarked"><i />{unmarkedCount} not marked</div>
        </section>

        <div className="list-heading">
          <h2>Student list</h2>
          <button
            className="button button-primary add-button"
            onClick={() => {
              setShowAddStudent((current) => !current);
              setActionError("");
            }}
            type="button"
          >
            <span aria-hidden="true">+</span> Add student
          </button>
        </div>

        {students.length > 0 && (
          <div className="student-filters">
            <label>
              <span>Course</span>
              <select
                value={courseFilter}
                onChange={(event) => setCourseFilter(event.target.value)}
              >
                <option value="all">All courses</option>
                {courses.map((course) => <option key={course} value={course}>{course}</option>)}
              </select>
            </label>
            <label>
              <span>Class time</span>
              <select
                value={scheduleFilter}
                onChange={(event) => setScheduleFilter(event.target.value)}
              >
                <option value="all">All class times</option>
                {schedules.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
          </div>
        )}

        {showAddStudent && (
          <form className="add-student-form" onSubmit={addStudent}>
            <div className="student-field">
              <label htmlFor="student-name">Student name</label>
              <input
                autoFocus
                autoComplete="off"
                id="student-name"
                maxLength={80}
                placeholder="Enter a name"
                required
                value={studentName}
                onChange={(event) => setStudentName(event.target.value)}
              />
            </div>
            <div className="student-field">
              <label htmlFor="student-course">Course or subject</label>
              <input
                autoComplete="off"
                id="student-course"
                list="existing-courses"
                maxLength={80}
                placeholder="Choose or enter a course"
                required
                value={studentCourse}
                onChange={(event) => setStudentCourse(event.target.value)}
              />
              <datalist id="existing-courses">
                {courses.map((course) => <option key={course} value={course} />)}
              </datalist>
            </div>
            <div className="student-field">
              <label htmlFor="student-class-time">Start time</label>
              <input
                id="student-class-time"
                list="existing-class-times"
                required
                type="time"
                value={studentClassTime}
                onChange={(event) => setStudentClassTime(event.target.value)}
              />
              <datalist id="existing-class-times">
                {classTimes.map((time) => <option key={time} value={time} />)}
              </datalist>
            </div>
            <div className="student-field">
              <label htmlFor="student-class-end-time">End time</label>
              <input
                id="student-class-end-time"
                list="existing-class-end-times"
                required
                type="time"
                value={studentClassEndTime}
                onChange={(event) => setStudentClassEndTime(event.target.value)}
              />
              <datalist id="existing-class-end-times">
                {classEndTimes.map((time) => <option key={time} value={time} />)}
              </datalist>
            </div>
            <div className="student-field">
              <label htmlFor="student-phone">Phone <span>Optional</span></label>
              <input
                autoComplete="tel"
                id="student-phone"
                maxLength={32}
                placeholder="Phone number"
                type="tel"
                value={studentPhone}
                onChange={(event) => setStudentPhone(event.target.value)}
              />
            </div>
            <div className="student-field student-field-wide">
              <label htmlFor="student-details">Other details <span>Optional</span></label>
              <textarea
                id="student-details"
                maxLength={500}
                placeholder="Anything else you want to remember"
                rows={2}
                value={studentDetails}
                onChange={(event) => setStudentDetails(event.target.value)}
              />
            </div>
            <div className="student-form-actions">
              <button className="button button-primary" disabled={addingStudent} type="submit">
                {addingStudent ? "Adding…" : "Save student"}
              </button>
              <button
                className="button button-quiet cancel-add"
                disabled={addingStudent}
                onClick={() => {
                  setShowAddStudent(false);
                  setStudentName("");
                  setStudentCourse("");
                  setStudentClassTime("");
                  setStudentClassEndTime("");
                  setStudentPhone("");
                  setStudentDetails("");
                }}
                type="button"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {actionError && <p className="message message-error" role="alert">{actionError}</p>}
        {loadError && (
          <div className="load-error" role="alert">
            <p>Couldn’t load this register.</p>
            <span>{loadError}</span>
            <button className="button button-quiet" onClick={() => setReload((current) => current + 1)} type="button">
              Try again
            </button>
          </div>
        )}

        <section className="student-list" aria-label="Students and attendance">
          {!loadError && loading && <p className="list-message">Loading your register…</p>}
          {!loadError && !loading && students.length === 0 && (
            <div className="empty-state">
              <span className="empty-mark" aria-hidden="true">+</span>
              <h3>Your student list starts here</h3>
              <p>Add a name, course, and class time, then mark attendance each day.</p>
              <button className="button button-primary" onClick={() => setShowAddStudent(true)} type="button">
                Add your first student
              </button>
            </div>
          )}
          {!loading && students.length > 0 && filteredStudents.length === 0 && (
            <div className="empty-state filter-empty-state">
              <h3>No students match these filters</h3>
              <button
                className="button button-quiet"
                onClick={() => {
                  setCourseFilter("all");
                  setScheduleFilter("all");
                }}
                type="button"
              >
                Clear filters
              </button>
            </div>
          )}
          {!loading && filteredStudents.map((student) => {
            const status = attendanceByStudent.get(student.id);
            const saving = savingIds.has(student.id);
            return (
              <article className="student-row" key={student.id}>
                <div className="student-info">
                  <h3>{student.name}</h3>
                  <p className="student-details">
                    {student.course || "Course not set"}
                    {student.class_time && (
                      <span>
                        {" · "}
                        {formatClassTime(student.class_time)}
                        {student.class_end_time && ` – ${formatClassTime(student.class_end_time)}`}
                      </span>
                    )}
                  </p>
                  {student.phone && (
                    <a className="student-phone" href={`tel:${student.phone}`}>
                      {student.phone}
                    </a>
                  )}
                  {student.details && <p className="student-note">{student.details}</p>}
                </div>
                <div className="student-row-controls">
                  <div className="attendance-actions" aria-label={`Attendance for ${student.name}`}>
                    <button
                      aria-pressed={status === "present"}
                      className={`attendance-button present-button${status === "present" ? " is-selected" : ""}`}
                      disabled={saving || Boolean(loadError) || deletingStudentId === student.id}
                      onClick={() => setStudentAttendance(student.id, "present")}
                      type="button"
                    >
                      <span aria-hidden="true">✓</span> Present
                    </button>
                    <button
                      aria-pressed={status === "absent"}
                      className={`attendance-button absent-button${status === "absent" ? " is-selected" : ""}`}
                      disabled={saving || Boolean(loadError) || deletingStudentId === student.id}
                      onClick={() => setStudentAttendance(student.id, "absent")}
                      type="button"
                    >
                      <span aria-hidden="true">–</span> Absent
                    </button>
                  </div>
                  {confirmDeleteStudentId === student.id ? (
                    <div className="delete-confirmation" role="group" aria-label={`Delete ${student.name}`}>
                      <span>Delete student and attendance?</span>
                      <button
                        className="delete-confirm-button"
                        disabled={Boolean(deletingStudentId)}
                        onClick={() => deleteStudent(student)}
                        type="button"
                      >
                        {deletingStudentId === student.id ? "Deleting…" : "Delete"}
                      </button>
                      <button
                        className="delete-cancel-button"
                        disabled={Boolean(deletingStudentId)}
                        onClick={() => setConfirmDeleteStudentId("")}
                        type="button"
                      >
                        Keep
                      </button>
                    </div>
                  ) : (
                    <button
                      className="delete-student-button"
                      disabled={Boolean(deletingStudentId)}
                      onClick={() => setConfirmDeleteStudentId(student.id)}
                      type="button"
                    >
                      Delete
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </section>
        {!loading && filteredStudents.length > 0 && (
          <p className="register-hint">Tap a marked status again to clear it.</p>
        )}
      </main>
    </div>
  );
}

export default function App() {
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState("");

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
        if (error) setAuthError(error.message);
        else setSession(data.session);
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

  if (!isSupabaseConfigured) return <ConfigurationMessage />;
  if (authLoading) {
    return <main className="loading-page"><Brand /><p>Opening your register…</p></main>;
  }
  if (authError) {
    return (
      <main className="loading-page">
        <Brand />
        <p className="message message-error" role="alert">{authError}</p>
      </main>
    );
  }
  if (!session) return <AuthPage />;
  return <AttendancePage user={session.user} />;
}
