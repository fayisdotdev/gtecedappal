import { useEffect, useMemo, useRef, useState } from "react";
import Papa from "papaparse";
import { Download, FileUp, Plus, Search, UserPlus, Users, X } from "lucide-react";
import { authClient, supabase } from "../lib/supabase.js";
import { useAuth } from "../lib/AuthContext.jsx";
import { canInviteRole, canManageStaff, ROLE_LABELS } from "../lib/domain.js";
import { useToast } from "../components/Toast.jsx";
import { EmptyState, ErrorState, FormField, LoadingState, Modal, PageHeader } from "../components/ui.jsx";

const TABS = [
  { id: "management", label: "Management & Admin", roles: ["ceo", "manager"] },
  { id: "hod", label: "HODs", roles: ["ceo", "manager", "admin"] },
  { id: "teachers", label: "Teachers", roles: ["manager", "admin", "hod"] },
  { id: "students", label: "Students", roles: ["manager", "admin", "hod", "teacher"] },
];

export default function PeoplePage() {
  const { profile } = useAuth();
  const { notify } = useToast();
  const availableTabs = TABS.filter((tab) => tab.roles.includes(profile.role));
  const [tab, setTab] = useState(availableTabs[0]?.id ?? "teachers");
  const [profiles, setProfiles] = useState([]);
  const [students, setStudents] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [batches, setBatches] = useState([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showStaff, setShowStaff] = useState(false);
  const [showStudent, setShowStudent] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [editingStaff, setEditingStaff] = useState(null);
  const [editingStudent, setEditingStudent] = useState(null);
  const canAddStaff = ["ceo", "manager", "admin", "hod"].includes(profile.role);
  const canAddStudents = ["manager", "admin", "hod", "teacher"].includes(profile.role);
  const canImportStudents = ["manager", "admin", "hod"].includes(profile.role);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const [profileResult, studentResult, departmentResult, batchResult] = await Promise.all([
        supabase.from("profiles").select("id, full_name, email, phone, employee_id, role, department_id, is_active, approval_status").order("full_name"),
        supabase.from("students").select("id, roll_number, full_name, email, parent_phone, department_id, is_active").order("full_name").limit(500),
        supabase.from("departments").select("id, name, code, is_active").eq("is_active", true).order("name"),
        supabase.from("batches").select("id, batch_name, course_id, department_id, teacher_id").eq("is_active", true).order("batch_name"),
      ]);
      for (const result of [profileResult, studentResult, departmentResult, batchResult]) {
        if (result.error) throw result.error;
      }
      setProfiles(profileResult.data ?? []);
      setStudents(studentResult.data ?? []);
      setDepartments(departmentResult.data ?? []);
      setBatches(batchResult.data ?? []);
    } catch (loadError) {
      setError(loadError.message || "People directory could not be loaded.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, [profile.id]);

  const filteredProfiles = useMemo(() => {
    const search = query.trim().toLowerCase();
    return profiles.filter((item) => {
      const matchesTab = tab === "management"
        ? ["ceo", "manager", "admin"].includes(item.role)
        : tab === "hod"
          ? item.role === "hod"
          : tab === "teachers"
            ? item.role === "teacher"
            : false;
      const matchesSearch = !search || [item.full_name, item.email, item.employee_id].some((value) => value?.toLowerCase().includes(search));
      return matchesTab && matchesSearch;
    });
  }, [profiles, query, tab]);

  const filteredStudents = useMemo(() => {
    const search = query.trim().toLowerCase();
    return students.filter((student) => !search || [student.full_name, student.roll_number, student.email].some((value) => value?.toLowerCase().includes(search)));
  }, [students, query]);

  async function toggleActive(record, table, items, setItems) {
    try {
      const { error: updateError } = table === "profiles"
        ? await supabase.rpc("set_profile_active", { p_profile_id: record.id, p_is_active: !record.is_active })
        : await supabase.from(table).update({ is_active: !record.is_active }).eq("id", record.id);
      if (updateError) throw updateError;
      setItems(items.map((item) => item.id === record.id ? { ...item, is_active: !record.is_active } : item));
      notify(`${record.full_name} ${record.is_active ? "deactivated" : "reactivated"}.`);
    } catch (updateError) {
      notify(updateError.message || "Could not update access.", "error");
    }
  }

  if (loading) return <LoadingState label="Loading people and access…" />;
  if (error) return <ErrorState error={error} onRetry={load} />;

  return (
    <>
      <PageHeader
        eyebrow="DIRECTORY & PERMISSIONS"
        title="People & access"
        description="Manage staff access and keep student records in sync with departments."
        actions={
          <div className="button-row">
            {canImportStudents && tab === "students" && <>
              <button className="button button-secondary" onClick={() => setShowImport(true)}><FileUp size={17} />Import CSV</button>
            </>}
            {canAddStudents && tab === "students" && <>
              <button className="button button-primary" onClick={() => setShowStudent(true)}><Plus size={17} />Add student</button>
            </>}
            {canAddStaff && tab !== "students" && <button className="button button-primary" onClick={() => setShowStaff(true)}><UserPlus size={17} />Add staff</button>}
          </div>
        }
      />
      <div className="panel directory-panel">
        <div className="directory-toolbar">
          <div className="tab-list" role="tablist" aria-label="People categories">
            {availableTabs.map((item) => (
              <button key={item.id} role="tab" aria-selected={tab === item.id} className={tab === item.id ? "tab-button tab-active" : "tab-button"} onClick={() => { setTab(item.id); setQuery(""); }}>
                {item.label}
              </button>
            ))}
          </div>
          <label className="search-field">
            <Search size={17} />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={tab === "students" ? "Search students" : "Search staff"} />
          </label>
        </div>
        {tab === "students" ? (
          filteredStudents.length === 0 ? <EmptyState icon={Users} title="No students found" description="Add a student or import a roster to populate this list." /> : (
            <div className="table-scroll"><table><thead><tr><th>Student</th><th>Roll number</th><th>Department</th><th>Contact</th><th>Status</th><th /></tr></thead>
              <tbody>{filteredStudents.map((student) => <tr key={student.id}>
                <td><div className="table-person"><span className="avatar avatar-small">{student.full_name?.slice(0, 1)}</span><strong>{student.full_name}</strong></div></td>
                <td>{student.roll_number || <span className="muted">Not assigned</span>}</td>
                <td>{departments.find((department) => department.id === student.department_id)?.name ?? "—"}</td>
                <td>{student.email || student.parent_phone || "—"}</td>
                <td><span className={`tag ${student.is_active ? "tag-green" : "tag-gray"}`}>{student.is_active ? "Active" : "Inactive"}</span></td>
                <td><div className="button-row">
                  <button className="text-button" onClick={() => setEditingStudent(student)}>Edit</button>
                  <button className="text-button" onClick={() => toggleActive(student, "students", students, setStudents)}>{student.is_active ? "Deactivate" : "Reactivate"}</button>
                </div></td>
              </tr>)}</tbody>
            </table></div>
          )
        ) : filteredProfiles.length === 0 ? (
          <EmptyState icon={Users} title="No staff found" description="People in this category will appear here after an account is created." />
        ) : (
          <div className="table-scroll"><table><thead><tr><th>Name</th><th>Role</th><th>Department</th><th>Employee ID</th><th>Status</th><th /></tr></thead>
            <tbody>{filteredProfiles.map((person) => <tr key={person.id}>
              <td><div className="table-person"><span className="avatar avatar-small">{person.full_name?.slice(0, 1)}</span><div><strong>{person.full_name}</strong><small>{person.email}</small></div></div></td>
              <td>{ROLE_LABELS[person.role]}</td>
              <td>{departments.find((department) => department.id === person.department_id)?.name ?? "—"}</td>
              <td>{person.employee_id || "—"}</td>
              <td><span className={`tag ${person.is_active ? "tag-green" : "tag-gray"}`}>{person.is_active ? "Active" : person.approval_status}</span></td>
              <td>{person.id !== profile.id && canManageStaff(profile.role, person.role, profile.department_id, person.department_id) && <div className="button-row">
                <button className="text-button" onClick={() => setEditingStaff(person)}>Edit</button>
                <button className="text-button" onClick={() => toggleActive(person, "profiles", profiles, setProfiles)}>{person.is_active ? "Suspend" : "Reactivate"}</button>
              </div>}</td>
            </tr>)}</tbody>
          </table></div>
        )}
      </div>
      {showStaff && <AddStaffModal departments={departments} onClose={() => setShowStaff(false)} onCreated={() => { setShowStaff(false); load(); }} />}
      {(showStudent || editingStudent) && <StudentModal
        profile={profile}
        departments={departments}
        batches={batches}
        student={editingStudent}
        onClose={() => { setShowStudent(false); setEditingStudent(null); }}
        onSaved={() => { setShowStudent(false); setEditingStudent(null); load(); }}
      />}
      {editingStaff && <StaffEditModal
        person={editingStaff}
        onClose={() => setEditingStaff(null)}
        onSaved={() => { setEditingStaff(null); load(); }}
      />}
      {showImport && <CsvImportModal departments={departments} onClose={() => setShowImport(false)} onImported={() => { setShowImport(false); load(); }} />}
    </>
  );
}

function AddStaffModal({ departments, onClose, onCreated }) {
  const { profile } = useAuth();
  const { notify } = useToast();
  const roles = ["manager", "admin", "hod", "teacher"].filter((role) => canInviteRole(profile.role, role));
  const initialRole = roles[0] ?? "teacher";
  const [form, setForm] = useState({ fullName: "", email: "", phone: "", employeeId: "", role: initialRole, departmentId: profile.role === "hod" ? profile.department_id : "", password: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const needsDepartment = ["hod", "teacher"].includes(form.role);

  function change(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    let invitationId = null;
    try {
      const { data, error: inviteError } = await supabase.rpc("create_staff_invitation", {
        p_email: form.email.trim().toLowerCase(),
        p_full_name: form.fullName.trim(),
        p_phone: form.phone.trim(),
        p_employee_id: form.employeeId.trim(),
        p_role: form.role,
        p_department_id: needsDepartment ? form.departmentId : null,
      });
      if (inviteError) throw inviteError;
      invitationId = data;
      const { data: signupData, error: signUpError } = await authClient.auth.signUp({
        email: form.email.trim().toLowerCase(),
        password: form.password,
        options: {
          data: {
            invitation_id: invitationId,
            full_name: form.fullName.trim(),
            role: form.role,
            department_id: needsDepartment ? form.departmentId : "",
            employee_id: form.employeeId.trim(),
          },
        },
      });
      if (signUpError) throw signUpError;
      if (!signupData.user) throw new Error("Supabase did not create an account for this email.");
      notify(`Account created for ${form.fullName}.`);
      onCreated();
    } catch (submitError) {
      const detail = submitError.message || "Could not create the account.";
      if (invitationId) {
        const { error: cancelError } = await supabase.rpc("cancel_staff_invitation", { p_invitation_id: invitationId });
        setError(cancelError ? `${detail} The invitation could not be cancelled: ${cancelError.message}` : detail);
      } else {
        setError(detail);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Create staff account" onClose={onClose}>
      <form className="stack-form modal-form" onSubmit={submit}>
        <p className="modal-intro">The new account will be created without changing your active session.</p>
        <FormField label="Full name"><input required maxLength={120} value={form.fullName} onChange={(event) => change("fullName", event.target.value)} /></FormField>
        <FormField label="Work email"><input required type="email" value={form.email} onChange={(event) => change("email", event.target.value)} /></FormField>
        <div className="form-grid">
          <FormField label="Role"><select value={form.role} onChange={(event) => change("role", event.target.value)}>{roles.map((role) => <option key={role} value={role}>{ROLE_LABELS[role]}</option>)}</select></FormField>
          <FormField label="Employee ID"><input maxLength={64} value={form.employeeId} onChange={(event) => change("employeeId", event.target.value)} /></FormField>
        </div>
        {needsDepartment && <FormField label="Department"><select required value={form.departmentId} disabled={profile.role === "hod"} onChange={(event) => change("departmentId", event.target.value)}><option value="">Select department</option>{departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}</select></FormField>}
        <div className="form-grid">
          <FormField label="Phone"><input type="tel" value={form.phone} onChange={(event) => change("phone", event.target.value)} /></FormField>
          <FormField label="Temporary password" hint="At least 8 characters"><input required minLength={8} type="password" autoComplete="new-password" value={form.password} onChange={(event) => change("password", event.target.value)} /></FormField>
        </div>
        {error && <p className="inline-error" role="alert">{error}</p>}
        <div className="modal-actions"><button type="button" className="button button-secondary" onClick={onClose}>Cancel</button><button className="button button-primary" disabled={busy}>{busy ? "Creating account…" : "Create account"}</button></div>
      </form>
    </Modal>
  );
}

function StaffEditModal({ person, onClose, onSaved }) {
  const { notify } = useToast();
  const [form, setForm] = useState({
    fullName: person.full_name || "",
    phone: person.phone || "",
    employeeId: person.employee_id || "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { error: updateError } = await supabase.rpc("update_staff_profile", {
        p_profile_id: person.id,
        p_full_name: form.fullName.trim(),
        p_phone: form.phone.trim(),
        p_employee_id: form.employeeId.trim(),
      });
      if (updateError) throw updateError;
      notify(`${person.full_name}'s profile was updated.`);
      onSaved();
    } catch (updateError) {
      setError(updateError.message || "Could not update staff profile.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={`Edit ${ROLE_LABELS[person.role]}`} onClose={onClose}>
      <form className="stack-form modal-form" onSubmit={submit}>
        <FormField label="Full name"><input required maxLength={120} value={form.fullName} onChange={(event) => setForm({ ...form, fullName: event.target.value })} /></FormField>
        <FormField label="Phone"><input type="tel" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></FormField>
        <FormField label="Employee ID"><input maxLength={64} value={form.employeeId} onChange={(event) => setForm({ ...form, employeeId: event.target.value })} /></FormField>
        {error && <p className="inline-error" role="alert">{error}</p>}
        <div className="modal-actions"><button type="button" className="button button-secondary" onClick={onClose}>Cancel</button><button className="button button-primary" disabled={busy}>{busy ? "Saving…" : "Save changes"}</button></div>
      </form>
    </Modal>
  );
}

function StudentModal({ profile, departments, batches, student, onClose, onSaved }) {
  const { notify } = useToast();
  const isTeacher = profile.role === "teacher";
  const [form, setForm] = useState(() => ({
    full_name: student?.full_name || "",
    roll_number: student?.roll_number || "",
    department_id: student?.department_id || profile.department_id || "",
    parent_phone: student?.parent_phone || "",
    email: student?.email || "",
  }));
  const [batchId, setBatchId] = useState(batches[0]?.id || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const studentValues = {
        full_name: form.full_name.trim(),
        roll_number: form.roll_number.trim(),
        email: form.email.trim(),
        parent_phone: form.parent_phone.trim(),
      };
      if (student) {
        const { error: updateError } = await supabase.from("students")
          .update(studentValues)
          .eq("id", student.id);
        if (updateError) throw updateError;
      } else if (isTeacher) {
        if (!batchId) throw new Error("Choose one of your assigned batches.");
        const { error: createError } = await supabase.rpc("create_student_for_batch", {
          p_batch_id: batchId,
          p_roll_number: studentValues.roll_number,
          p_full_name: studentValues.full_name,
          p_email: studentValues.email,
          p_parent_phone: studentValues.parent_phone,
        });
        if (createError) throw createError;
      } else {
        const { error: insertError } = await supabase.from("students").insert({
          ...studentValues,
          department_id: form.department_id,
        });
        if (insertError) throw insertError;
      }
      notify(student ? "Student updated." : "Student added.");
      onSaved();
    } catch (saveError) {
      setError(saveError.message || "Could not save student.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={student ? "Edit student" : "Add student"} onClose={onClose}>
      <form className="stack-form modal-form" onSubmit={submit}>
        <FormField label="Full name"><input required value={form.full_name} onChange={(event) => setForm({ ...form, full_name: event.target.value })} /></FormField>
        <div className="form-grid">
          <FormField label="Roll number"><input required value={form.roll_number} onChange={(event) => setForm({ ...form, roll_number: event.target.value })} /></FormField>
          {isTeacher && !student ? (
            <FormField label="Assigned batch"><select required value={batchId} onChange={(event) => setBatchId(event.target.value)}><option value="">Select batch</option>{batches.map((batch) => <option key={batch.id} value={batch.id}>{batch.batch_name}</option>)}</select></FormField>
          ) : student ? (
            <FormField label="Department"><input value={departments.find((department) => department.id === form.department_id)?.name || "Assigned department"} disabled /></FormField>
          ) : (
            <FormField label="Department"><select required value={form.department_id} onChange={(event) => setForm({ ...form, department_id: event.target.value })}><option value="">Select department</option>{departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}</select></FormField>
          )}
        </div>
        <div className="form-grid">
          <FormField label="Parent phone"><input type="tel" value={form.parent_phone} onChange={(event) => setForm({ ...form, parent_phone: event.target.value })} /></FormField>
          <FormField label="Student email"><input type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></FormField>
        </div>
        {error && <p className="inline-error" role="alert">{error}</p>}
        <div className="modal-actions"><button type="button" className="button button-secondary" onClick={onClose}>Cancel</button><button className="button button-primary" disabled={busy || (isTeacher && !student && batches.length === 0)}>{busy ? "Saving…" : student ? "Save changes" : "Add student"}</button></div>
      </form>
    </Modal>
  );
}

function CsvImportModal({ departments, onClose, onImported }) {
  const { notify } = useToast();
  const fileRef = useRef(null);
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const validRows = rows.filter((row) => row.errors.length === 0);

  async function parseFile(file) {
    setError("");
    try {
      const parsed = await new Promise((resolve, reject) => {
        Papa.parse(file, {
          header: true,
          skipEmptyLines: "greedy",
          transformHeader: (header) => header.trim().toLowerCase().replaceAll(" ", "_"),
          complete: resolve,
          error: reject,
        });
      });
      if (parsed.errors?.length) {
        setRows([]);
        setError(`${parsed.errors.length} CSV parsing issue(s) found. Correct the file and upload it again.`);
        return;
      }
      const departmentsResult = await supabase
        .from("departments")
        .select("id, code, name")
        .eq("is_active", true);
      if (departmentsResult.error) throw departmentsResult.error;
      const departmentByCode = new Map((departmentsResult.data ?? []).map((department) => [department.code?.trim().toLowerCase(), department]));
      const existing = new Set();
      for (let offset = 0; ; offset += 1000) {
        const { data: studentsPage, error: studentsError } = await supabase
          .from("students")
          .select("roll_number")
          .not("roll_number", "is", null)
          .range(offset, offset + 999);
        if (studentsError) throw studentsError;
        (studentsPage ?? []).forEach((student) => existing.add(student.roll_number?.trim().toLowerCase()));
        if (!studentsPage || studentsPage.length < 1000) break;
      }
      const seen = new Set();
      const mapped = (parsed.data ?? []).map((raw, index) => {
        const rollNumber = String(raw.roll_number ?? raw.student_id ?? "").trim();
        const fullName = String(raw.full_name ?? raw.name ?? "").trim();
        const departmentCode = String(raw.department_code ?? "").trim().toLowerCase();
        const department = departmentByCode.get(departmentCode);
        const key = rollNumber.toLowerCase();
        const errors = [];
        if (!rollNumber) errors.push("Missing roll_number");
        if (!fullName) errors.push("Missing full_name");
        if (!department) errors.push("Unknown department_code");
        if (existing.has(key) || seen.has(key)) errors.push("Duplicate roll_number");
        if (key) seen.add(key);
        return {
          line: index + 2,
          roll_number: rollNumber,
          full_name: fullName,
          department_id: department?.id,
          department_name: department?.name,
          parent_phone: String(raw.parent_phone ?? "").trim(),
          email: String(raw.email ?? "").trim(),
          errors,
        };
      });
      setRows(mapped);
      if (!mapped.length) setError("The CSV file contains no data rows.");
    } catch (parseError) {
      setError(parseError.message || "Could not read the CSV file.");
    }
  }

  async function importRows() {
    setBusy(true);
    setError("");
    let inserted = 0;
    try {
      for (let index = 0; index < validRows.length; index += 200) {
        const chunk = validRows.slice(index, index + 200).map(({ roll_number, full_name, department_id, parent_phone, email }) => ({
          roll_number, full_name, department_id, parent_phone, email,
        }));
        const { error: insertError } = await supabase.from("students").insert(chunk);
        if (insertError) throw insertError;
        inserted += chunk.length;
      }
      notify(`${inserted} student${inserted === 1 ? "" : "s"} imported.`);
      onImported();
    } catch (insertError) {
      const message = insertError.message || "Import failed.";
      setError(inserted ? `${inserted} students were imported before the next batch failed: ${message}` : message);
    } finally {
      setBusy(false);
    }
  }

  function downloadTemplate() {
    const csv = "roll_number,full_name,department_code,parent_phone,email\r\n";
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    link.download = "student-import-template.csv";
    link.click();
    URL.revokeObjectURL(link.href);
  }

  return (
    <Modal title="Import students from CSV" onClose={onClose} wide>
      <div className="modal-form">
        <p className="modal-intro">Required columns: <code>roll_number</code>, <code>full_name</code>, and <code>department_code</code>. Duplicate IDs and unknown departments are flagged before import.</p>
        <div className="button-row import-actions">
          <button type="button" className="button button-secondary" onClick={downloadTemplate}><Download size={16} />Download template</button>
          <button type="button" className="button button-primary" onClick={() => fileRef.current?.click()}><FileUp size={16} />Choose CSV</button>
          <input ref={fileRef} hidden type="file" accept=".csv,text/csv" onChange={(event) => event.target.files?.[0] && parseFile(event.target.files[0])} />
        </div>
        {rows.length > 0 && <>
          <p className="import-summary">{validRows.length} ready · {rows.length - validRows.length} need correction</p>
          <div className="table-scroll import-preview"><table><thead><tr><th>Line</th><th>Roll number</th><th>Name</th><th>Department</th><th>Validation</th></tr></thead><tbody>
            {rows.slice(0, 100).map((row) => <tr key={row.line}><td>{row.line}</td><td>{row.roll_number || "—"}</td><td>{row.full_name || "—"}</td><td>{row.department_name || "—"}</td><td>{row.errors.length ? <span className="tag tag-red">{row.errors.join(", ")}</span> : <span className="tag tag-green">Ready</span>}</td></tr>)}
          </tbody></table></div>
          {rows.length > 100 && <p className="muted">Showing the first 100 of {rows.length} rows.</p>}
        </>}
        {error && <p className="inline-error" role="alert">{error}</p>}
        <div className="modal-actions"><button type="button" className="button button-secondary" onClick={onClose}>Close</button><button type="button" className="button button-primary" disabled={busy || !validRows.length} onClick={importRows}>{busy ? "Importing…" : `Import ${validRows.length} students`}</button></div>
      </div>
    </Modal>
  );
}
