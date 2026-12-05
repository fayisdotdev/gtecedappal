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
  const student = row.student ?? row.students ?? {};
  return {
    id: row.enrollment_id ?? row.id,
    studentId: row.student_id,
    studentCode: student.student_code ?? row.student_code ?? "",
    name: student.name ?? row.name,
    course: row.course,
    batchTime: row.batch_time.slice(0, 5),
  };
}

function fromAttendanceRow(row) {
  return {
    id: row.id,
    studentId: row.enrollment_id,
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
    lock: (
      <>
        <rect x="4" y="10" width="16" height="11" rx="2" />
        <path d="M8 10V7a4 4 0 1 1 8 0v3m-4 5v2" />
      </>
    ),
    user: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M5 21a7 7 0 0 1 14 0" />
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
  const [studentCode, setStudentCode] = useState("");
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
        studentCode: studentCode.trim(),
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
        Use the student&apos;s school-wide ID to keep their department records
        together.
      </p>
      <form className="student-form" onSubmit={handleSubmit}>
        <label>
          School-wide student ID
          <input
            autoFocus
            required
            maxLength={64}
            value={studentCode}
            onChange={(event) => setStudentCode(event.target.value)}
            placeholder="e.g. STU-1042"
          />
        </label>
        <label>
          Student name
          <input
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
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState("");
  const [mobileNumber, setMobileNumber] = useState("");
  const [subject, setSubject] = useState("");
  const [department, setDepartment] = useState("");
  const [departments, setDepartments] = useState([]);
  const [departmentsLoading, setDepartmentsLoading] = useState(false);
  const [departmentError, setDepartmentError] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isSignUp) return undefined;
    let active = true;
    setDepartmentsLoading(true);
    setDepartmentError("");

    supabase
      .from("departments")
      .select("id, name")
      .eq("is_active", true)
      .order("name")
      .then(({ data, error }) => {
        if (!active) return;
        if (error) throw error;
        setDepartments(data ?? []);
      })
      .catch((error) => {
        if (active) setDepartmentError(errorMessage(error));
      })
      .finally(() => {
        if (active) setDepartmentsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isSignUp]);

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      if (isSignUp) {
        if (password !== confirmPassword) {
          throw new Error("The passwords do not match.");
        }
        const selectedDepartment = departments.find(
          (item) => item.id === department,
        );
        if (!selectedDepartment) {
          throw new Error("Choose a department before sending your request.");
        }
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              account_type: "teacher",
              mobile_number: mobileNumber.trim(),
              subject: subject.trim(),
              department: selectedDepartment.name,
              department_id: selectedDepartment.id,
            },
          },
        });
        if (signUpError) throw signUpError;
        setSuccess(
          "Your request has been sent to the administrator. You can sign in after it is approved.",
        );
        setIsSignUp(false);
        setPassword("");
        setConfirmPassword("");
        if (data.session) onSignedIn();
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInError) throw signInError;
        onSignedIn();
      }
    } catch (submitError) {
      setError(errorMessage(submitError));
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
        <h1 id="login-title">{isSignUp ? "Request teacher access" : "Welcome back"}</h1>
        <p className="login-description">
          {isSignUp
            ? "Create your teacher account. An administrator must approve it before you can use the register."
            : "Sign in to manage your students and mark attendance."}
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
          {isSignUp && (
            <>
              <label>
                <span>
                  Mobile number <span className="optional-label">Optional</span>
                </span>
                <input
                  type="tel"
                  autoComplete="tel"
                  maxLength={32}
                  value={mobileNumber}
                  onChange={(event) => setMobileNumber(event.target.value)}
                  placeholder="Add a contact number"
                />
              </label>
              <label>
                <span>
                  Subject <span className="optional-label">Optional</span>
                </span>
                <input
                  maxLength={100}
                  value={subject}
                  onChange={(event) => setSubject(event.target.value)}
                  placeholder="e.g. Mathematics"
                />
              </label>
              <label>
                Department
                <select
                  required
                  value={department}
                  disabled={departmentsLoading || departments.length === 0}
                  onChange={(event) => setDepartment(event.target.value)}
                >
                  <option value="">
                    {departmentsLoading ? "Loading departments…" : "Select your department"}
                  </option>
                  {departments.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
              {departmentError && (
                <p className="form-error" role="alert">
                  Departments could not be loaded: {departmentError}
                </p>
              )}
              {!departmentsLoading && departments.length === 0 && !departmentError && (
                <p className="form-error" role="status">
                  No departments are available yet. Contact the administrator.
                </p>
              )}
            </>
          )}
          <label>
            {isSignUp ? "Create password" : "Password"}
            <span className="password-input-wrap">
              <input
                id="teacher-password"
                autoComplete={isSignUp ? "new-password" : "current-password"}
                required
                minLength={isSignUp ? 8 : undefined}
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder={isSignUp ? "At least 8 characters" : "Enter your password"}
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
          {isSignUp && (
            <label>
              Confirm password
              <input
                autoComplete="new-password"
                required
                minLength={8}
                type="password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                placeholder="Enter the password again"
              />
            </label>
          )}
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          {success && (
            <p className="auth-success-message" role="status">
              {success}
            </p>
          )}
          <button
            className="button button-primary login-submit"
            type="submit"
            disabled={
              busy ||
              (isSignUp && (departmentsLoading || departments.length === 0))
            }
          >
            {busy
              ? isSignUp
                ? "Sending request…"
                : "Signing in…"
              : isSignUp
                ? "Send signup request"
                : "Sign in"}
          </button>
        </form>
        <p className="login-invite-note">
          {isSignUp ? "Already have an account?" : "New teacher?"}{" "}
          <button
            className="login-mode-toggle"
            type="button"
            onClick={() => {
              setIsSignUp((current) => !current);
              setError("");
              setSuccess("");
            }}
          >
            {isSignUp ? "Sign in" : "Request access"}
          </button>
        </p>
      </section>
    </main>
  );
}

function AccountAccessPage({
  title,
  description,
  error,
  notice,
  actionLabel,
  onAction,
  onSignOut,
}) {
  return (
    <main className="login-page">
      <section className="login-card access-card" aria-labelledby="access-title">
        <a className="brand login-brand" href="/" aria-label="GTEC Edappal home">
          <img className="brand-logo" src={logoUrl} alt="" />
          <span>GTEC Edappal</span>
        </a>
        <p className="login-kicker">Teacher workspace</p>
        <h1 id="access-title">{title}</h1>
        <p className="login-description">{description}</p>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {notice && (
          <p className="auth-success-message" role="status">
            {notice}
          </p>
        )}
        <div className="access-actions">
          {actionLabel && (
            <button
              className="button button-primary"
              type="button"
              onClick={onAction}
            >
              {actionLabel}
            </button>
          )}
          <button className="button button-outline" type="button" onClick={onSignOut}>
            Sign out
          </button>
        </div>
      </section>
    </main>
  );
}

function AdminApprovalsPage() {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [savingUserId, setSavingUserId] = useState("");
  const [reloadRequests, setReloadRequests] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError("");

    supabase
      .from("teacher_signup_requests")
      .select(
        "user_id, email, mobile_number, subject, department:departments(name), created_at",
      )
      .eq("status", "pending")
      .order("created_at", { ascending: true })
      .limit(100)
      .then(({ data, error }) => {
        if (!active) return;
        if (error) throw error;
        setRequests(data ?? []);
      })
      .catch((error) => {
        if (active) setLoadError(errorMessage(error));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [reloadRequests]);

  async function reviewRequest(request, status) {
    setSavingUserId(request.user_id);
    setActionError("");
    setNotice("");
    try {
      const { error } = await supabase.rpc("review_teacher_signup", {
        p_user_id: request.user_id,
        p_status: status,
      });
      if (error) throw error;
      setRequests((current) =>
        current.filter((item) => item.user_id !== request.user_id),
      );
      setNotice(
        status === "approved"
          ? `${request.email} is approved and can sign in.`
          : `${request.email} was declined.`,
      );
    } catch (error) {
      setActionError(`The request could not be updated: ${errorMessage(error)}`);
    } finally {
      setSavingUserId("");
    }
  }

  return (
    <>
      <section className="page-heading" aria-labelledby="admin-title">
        <div>
          <p className="date-line">Administrator workspace</p>
          <h1 id="admin-title">Teacher requests</h1>
          <p className="page-subtitle">
            Review teacher details before granting access to the register.
          </p>
        </div>
        <button
          className="button button-outline"
          type="button"
          disabled={loading}
          onClick={() => setReloadRequests((current) => current + 1)}
        >
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </section>

      {(loadError || actionError || notice) && (
        <p
          className={
            loadError || actionError
              ? "profile-feedback is-error"
              : "profile-feedback"
          }
          role={loadError || actionError ? "alert" : "status"}
        >
          {loadError
            ? `Requests could not be loaded: ${loadError}`
            : actionError || notice}
        </p>
      )}

      <section className="admin-requests" aria-label="Pending teacher requests">
        {loading ? (
          <div className="empty-state" role="status">
            <h2>Loading teacher requests</h2>
            <p>Checking for new signup requests.</p>
          </div>
        ) : !loadError && requests.length === 0 ? (
          <div className="empty-state">
            <h2>No pending requests</h2>
            <p>New teacher signups will appear here for review.</p>
          </div>
        ) : (
          requests.map((request) => (
            <article className="admin-request" key={request.user_id}>
              <div className="admin-request-heading">
                <div>
                  <h2>{request.email}</h2>
                  <p>
                    Requested{" "}
                    {new Date(request.created_at).toLocaleDateString(undefined, {
                      dateStyle: "medium",
                    })}
                  </p>
                </div>
                <span className="request-status">Pending</span>
              </div>
              <dl className="admin-request-details">
                <div>
                  <dt>Mobile</dt>
                  <dd>{request.mobile_number || "Not provided"}</dd>
                </div>
                <div>
                  <dt>Subject</dt>
                  <dd>{request.subject || "Not provided"}</dd>
                </div>
                <div>
                  <dt>Department</dt>
                  <dd>{request.department?.name || "Not provided"}</dd>
                </div>
              </dl>
              <div className="admin-request-actions">
                <button
                  className="button button-primary"
                  type="button"
                  disabled={Boolean(savingUserId)}
                  onClick={() => reviewRequest(request, "approved")}
                >
                  {savingUserId === request.user_id ? "Saving…" : "Approve"}
                </button>
                <button
                  className="button button-outline"
                  type="button"
                  disabled={Boolean(savingUserId)}
                  onClick={() => reviewRequest(request, "rejected")}
                >
                  Decline
                </button>
              </div>
            </article>
          ))
        )}
      </section>
    </>
  );
}

function AdminTeachersPage() {
  const [teachers, setTeachers] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [savingUserId, setSavingUserId] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");

    Promise.all([
      supabase
        .from("teacher_signup_requests")
        .select(
          "user_id, email, mobile_number, subject, department_id, status, is_active, department:departments(id, name)",
        )
        .order("email"),
      supabase
        .from("departments")
        .select("id, name, is_active")
        .order("name"),
    ])
      .then(([teacherResult, departmentResult]) => {
        if (!active) return;
        if (teacherResult.error) throw teacherResult.error;
        if (departmentResult.error) throw departmentResult.error;
        setTeachers(teacherResult.data ?? []);
        setDepartments(departmentResult.data ?? []);
      })
      .catch((error) => {
        if (active) setError(errorMessage(error));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [reload]);

  function updateTeacher(userId, key, value) {
    setTeachers((current) =>
      current.map((teacher) =>
        teacher.user_id === userId ? { ...teacher, [key]: value } : teacher,
      ),
    );
  }

  async function saveTeacher(teacher, overrides = {}) {
    const updated = { ...teacher, ...overrides };
    setSavingUserId(teacher.user_id);
    setError("");
    setNotice("");
    try {
      const { error: saveError } = await supabase.rpc("admin_update_teacher", {
        p_user_id: updated.user_id,
        p_mobile_number: updated.mobile_number,
        p_subject: updated.subject,
        p_department_id: updated.department_id,
        p_is_active: updated.is_active,
      });
      if (saveError) throw saveError;
      setTeachers((current) =>
        current.map((item) =>
          item.user_id === updated.user_id
            ? {
                ...updated,
                department: departments.find(
                  (department) => department.id === updated.department_id,
                ),
              }
            : item,
        ),
      );
      setNotice(`Saved changes for ${updated.email}.`);
    } catch (saveError) {
      setError(`Teacher details could not be saved: ${errorMessage(saveError)}`);
    } finally {
      setSavingUserId("");
    }
  }

  async function reopenRequest(teacher) {
    setSavingUserId(teacher.user_id);
    setError("");
    setNotice("");
    try {
      const { error: updateError } = await supabase.rpc("admin_set_teacher_status", {
        p_user_id: teacher.user_id,
        p_status: "pending",
      });
      if (updateError) throw updateError;
      updateTeacher(teacher.user_id, "status", "pending");
      setNotice(`Reopened the signup request for ${teacher.email}.`);
    } catch (updateError) {
      setError(`The request could not be reopened: ${errorMessage(updateError)}`);
    } finally {
      setSavingUserId("");
    }
  }

  return (
    <>
      <section className="page-heading" aria-labelledby="admin-teachers-title">
        <div>
          <h1 id="admin-teachers-title">Teacher accounts</h1>
          <p className="page-subtitle">
            Edit teacher details, assign departments, and suspend or restore access.
          </p>
        </div>
        <button
          className="button button-outline"
          type="button"
          disabled={loading}
          onClick={() => setReload((current) => current + 1)}
        >
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </section>
      <p className="admin-note">
        Changing a teacher&apos;s department does not move their student
        enrollments. Reassign or deactivate those separately in Students.
      </p>
      {(error || notice) && (
        <p
          className={error ? "profile-feedback is-error" : "profile-feedback"}
          role={error ? "alert" : "status"}
        >
          {error || notice}
        </p>
      )}
      {loading ? (
        <div className="empty-state" role="status">
          <h2>Loading teacher accounts</h2>
        </div>
      ) : !error && teachers.length === 0 ? (
        <div className="empty-state">
          <h2>No teacher accounts found</h2>
        </div>
      ) : (
        <div className="admin-list">
          {teachers.map((teacher) => (
            <article className="admin-record" key={teacher.user_id}>
              <div className="admin-record-heading">
                <div>
                  <h2>{teacher.email || "Email unavailable"}</h2>
                  <p>
                    {teacher.status === "approved"
                      ? teacher.is_active
                        ? "Approved · Active"
                        : "Approved · Suspended"
                      : teacher.status === "pending"
                        ? "Signup pending"
                        : "Signup declined"}
                  </p>
                </div>
                {teacher.status === "rejected" && (
                  <button
                    className="button button-outline"
                    type="button"
                    disabled={Boolean(savingUserId)}
                    onClick={() => reopenRequest(teacher)}
                  >
                    {savingUserId === teacher.user_id
                      ? "Reopening…"
                      : "Reopen request"}
                  </button>
                )}
              </div>
              <div className="admin-record-fields">
                <label>
                  Mobile number
                  <input
                    type="tel"
                    maxLength={32}
                    value={teacher.mobile_number}
                    onChange={(event) =>
                      updateTeacher(
                        teacher.user_id,
                        "mobile_number",
                        event.target.value,
                      )
                    }
                  />
                </label>
                <label>
                  Subject
                  <input
                    maxLength={100}
                    value={teacher.subject}
                    onChange={(event) =>
                      updateTeacher(teacher.user_id, "subject", event.target.value)
                    }
                  />
                </label>
                <label>
                  Department
                  <select
                    value={teacher.department_id}
                    onChange={(event) =>
                      updateTeacher(
                        teacher.user_id,
                        "department_id",
                        event.target.value,
                      )
                    }
                  >
                    {departments.map((department) => (
                      <option key={department.id} value={department.id}>
                        {department.name}
                        {!department.is_active ? " (inactive)" : ""}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="admin-record-actions">
                <button
                  className="button button-primary"
                  type="button"
                  disabled={Boolean(savingUserId)}
                  onClick={() => saveTeacher(teacher)}
                >
                  {savingUserId === teacher.user_id
                    ? "Saving…"
                    : "Save teacher details"}
                </button>
                {teacher.status === "approved" && (
                  <button
                    className="button button-outline"
                    type="button"
                    disabled={Boolean(savingUserId)}
                    onClick={() =>
                      saveTeacher(teacher, {
                        is_active: !teacher.is_active,
                      })
                    }
                  >
                    {teacher.is_active ? "Suspend access" : "Restore access"}
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}

function AdminDepartmentsPage() {
  const [departments, setDepartments] = useState([]);
  const [newName, setNewName] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingId, setSavingId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    supabase
      .from("departments")
      .select("id, name, is_active")
      .order("name")
      .then(({ data, error }) => {
        if (!active) return;
        if (error) throw error;
        setDepartments(data ?? []);
      })
      .catch((error) => {
        if (active) setError(errorMessage(error));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reload]);

  async function addDepartment(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const { data, error } = await supabase
        .from("departments")
        .insert({ name: newName.trim() })
        .select("id, name, is_active")
        .single();
      if (error) throw error;
      setDepartments((current) =>
        [...current, data].sort((a, b) => a.name.localeCompare(b.name)),
      );
      setNewName("");
      setNotice(`${data.name} was added.`);
    } catch (error) {
      setError(`Department could not be added: ${errorMessage(error)}`);
    } finally {
      setSaving(false);
    }
  }

  async function updateDepartment(department, changes) {
    const updated = { ...department, ...changes };
    setSavingId(department.id);
    setError("");
    setNotice("");
    try {
      const { error } = await supabase
        .from("departments")
        .update({
          name: updated.name.trim(),
          is_active: updated.is_active,
        })
        .eq("id", department.id)
        .select("id")
        .single();
      if (error) throw error;
      setDepartments((current) =>
        current.map((item) => (item.id === department.id ? updated : item)),
      );
      setNotice(`Saved ${updated.name}.`);
    } catch (error) {
      setError(`Department could not be updated: ${errorMessage(error)}`);
    } finally {
      setSavingId("");
    }
  }

  return (
    <>
      <section className="page-heading" aria-labelledby="admin-departments-title">
        <div>
          <h1 id="admin-departments-title">Departments</h1>
          <p className="page-subtitle">
            Add or rename departments. Deactivate departments instead of deleting.
          </p>
        </div>
        <button
          className="button button-outline"
          type="button"
          disabled={loading}
          onClick={() => setReload((current) => current + 1)}
        >
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </section>
      <form className="admin-department-create" onSubmit={addDepartment}>
        <label>
          New department
          <input
            required
            maxLength={100}
            value={newName}
            onChange={(event) => setNewName(event.target.value)}
            placeholder="e.g. Computer Science"
          />
        </label>
        <button className="button button-primary" type="submit" disabled={saving}>
          {saving ? "Adding…" : "Add department"}
        </button>
      </form>
      {(error || notice) && (
        <p
          className={error ? "profile-feedback is-error" : "profile-feedback"}
          role={error ? "alert" : "status"}
        >
          {error || notice}
        </p>
      )}
      {loading ? (
        <div className="empty-state" role="status">
          <h2>Loading departments</h2>
        </div>
      ) : (
        <div className="admin-list">
          {departments.map((department) => (
            <DepartmentEditor
              key={department.id}
              department={department}
              saving={savingId === department.id}
              onSave={(changes) => updateDepartment(department, changes)}
            />
          ))}
        </div>
      )}
    </>
  );
}

function DepartmentEditor({ department, saving, onSave }) {
  const [name, setName] = useState(department.name);
  return (
    <article className="admin-record department-record">
      <label>
        Department name
        <input
          maxLength={100}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <span className={department.is_active ? "request-status is-active" : "request-status"}>
        {department.is_active ? "Active" : "Inactive"}
      </span>
      <div className="admin-record-actions">
        <button
          className="button button-primary"
          type="button"
          disabled={saving}
          onClick={() => onSave({ name: name.trim() })}
        >
          {saving ? "Saving…" : "Save name"}
        </button>
        <button
          className="button button-outline"
          type="button"
          disabled={saving}
          onClick={() => onSave({ is_active: !department.is_active })}
        >
          {department.is_active ? "Deactivate" : "Activate"}
        </button>
      </div>
    </article>
  );
}

function AdminStudentsPage() {
  const [students, setStudents] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");

    Promise.all([
      supabase
        .from("students")
        .select("id, student_code, name")
        .order("name"),
      supabase
        .from("student_enrollments")
        .select(
          "id, student_id, department_id, teacher_id, course, batch_time, is_active, created_at",
        )
        .order("created_at"),
      supabase
        .from("departments")
        .select("id, name, is_active")
        .order("name"),
      supabase
        .from("teacher_signup_requests")
        .select("user_id, email, department_id, status, is_active")
        .order("email"),
    ])
      .then(([studentResult, enrollmentResult, departmentResult, teacherResult]) => {
        if (!active) return;
        if (studentResult.error) throw studentResult.error;
        if (enrollmentResult.error) throw enrollmentResult.error;
        if (departmentResult.error) throw departmentResult.error;
        if (teacherResult.error) throw teacherResult.error;

        const departmentById = new Map(
          (departmentResult.data ?? []).map((department) => [
            department.id,
            department,
          ]),
        );
        const teacherById = new Map(
          (teacherResult.data ?? []).map((teacher) => [teacher.user_id, teacher]),
        );
        const enrollmentsByStudent = new Map();
        for (const enrollment of enrollmentResult.data ?? []) {
          const enriched = {
            ...enrollment,
            department: departmentById.get(enrollment.department_id),
            teacher: teacherById.get(enrollment.teacher_id),
          };
          const current = enrollmentsByStudent.get(enrollment.student_id) ?? [];
          current.push(enriched);
          enrollmentsByStudent.set(enrollment.student_id, current);
        }

        setStudents(
          (studentResult.data ?? []).map((student) => ({
            ...student,
            enrollments: enrollmentsByStudent.get(student.id) ?? [],
          })),
        );
        setDepartments(departmentResult.data ?? []);
        setTeachers(teacherResult.data ?? []);
      })
      .catch((error) => {
        if (active) setError(errorMessage(error));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [reload]);

  const filteredStudents = students.filter((student) => {
    const term = search.trim().toLowerCase();
    return (
      !term ||
      student.name.toLowerCase().includes(term) ||
      (student.student_code ?? "").toLowerCase().includes(term) ||
      student.enrollments.some(
        (enrollment) =>
          enrollment.course.toLowerCase().includes(term) ||
          enrollment.department?.name.toLowerCase().includes(term) ||
          enrollment.teacher?.email.toLowerCase().includes(term),
      )
    );
  });

  function refresh(message = "") {
    if (message) setNotice(message);
    setReload((current) => current + 1);
  }

  return (
    <>
      <section className="page-heading" aria-labelledby="admin-students-title">
        <div>
          <h1 id="admin-students-title">Students and enrollments</h1>
          <p className="page-subtitle">
            Keep one school-wide identity and manage each department enrollment
            separately.
          </p>
        </div>
        <button
          className="button button-outline"
          type="button"
          disabled={loading}
          onClick={() => setReload((current) => current + 1)}
        >
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </section>
      <p className="admin-note">
        Assigning an existing school-wide ID combines its enrollments under one
        student identity. Attendance stays attached to each enrollment. To keep a
        student in two departments, add a second enrollment instead of moving the
        first one.
      </p>
      <AdminEnrollmentForm
        departments={departments}
        teachers={teachers}
        onCreated={() => refresh("Student enrollment added.")}
      />
      <div className="admin-student-toolbar">
        <label className="search-field">
          <Icon name="search" size={17} />
          <span className="sr-only">Search students</span>
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by ID, name, course, or department"
          />
        </label>
        <span>{filteredStudents.length} students</span>
      </div>
      {(error || notice) && (
        <p
          className={error ? "profile-feedback is-error" : "profile-feedback"}
          role={error ? "alert" : "status"}
        >
          {error || notice}
        </p>
      )}
      {loading ? (
        <div className="empty-state" role="status">
          <h2>Loading students</h2>
        </div>
      ) : !error && filteredStudents.length === 0 ? (
        <div className="empty-state">
          <h2>{students.length ? "No students match this search" : "No students yet"}</h2>
          <p>Add an enrollment above to create a student record.</p>
        </div>
      ) : (
        <div className="admin-list">
          {filteredStudents.map((student) => (
            <AdminStudentRecord
              key={student.id}
              student={student}
              departments={departments}
              teachers={teachers}
              onChanged={refresh}
            />
          ))}
        </div>
      )}
    </>
  );
}

function AdminEnrollmentForm({ departments, teachers, onCreated }) {
  const activeDepartments = useMemo(
    () => departments.filter((department) => department.is_active),
    [departments],
  );
  const [studentCode, setStudentCode] = useState("");
  const [name, setName] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [teacherId, setTeacherId] = useState("");
  const [course, setCourse] = useState("");
  const [batchTime, setBatchTime] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const eligibleTeachers = teachers.filter(
    (teacher) =>
      teacher.status === "approved" &&
      teacher.is_active &&
      teacher.department_id === departmentId,
  );

  useEffect(() => {
    if (!activeDepartments.some((department) => department.id === departmentId)) {
      setDepartmentId(activeDepartments[0]?.id ?? "");
    }
  }, [activeDepartments, departmentId]);

  async function createEnrollment(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const { error } = await supabase.rpc("admin_create_student_enrollment", {
        p_student_code: studentCode.trim(),
        p_name: name.trim(),
        p_department_id: departmentId,
        p_course: course.trim(),
        p_batch_time: batchTime,
        p_teacher_id: teacherId || null,
      });
      if (error) throw error;
      setStudentCode("");
      setName("");
      setCourse("");
      setBatchTime("");
      setTeacherId("");
      onCreated();
    } catch (error) {
      setError(`Enrollment could not be added: ${errorMessage(error)}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <details className="admin-enrollment-create" open>
      <summary>Add a student enrollment</summary>
      <form className="admin-record-fields" onSubmit={createEnrollment}>
        <label>
          School-wide student ID
          <input
            required
            maxLength={64}
            value={studentCode}
            onChange={(event) => setStudentCode(event.target.value)}
          />
        </label>
        <label>
          Student name
          <input
            required
            maxLength={80}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <label>
          Department
          <select
            required
            value={departmentId}
            disabled={activeDepartments.length === 0}
            onChange={(event) => {
              setDepartmentId(event.target.value);
              setTeacherId("");
            }}
          >
            {activeDepartments.map((department) => (
              <option key={department.id} value={department.id}>
                {department.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Course
          <input
            required
            maxLength={80}
            value={course}
            onChange={(event) => setCourse(event.target.value)}
          />
        </label>
        <label>
          Batch start time
          <input
            required
            type="time"
            value={batchTime}
            onChange={(event) => setBatchTime(event.target.value)}
          />
        </label>
        <label>
          Assigned teacher
          <select
            value={teacherId}
            onChange={(event) => setTeacherId(event.target.value)}
          >
            <option value="">Unassigned</option>
            {eligibleTeachers.map((teacher) => (
              <option key={teacher.user_id} value={teacher.user_id}>
                {teacher.email}
              </option>
            ))}
          </select>
        </label>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {activeDepartments.length === 0 && (
          <p className="form-error" role="status">
            Add an active department before creating enrollments.
          </p>
        )}
        <button
          className="button button-primary"
          type="submit"
          disabled={saving || activeDepartments.length === 0}
        >
          {saving ? "Adding…" : "Add enrollment"}
        </button>
      </form>
    </details>
  );
}

function AdminStudentRecord({ student, departments, teachers, onChanged }) {
  return (
    <article className="admin-record admin-student-record">
      <AdminStudentIdentity
        student={student}
        onSaved={(message) => onChanged(message)}
      />
      <div className="admin-student-enrollments">
        <div className="admin-subheading">
          <h3>Department enrollments</h3>
          <span>{student.enrollments.length}</span>
        </div>
        {student.enrollments.length === 0 ? (
          <p className="admin-note">No enrollments are attached to this student.</p>
        ) : (
          student.enrollments.map((enrollment) => (
            <AdminEnrollmentEditor
              key={enrollment.id}
              enrollment={enrollment}
              departments={departments}
              teachers={teachers}
              onSaved={() => onChanged()}
            />
          ))
        )}
      </div>
    </article>
  );
}

function AdminStudentIdentity({ student, onSaved }) {
  const [studentCode, setStudentCode] = useState(student.student_code ?? "");
  const [name, setName] = useState(student.name);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function saveIdentity(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const { data, error } = await supabase.rpc("admin_update_student_identity", {
        p_student_id: student.id,
        p_student_code: studentCode.trim(),
        p_name: name.trim(),
      });
      if (error) throw error;
      if (!data) throw new Error("Supabase did not return the saved student ID.");
      onSaved(
        data === student.id
          ? "Student identity saved."
          : "Matching student IDs combined. Enrollments and attendance histories were retained.",
      );
    } catch (error) {
      setError(`Student identity could not be saved: ${errorMessage(error)}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="admin-student-identity" onSubmit={saveIdentity}>
      <label>
        School-wide student ID
        <input
          required
          maxLength={64}
          value={studentCode}
          onChange={(event) => setStudentCode(event.target.value)}
        />
      </label>
      <label>
        Student name
        <input
          required
          maxLength={80}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <button className="button button-outline" type="submit" disabled={saving}>
        {saving ? "Saving…" : "Save identity"}
      </button>
    </form>
  );
}

function AdminEnrollmentEditor({ enrollment, departments, teachers, onSaved }) {
  const activeDepartments = useMemo(
    () => departments.filter((department) => department.is_active),
    [departments],
  );
  const currentDepartmentActive = activeDepartments.some(
    (department) => department.id === enrollment.department_id,
  );
  const [departmentId, setDepartmentId] = useState(
    currentDepartmentActive ? enrollment.department_id : "",
  );
  const eligibleTeachers = teachers.filter(
    (teacher) =>
      teacher.status === "approved" &&
      teacher.is_active &&
      teacher.department_id === departmentId,
  );
  const currentTeacherEligible = eligibleTeachers.some(
    (teacher) => teacher.user_id === enrollment.teacher_id,
  );
  const [teacherId, setTeacherId] = useState(
    currentTeacherEligible ? enrollment.teacher_id : "",
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!activeDepartments.some((department) => department.id === departmentId)) {
      setDepartmentId("");
      setTeacherId("");
    }
  }, [activeDepartments, departmentId]);

  async function saveAssignment(isActive = enrollment.is_active) {
    setSaving(true);
    setError("");
    try {
      const { error } = await supabase.rpc("admin_set_enrollment", {
        p_enrollment_id: enrollment.id,
        p_department_id: departmentId,
        p_is_active: isActive,
        p_teacher_id: teacherId || null,
      });
      if (error) throw error;
      onSaved();
    } catch (error) {
      setError(`Enrollment could not be updated: ${errorMessage(error)}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="admin-enrollment-row">
      <div className="admin-enrollment-meta">
        <strong>{enrollment.course}</strong>
        <span>{formatTime(enrollment.batch_time)}</span>
        <span>{enrollment.is_active ? "Active" : "Inactive"}</span>
      </div>
      <div className="admin-record-fields">
        <label>
          Department
          <select
            required
            value={departmentId}
            onChange={(event) => {
              setDepartmentId(event.target.value);
              setTeacherId("");
            }}
          >
            <option value="">Choose department</option>
            {activeDepartments.map((department) => (
              <option key={department.id} value={department.id}>
                {department.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Assigned teacher
          <select
            value={teacherId}
            onChange={(event) => setTeacherId(event.target.value)}
          >
            <option value="">Unassigned</option>
            {eligibleTeachers.map((teacher) => (
              <option key={teacher.user_id} value={teacher.user_id}>
                {teacher.email}
              </option>
            ))}
          </select>
        </label>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="admin-record-actions">
        <button
          className="button button-primary"
          type="button"
          disabled={saving || !departmentId}
          onClick={() => saveAssignment()}
        >
          {saving ? "Saving…" : "Save enrollment"}
        </button>
        <button
          className="button button-outline"
          type="button"
          disabled={saving || !departmentId}
          onClick={() => saveAssignment(!enrollment.is_active)}
        >
          {enrollment.is_active ? "Deactivate" : "Reactivate"}
        </button>
      </div>
    </section>
  );
}

function AdminWorkspace() {
  const [section, setSection] = useState("requests");
  const sections = [
    ["requests", "Signup requests"],
    ["teachers", "Teachers"],
    ["students", "Students"],
    ["departments", "Departments"],
  ];

  return (
    <>
      <nav className="admin-tabs" aria-label="Admin sections">
        {sections.map(([key, label]) => (
          <button
            className={section === key ? "admin-tab is-active" : "admin-tab"}
            key={key}
            type="button"
            aria-current={section === key ? "page" : undefined}
            onClick={() => setSection(key)}
          >
            {label}
          </button>
        ))}
      </nav>
      {section === "requests" && <AdminApprovalsPage />}
      {section === "teachers" && <AdminTeachersPage />}
      {section === "students" && <AdminStudentsPage />}
      {section === "departments" && <AdminDepartmentsPage />}
    </>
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

function ProfilePage({ session }) {
  const [profile, setProfile] = useState({
    mobileNumber: "",
    subject: "",
    department: "",
  });
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileLoadError, setProfileLoadError] = useState("");
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMessage, setProfileMessage] = useState("");
  const [profileError, setProfileError] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState("");
  const [passwordError, setPasswordError] = useState("");

  useEffect(() => {
    let active = true;
    setProfileLoading(true);
    setProfileLoadError("");

    supabase
      .from("teacher_signup_requests")
      .select("mobile_number, subject, department:departments(name)")
      .eq("user_id", session.user.id)
      .single()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) throw error;
        setProfile({
          mobileNumber: data.mobile_number ?? "",
          subject: data.subject ?? "",
          department: data.department?.name ?? "",
        });
      })
      .catch((error) => {
        if (active) setProfileLoadError(errorMessage(error));
      })
      .finally(() => {
        if (active) setProfileLoading(false);
      });

    return () => {
      active = false;
    };
  }, [session.user.id]);

  async function saveProfile(event) {
    event.preventDefault();
    setProfileSaving(true);
    setProfileMessage("");
    setProfileError("");
    try {
      const { data, error } = await supabase
        .from("teacher_signup_requests")
        .update({
          mobile_number: profile.mobileNumber.trim(),
          subject: profile.subject.trim(),
        })
        .eq("user_id", session.user.id)
        .select("user_id")
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("Your teacher profile could not be found.");
      setProfileMessage("Your profile details are saved.");
    } catch (error) {
      setProfileError(`Profile details could not be saved: ${errorMessage(error)}`);
    } finally {
      setProfileSaving(false);
    }
  }

  async function changePassword(event) {
    event.preventDefault();
    setPasswordMessage("");
    setPasswordError("");
    if (newPassword !== confirmPassword) {
      setPasswordError("The passwords do not match.");
      return;
    }

    setPasswordSaving(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setNewPassword("");
      setConfirmPassword("");
      setPasswordMessage("Your password has been changed.");
    } catch (error) {
      setPasswordError(`Password could not be changed: ${errorMessage(error)}`);
    } finally {
      setPasswordSaving(false);
    }
  }

  return (
    <>
      <section className="page-heading" aria-labelledby="profile-title">
        <div>
          <p className="date-line">Teacher workspace</p>
          <h1 id="profile-title">Your profile</h1>
          <p className="page-subtitle">
            Keep your contact and teaching details up to date.
          </p>
        </div>
      </section>

      <div className="profile-layout">
        <section className="profile-card" aria-labelledby="profile-details-title">
          <div className="profile-card-heading">
            <div className="profile-monogram" aria-hidden="true">
              {(session.user.email?.trim().charAt(0) || "T").toUpperCase()}
            </div>
            <div>
              <h2 id="profile-details-title">Teacher details</h2>
              <p>Your email is linked to your sign-in and can’t be changed here.</p>
            </div>
          </div>
          <form className="profile-form" onSubmit={saveProfile}>
            {profileLoadError && (
              <p className="profile-feedback is-error" role="alert">
                Profile details could not be loaded: {profileLoadError}
              </p>
            )}
            <label>
              Email address
              <input
                type="email"
                value={session.user.email ?? ""}
                readOnly
                autoComplete="email"
              />
            </label>
            <label>
              Mobile number <span className="optional-label">Optional</span>
              <input
                type="tel"
                autoComplete="tel"
                maxLength={32}
                value={profile.mobileNumber}
                disabled={profileLoading || Boolean(profileLoadError)}
                onChange={(event) =>
                  setProfile((current) => ({
                    ...current,
                    mobileNumber: event.target.value,
                  }))
                }
                placeholder="Add a contact number"
              />
            </label>
            <label>
              Subject <span className="optional-label">Optional</span>
              <input
                maxLength={100}
                value={profile.subject}
                disabled={profileLoading || Boolean(profileLoadError)}
                onChange={(event) =>
                  setProfile((current) => ({
                    ...current,
                    subject: event.target.value,
                  }))
                }
                placeholder="e.g. Mathematics"
              />
            </label>
            <label>
              Department
              <input
                value={profile.department}
                readOnly
                placeholder={profileLoading ? "Loading…" : ""}
              />
            </label>
            {(profileError || profileMessage) && (
              <p
                className={profileError ? "profile-feedback is-error" : "profile-feedback"}
                role={profileError ? "alert" : "status"}
              >
                {profileError || profileMessage}
              </p>
            )}
            <button
              className="button button-primary profile-submit"
              type="submit"
              disabled={profileSaving || profileLoading || Boolean(profileLoadError)}
            >
              {profileSaving
                ? "Saving…"
                : profileLoading
                  ? "Loading profile…"
                  : "Save profile"}
            </button>
          </form>
        </section>

        <section className="profile-card password-card" aria-labelledby="password-title">
          <div className="profile-card-heading">
            <div className="security-mark" aria-hidden="true">
              <Icon name="lock" size={18} />
            </div>
            <div>
              <h2 id="password-title">Change password</h2>
              <p>Choose a new password for your teacher account.</p>
            </div>
          </div>
          <form className="profile-form" onSubmit={changePassword}>
            <label>
              New password
              <input
                type="password"
                autoComplete="new-password"
                minLength={8}
                required
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                placeholder="At least 8 characters"
              />
            </label>
            <label>
              Confirm new password
              <input
                type="password"
                autoComplete="new-password"
                minLength={8}
                required
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                placeholder="Enter the new password again"
              />
            </label>
            {(passwordError || passwordMessage) && (
              <p
                className={
                  passwordError ? "profile-feedback is-error" : "profile-feedback"
                }
                role={passwordError ? "alert" : "status"}
              >
                {passwordError || passwordMessage}
              </p>
            )}
            <button
              className="button button-outline profile-submit"
              type="submit"
              disabled={passwordSaving}
            >
              {passwordSaving ? "Changing…" : "Change password"}
            </button>
          </form>
        </section>
      </div>
    </>
  );
}

export default function App() {
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState("");
  const [accountStatus, setAccountStatus] = useState("signed-out");
  const [accessUserId, setAccessUserId] = useState("");
  const [accessError, setAccessError] = useState("");
  const [accessRefresh, setAccessRefresh] = useState(0);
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
  const [activeTab, setActiveTab] = useState("attendance");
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
    const userId = session?.user?.id;
    if (!userId) {
      setAccountStatus("signed-out");
      setAccessUserId("");
      setAccessError("");
      return undefined;
    }

    let active = true;
    setAccountStatus("checking");
    setAccessError("");

    Promise.all([
      supabase
        .from("admins")
        .select("user_id")
        .eq("user_id", userId)
        .maybeSingle(),
      supabase
        .from("teacher_signup_requests")
        .select("status, is_active")
        .eq("user_id", userId)
        .maybeSingle(),
    ])
      .then(([adminResult, requestResult]) => {
        if (!active) return;
        if (adminResult.error) throw adminResult.error;
        if (requestResult.error) throw requestResult.error;

        const nextStatus = adminResult.data
          ? "admin"
          : requestResult.data?.status === "approved" &&
              !requestResult.data.is_active
            ? "inactive"
            : requestResult.data?.status ?? "missing";
        setAccountStatus(nextStatus);
        setAccessUserId(userId);
        if (nextStatus === "admin") setActiveTab("admin");
        else if (nextStatus === "approved") setActiveTab("attendance");
      })
      .catch((error) => {
        if (!active) return;
        setAccountStatus("error");
        setAccessUserId(userId);
        setAccessError(errorMessage(error));
      });

    return () => {
      active = false;
    };
  }, [session?.user?.id, accessRefresh]);

  useEffect(() => {
    if (
      !session?.user?.id ||
      accessUserId !== session.user.id ||
      accountStatus !== "approved"
    ) {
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
        .from("student_enrollments")
        .select(
          "id, student_id, course, batch_time, student:students(id, name, student_code)",
        )
        .eq("is_active", true),
      supabase
        .from("attendance")
          .select("id, enrollment_id, status, is_late, arrival_time")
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
  }, [
    session?.user?.id,
    accessUserId,
    accountStatus,
    selectedDate,
    reloadRegister,
  ]);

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
          student.studentCode.toLowerCase().includes(normalizedQuery) ||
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
    const { data, error } = await supabase.rpc("create_teacher_enrollment", {
      p_student_code: student.studentCode,
      p_name: student.name,
      p_course: student.course,
      p_batch_time: student.batchTime,
    });
    if (error) throw error;
    const row = data?.[0];
    if (!row) throw new Error("Supabase did not return the new enrollment.");
    setStudents((previous) =>
      [
        ...previous.filter((item) => item.id !== row.enrollment_id),
        fromStudentRow({
          ...row,
          id: row.enrollment_id,
          student: {
            id: row.student_id,
            name: row.name,
            student_code: row.student_code,
          },
        }),
      ].sort((a, b) =>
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
            enrollment_id: student.id,
            attendance_date: selectedDate,
            status,
            is_late: status === "present" && isLate,
            arrival_time:
              status === "present" && isLate && time ? time : null,
          },
          { onConflict: "enrollment_id,attendance_date" },
        )
        .select("id, enrollment_id, status, is_late, arrival_time")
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
          enrollment_id: student.id,
          attendance_date: selectedDate,
          status,
          is_late: keepLate,
          arrival_time: keepLate && existing.time ? existing.time : null,
        };
      });
      const { data, error } = await supabase
        .from("attendance")
        .upsert(rows, { onConflict: "enrollment_id,attendance_date" })
        .select("id, enrollment_id, status, is_late, arrival_time");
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
        "School-wide student ID",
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
          student.studentCode,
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

  if (
    accountStatus === "checking" ||
    accessUserId !== session.user.id
  ) {
    return (
      <main className="login-page">
        <p className="loading-message">Checking your account access…</p>
      </main>
    );
  }

  if (accountStatus !== "approved" && accountStatus !== "admin") {
    const gate = {
      error: {
        title: "Access could not be checked",
        description: "We couldn’t verify your account status with Supabase.",
        actionLabel: "Try again",
        onAction: () => setAccessRefresh((current) => current + 1),
        error: accessError,
      },
      pending: {
        title: "Waiting for approval",
        description:
          "Your teacher signup is with the administrator. You can sign in to this account after it is approved.",
        actionLabel: "Check approval",
        onAction: () => setAccessRefresh((current) => current + 1),
      },
      rejected: {
        title: "Signup request declined",
        description:
          "This account does not have access to the teacher register. Contact the administrator if you think this is a mistake.",
      },
      inactive: {
        title: "Account access suspended",
        description:
          "An administrator has suspended this teacher account. Contact the administrator if you need access restored.",
      },
      missing: {
        title: "No signup request found",
        description:
          "This account has not been approved for the teacher register. Contact the administrator for help.",
        actionLabel: "Check again",
        onAction: () => setAccessRefresh((current) => current + 1),
      },
    }[accountStatus];

    return (
      <AccountAccessPage
        {...gate}
        notice={notice}
        onSignOut={signOut}
      />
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
            aria-label="Account menu"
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
              {accountStatus !== "admin" && activeTab !== "profile" && (
                <button
                  className="teacher-menu-item"
                  type="button"
                  onClick={() => {
                    setActiveTab("profile");
                    setMenuOpen(false);
                  }}
                >
                  <Icon name="user" size={17} />
                  Profile
                </button>
              )}
              {accountStatus === "admin" && activeTab !== "admin" && (
                <button
                  className="teacher-menu-item"
                  type="button"
                  onClick={() => {
                    setActiveTab("admin");
                    setMenuOpen(false);
                  }}
                >
                  <Icon name="user" size={17} />
                  Admin workspace
                </button>
              )}
              {accountStatus === "approved" && activeTab !== "attendance" && (
                <button
                  className="teacher-menu-item"
                  type="button"
                  onClick={() => {
                    setActiveTab("attendance");
                    setMenuOpen(false);
                  }}
                >
                  <Icon name="calendar" size={17} />
                  Attendance register
                </button>
              )}
              {accountStatus === "approved" && activeTab === "attendance" && (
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
              )}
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
        {activeTab === "profile" && (
          <ProfilePage session={session} />
        )}
        {accountStatus === "admin" && activeTab === "admin" && (
          <AdminWorkspace />
        )}
        <div hidden={activeTab === "profile" || accountStatus === "admin"}>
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
                        <span className="student-name-wrap">
                          <span className="student-name">{student.name}</span>
                          <span className="student-code">{student.studentCode}</span>
                        </span>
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
        </div>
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
