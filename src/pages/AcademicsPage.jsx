import { useEffect, useMemo, useState } from "react";
import { BookOpen, Building2, GraduationCap, Layers3, Plus, Users } from "lucide-react";
import { supabase } from "../lib/supabase.js";
import { useAuth } from "../lib/AuthContext.jsx";
import { useToast } from "../components/Toast.jsx";
import { EmptyState, ErrorState, FormField, LoadingState, Modal, PageHeader } from "../components/ui.jsx";

export default function AcademicsPage() {
  const { profile } = useAuth();
  const { notify } = useToast();
  const isManager = profile.role === "manager";
  const [departments, setDepartments] = useState([]);
  const [courses, setCourses] = useState([]);
  const [batches, setBatches] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [teacherAssignments, setTeacherAssignments] = useState([]);
  const [students, setStudents] = useState([]);
  const [enrollments, setEnrollments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [departmentForm, setDepartmentForm] = useState({ name: "", code: "" });
  const [courseForm, setCourseForm] = useState({ department_id: profile.department_id || "", name: "", code: "", default_duration_minutes: 90, is_full_day_capable: true });
  const [batchForm, setBatchForm] = useState({ department_id: profile.department_id || "", course_id: "", teacher_id: "", batch_name: "", schedule_info: "", academic_year: "" });
  const [selectedBatch, setSelectedBatch] = useState("");
  const [selectedStudents, setSelectedStudents] = useState([]);
  const [additionalTeacherIds, setAdditionalTeacherIds] = useState([]);
  const [editingAssignments, setEditingAssignments] = useState(null);
  const canManageAssignments = ["manager", "admin", "hod"].includes(profile.role);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const [departmentResult, courseResult, batchResult, teacherResult, studentResult, enrollmentResult, assignmentResult] = await Promise.all([
        supabase.from("departments").select("id, name, code, is_active, hod_id").order("name"),
        supabase.from("courses").select("id, department_id, name, code, default_duration_minutes, is_full_day_capable, is_active").order("name"),
        supabase.from("batches").select("id, department_id, course_id, teacher_id, batch_name, schedule_info, academic_year, is_active").order("batch_name"),
        supabase.from("profiles").select("id, full_name, email, role, department_id").in("role", ["teacher", "hod"]).eq("is_active", true).eq("approval_status", "approved").order("full_name"),
        supabase.from("students").select("id, roll_number, full_name, department_id, is_active").eq("is_active", true).order("full_name").limit(1000),
        supabase.from("batch_enrollments").select("id, batch_id, student_id, is_active"),
        supabase.from("batch_teacher_assignments").select("batch_id, teacher_id, is_primary"),
      ]);
      for (const result of [departmentResult, courseResult, batchResult, teacherResult, studentResult, enrollmentResult, assignmentResult]) {
        if (result.error) throw result.error;
      }
      setDepartments(departmentResult.data ?? []);
      setCourses(courseResult.data ?? []);
      setBatches(batchResult.data ?? []);
      setTeachers(teacherResult.data ?? []);
      setTeacherAssignments(assignmentResult.data ?? []);
      setStudents(studentResult.data ?? []);
      setEnrollments(enrollmentResult.data ?? []);
    } catch (loadError) {
      setError(loadError.message || "Academic setup could not be loaded.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, [profile.id]);
  const availableCourses = useMemo(() => courses.filter((course) => course.department_id === batchForm.department_id && course.is_active), [courses, batchForm.department_id]);
  const availableStudents = useMemo(() => students.filter((student) => {
    const batchDepartment = batches.find((batch) => batch.id === selectedBatch)?.department_id;
    return student.is_active && (student.department_id === batchDepartment || student.department_id == null);
  }), [students, batches, selectedBatch]);

  async function createDepartment(event) {
    event.preventDefault();
    setBusy("department");
    try {
      const { error: insertError } = await supabase.from("departments").insert({ name: departmentForm.name.trim(), code: departmentForm.code.trim().toUpperCase() });
      if (insertError) throw insertError;
      notify("Department created.");
      setDepartmentForm({ name: "", code: "" });
      await load();
    } catch (submitError) {
      notify(submitError.message || "Could not create department.", "error");
    } finally {
      setBusy("");
    }
  }

  async function createCourse(event) {
    event.preventDefault();
    setBusy("course");
    try {
      const { error: insertError } = await supabase.from("courses").insert({
        ...courseForm,
        name: courseForm.name.trim(),
        code: courseForm.code.trim().toUpperCase() || null,
        default_duration_minutes: Number(courseForm.default_duration_minutes),
      });
      if (insertError) throw insertError;
      notify("Course created.");
      setCourseForm((current) => ({ ...current, name: "", code: "" }));
      await load();
    } catch (submitError) {
      notify(submitError.message || "Could not create course.", "error");
    } finally {
      setBusy("");
    }
  }

  async function createBatch(event) {
    event.preventDefault();
    setBusy("batch");
    try {
      const course = courses.find((item) => item.id === batchForm.course_id);
      if (!course) throw new Error("Choose a course.");
      const { data: createdBatch, error: insertError } = await supabase.from("batches").insert({
        ...batchForm,
        department_id: course.department_id,
        batch_name: batchForm.batch_name.trim(),
      }).select("id").single();
      if (insertError) throw insertError;
      const { error: assignmentError } = await supabase.rpc("set_batch_teachers", {
        p_batch_id: createdBatch.id,
        p_teacher_ids: [...new Set([batchForm.teacher_id, ...additionalTeacherIds])],
        p_primary_teacher_id: batchForm.teacher_id,
      });
      if (assignmentError) {
        await load();
        throw new Error(`Batch created, but teacher assignments were not saved: ${assignmentError.message}`);
      }
      notify("Batch created and teacher assigned.");
      setBatchForm((current) => ({ ...current, batch_name: "", schedule_info: "" }));
      setAdditionalTeacherIds([]);
      await load();
    } catch (submitError) {
      notify(submitError.message || "Could not create batch.", "error");
    } finally {
      setBusy("");
    }
  }

  function chooseBatch(batchId) {
    setSelectedBatch(batchId);
    const enrolled = enrollments.filter((item) => item.batch_id === batchId && item.is_active).map((item) => item.student_id);
    setSelectedStudents(enrolled);
  }

  async function saveEnrollments(event) {
    event.preventDefault();
    if (!selectedBatch) return;
    setBusy("enrollments");
    try {
      const existing = enrollments.filter((item) => item.batch_id === selectedBatch);
      const rows = selectedStudents.map((studentId) => ({
        batch_id: selectedBatch,
        student_id: studentId,
        is_active: true,
        ...(existing.find((item) => item.student_id === studentId)?.id ? { id: existing.find((item) => item.student_id === studentId).id } : {}),
      }));
      const current = new Set(selectedStudents);
      const toDeactivate = existing.filter((item) => item.is_active && !current.has(item.student_id));
      if (rows.length) {
        const { error: upsertError } = await supabase.from("batch_enrollments").upsert(rows, { onConflict: "batch_id,student_id" });
        if (upsertError) throw upsertError;
      }
      for (const item of toDeactivate) {
        const { error: updateError } = await supabase.from("batch_enrollments").update({ is_active: false }).eq("id", item.id);
        if (updateError) throw updateError;
      }
      notify("Batch enrollment list saved.");
      await load();
    } catch (saveError) {
      notify(saveError.message || "Could not save batch enrollment.", "error");
    } finally {
      setBusy("");
    }
  }

  async function toggleActive(table, item, setter, items) {
    setBusy(item.id);
    try {
      const { error: updateError } = await supabase.from(table).update({ is_active: !item.is_active }).eq("id", item.id);
      if (updateError) throw updateError;
      setter(items.map((entry) => entry.id === item.id ? { ...entry, is_active: !item.is_active } : entry));
      notify(`${item.name || item.batch_name} ${item.is_active ? "deactivated" : "reactivated"}.`);
    } catch (updateError) {
      notify(updateError.message || "Could not update record.", "error");
    } finally {
      setBusy("");
    }
  }

  if (loading) return <LoadingState label="Loading departments, courses, and batches…" />;
  if (error) return <ErrorState error={error} onRetry={load} />;

  return (
    <>
      <PageHeader eyebrow="ACADEMIC STRUCTURE" title="Departments, courses & batches" description="Build the academic structure and assign each class to its teacher." />
      {["manager", "hod"].includes(profile.role) && (
        <section className="setup-grid">
          {isManager && <form className="panel stack-form setup-form" onSubmit={createDepartment}>
            <div className="panel-heading"><div><span className="section-icon icon-blue"><Building2 size={18} /></span><h2>New department</h2></div></div>
            <FormField label="Department name"><input required value={departmentForm.name} onChange={(event) => setDepartmentForm({ ...departmentForm, name: event.target.value })} placeholder="e.g. Information Technology" /></FormField>
            <FormField label="Department code"><input required maxLength={16} value={departmentForm.code} onChange={(event) => setDepartmentForm({ ...departmentForm, code: event.target.value.toUpperCase() })} placeholder="e.g. IT" /></FormField>
            <button className="button button-primary" disabled={busy === "department"}><Plus size={16} />{busy === "department" ? "Saving…" : "Create department"}</button>
          </form>}

          <form className="panel stack-form setup-form" onSubmit={createCourse}>
            <div className="panel-heading"><div><span className="section-icon icon-violet"><BookOpen size={18} /></span><h2>New course</h2></div></div>
            <FormField label="Department"><select required value={courseForm.department_id} disabled={profile.role === "hod"} onChange={(event) => setCourseForm({ ...courseForm, department_id: event.target.value })}><option value="">Select department</option>{departments.filter((department) => department.is_active && (profile.role !== "hod" || department.id === profile.department_id)).map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}</select></FormField>
            <div className="form-grid">
              <FormField label="Course / subject"><input required value={courseForm.name} onChange={(event) => setCourseForm({ ...courseForm, name: event.target.value })} /></FormField>
              <FormField label="Code"><input value={courseForm.code} onChange={(event) => setCourseForm({ ...courseForm, code: event.target.value.toUpperCase() })} /></FormField>
            </div>
            <FormField label="Default duration (minutes)"><input type="number" min={90} max={480} step={15} value={courseForm.default_duration_minutes} onChange={(event) => setCourseForm({ ...courseForm, default_duration_minutes: event.target.value })} /></FormField>
            <label className="check-field"><input type="checkbox" checked={courseForm.is_full_day_capable} onChange={(event) => setCourseForm({ ...courseForm, is_full_day_capable: event.target.checked })} /><span>Allow full-day sessions</span></label>
            <button className="button button-primary" disabled={busy === "course" || !courseForm.department_id}><Plus size={16} />{busy === "course" ? "Saving…" : "Create course"}</button>
          </form>
        </section>
      )}

      <section className="panel table-panel">
        <div className="panel-heading"><div><p className="eyebrow">ORGANIZATION</p><h2>Departments</h2></div><span className="muted">{departments.length} total</span></div>
        {departments.length === 0 ? <EmptyState icon={Building2} title="No departments" description="Create the first department to begin." /> : (
          <div className="department-chip-grid">{departments.map((department) => <article className="department-chip" key={department.id}><span className="department-code">{department.code || "—"}</span><div><strong>{department.name}</strong><small>{department.is_active ? "Active" : "Inactive"}</small></div>{isManager && <button className="text-button" disabled={busy === department.id} onClick={() => toggleActive("departments", department, setDepartments, departments)}>{department.is_active ? "Deactivate" : "Activate"}</button>}</article>)}</div>
        )}
      </section>

      <section className="setup-grid">
        <div className="panel table-panel">
          <div className="panel-heading"><div><span className="section-icon icon-violet"><BookOpen size={18} /></span><h2>Courses & subjects</h2></div><span className="muted">{courses.length}</span></div>
          {courses.length === 0 ? <EmptyState icon={BookOpen} title="No courses yet" description="Add a course for a department." /> : <div className="compact-list">{courses.map((course) => <div className="compact-row" key={course.id}><div><strong>{course.name}</strong><small>{departments.find((department) => department.id === course.department_id)?.name} · {course.code || "No code"} · {course.default_duration_minutes} min</small></div><span className={`tag ${course.is_active ? "tag-green" : "tag-gray"}`}>{course.is_active ? "Active" : "Inactive"}</span>{["manager", "hod"].includes(profile.role) && <button className="text-button" onClick={() => toggleActive("courses", course, setCourses, courses)}>{course.is_active ? "Deactivate" : "Activate"}</button>}</div>)}</div>}
        </div>

        {isManager && (
          <form className="panel stack-form setup-form" onSubmit={createBatch}>
            <div className="panel-heading"><div><span className="section-icon icon-green"><Layers3 size={18} /></span><h2>Create a batch</h2></div></div>
            <FormField label="Department"><select required value={batchForm.department_id} onChange={(event) => { setBatchForm({ ...batchForm, department_id: event.target.value, course_id: "", teacher_id: "" }); setAdditionalTeacherIds([]); }}><option value="">Select department</option>{departments.filter((department) => department.is_active).map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}</select></FormField>
            <FormField label="Course"><select required value={batchForm.course_id} onChange={(event) => setBatchForm({ ...batchForm, course_id: event.target.value })}><option value="">Select course</option>{availableCourses.map((course) => <option key={course.id} value={course.id}>{course.name}</option>)}</select></FormField>
            <FormField label="Batch name"><input required value={batchForm.batch_name} onChange={(event) => setBatchForm({ ...batchForm, batch_name: event.target.value })} placeholder="e.g. Morning Cohort A" /></FormField>
            <div className="form-grid">
              <FormField label="Teacher"><select required value={batchForm.teacher_id} onChange={(event) => setBatchForm({ ...batchForm, teacher_id: event.target.value })}><option value="">Assign teacher</option>{teachers.filter((teacher) => teacher.department_id === batchForm.department_id).map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.full_name}</option>)}</select></FormField>
              <FormField label="Academic year"><input value={batchForm.academic_year} onChange={(event) => setBatchForm({ ...batchForm, academic_year: event.target.value })} placeholder="2026–27" /></FormField>
            </div>
            <div className="student-checklist">
              <p className="field-title">Additional teachers (optional)</p>
              {teachers.filter((teacher) => teacher.department_id === batchForm.department_id && teacher.id !== batchForm.teacher_id).map((teacher) => (
                <label className="check-row" key={teacher.id}>
                  <input
                    type="checkbox"
                    checked={additionalTeacherIds.includes(teacher.id)}
                    onChange={(event) => setAdditionalTeacherIds((current) => event.target.checked
                      ? [...current, teacher.id]
                      : current.filter((id) => id !== teacher.id))}
                  />
                  <span><strong>{teacher.full_name}</strong><small>Co-teacher</small></span>
                </label>
              ))}
              {batchForm.department_id && !teachers.some((teacher) => teacher.department_id === batchForm.department_id && teacher.id !== batchForm.teacher_id) && <p className="muted">No additional teachers in this department.</p>}
            </div>
            <FormField label="Schedule info"><input value={batchForm.schedule_info} onChange={(event) => setBatchForm({ ...batchForm, schedule_info: event.target.value })} placeholder="Mon, Wed · 9:00 AM" /></FormField>
            <button className="button button-primary" disabled={busy === "batch"}><Plus size={16} />{busy === "batch" ? "Saving…" : "Create batch"}</button>
          </form>
        )}
      </section>

      <section className="panel table-panel">
        <div className="panel-heading"><div><span className="section-icon icon-amber"><GraduationCap size={18} /></span><h2>Batch enrollments</h2></div></div>
        <form className="enrollment-form" onSubmit={saveEnrollments}>
          <FormField label="Choose a batch"><select required value={selectedBatch} onChange={(event) => chooseBatch(event.target.value)}><option value="">Select batch</option>{batches.filter((batch) => batch.is_active).map((batch) => <option value={batch.id} key={batch.id}>{batch.batch_name} · {departments.find((department) => department.id === batch.department_id)?.name}</option>)}</select></FormField>
          {selectedBatch && <div className="student-checklist">
            {availableStudents.length === 0 ? <p className="muted">No active students are available in this department.</p> : availableStudents.map((student) => (
              <label className="check-row" key={student.id}><input type="checkbox" checked={selectedStudents.includes(student.id)} onChange={(event) => setSelectedStudents((current) => event.target.checked ? [...current, student.id] : current.filter((id) => id !== student.id))} /><span><strong>{student.full_name}</strong><small>{student.roll_number || "No roll number"}</small></span></label>
            ))}
          </div>}
          <button className="button button-primary" disabled={!selectedBatch || busy === "enrollments"}><Users size={16} />{busy === "enrollments" ? "Saving…" : `Save enrollment${selectedStudents.length ? ` · ${selectedStudents.length}` : ""}`}</button>
        </form>
      </section>

      <section className="panel table-panel">
        <div className="panel-heading"><div><span className="section-icon icon-blue"><Layers3 size={18} /></span><h2>Active batches</h2></div><span className="muted">{batches.length}</span></div>
        {batches.length === 0 ? <EmptyState icon={Layers3} title="No batches created" description="Create a batch and assign its teacher." /> : (
          <div className="batch-table-list">{batches.map((batch) => <div className="compact-row" key={batch.id}><div><strong>{batch.batch_name}</strong><small>{courses.find((course) => course.id === batch.course_id)?.name} · {departments.find((department) => department.id === batch.department_id)?.name} · {teachers.find((teacher) => teacher.id === batch.teacher_id)?.full_name || "Teacher unassigned"}</small></div><span className={`tag ${batch.is_active ? "tag-green" : "tag-gray"}`}>{batch.is_active ? "Active" : "Inactive"}</span>{isManager && <button className="text-button" onClick={() => toggleActive("batches", batch, setBatches, batches)}>{batch.is_active ? "Deactivate" : "Activate"}</button>}</div>)}</div>
        )}
      </section>

      {canManageAssignments && <section className="panel table-panel">
        <div className="panel-heading"><div><span className="section-icon icon-blue"><Users size={18} /></span><h2>Batch teacher assignments</h2></div></div>
        <div className="compact-list">{batches.map((batch) => {
          const assignedIds = teacherAssignments
            .filter((assignment) => assignment.batch_id === batch.id)
            .map((assignment) => assignment.teacher_id);
          const assignedNames = assignedIds
            .map((id) => teachers.find((teacher) => teacher.id === id)?.full_name)
            .filter(Boolean);
          if (!assignedNames.length && batch.teacher_id) {
            const primaryName = teachers.find((teacher) => teacher.id === batch.teacher_id)?.full_name;
            if (primaryName) assignedNames.push(primaryName);
          }
          return <div className="compact-row" key={batch.id}>
            <div><strong>{batch.batch_name}</strong><small>{assignedNames.join(", ") || "No teachers assigned"}</small></div>
            <button type="button" className="text-button" onClick={() => setEditingAssignments(batch)}>Manage teachers</button>
          </div>;
        })}</div>
      </section>}
      {editingAssignments && <BatchTeacherModal
        batch={editingAssignments}
        teachers={teachers.filter((teacher) => teacher.department_id === editingAssignments.department_id)}
        assignments={teacherAssignments.filter((assignment) => assignment.batch_id === editingAssignments.id)}
        onClose={() => setEditingAssignments(null)}
        onSaved={() => { setEditingAssignments(null); load(); }}
      />}
    </>
  );
}

function BatchTeacherModal({ batch, teachers, assignments, onClose, onSaved }) {
  const { notify } = useToast();
  const existingIds = assignments.length
    ? assignments.map((assignment) => assignment.teacher_id)
    : batch.teacher_id ? [batch.teacher_id] : [];
  const [selectedIds, setSelectedIds] = useState(existingIds);
  const [primaryId, setPrimaryId] = useState(
    assignments.find((assignment) => assignment.is_primary)?.teacher_id
      || batch.teacher_id
      || existingIds[0]
      || "",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function toggleTeacher(teacherId, checked) {
    if (checked) {
      setSelectedIds((current) => current.includes(teacherId) ? current : [...current, teacherId]);
      if (!primaryId) setPrimaryId(teacherId);
      return;
    }
    const remaining = selectedIds.filter((id) => id !== teacherId);
    setSelectedIds(remaining);
    if (primaryId === teacherId) setPrimaryId(remaining[0] || "");
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { error: saveError } = await supabase.rpc("set_batch_teachers", {
        p_batch_id: batch.id,
        p_teacher_ids: selectedIds,
        p_primary_teacher_id: primaryId,
      });
      if (saveError) throw saveError;
      notify("Batch teacher assignments saved.");
      onSaved();
    } catch (saveError) {
      setError(saveError.message || "Could not update batch teachers.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={`Teachers · ${batch.batch_name}`} onClose={onClose}>
      <form className="stack-form modal-form" onSubmit={submit}>
        <p className="modal-intro">Select every teacher assigned to this batch, then choose its primary teacher.</p>
        <div className="student-checklist">
          {teachers.map((teacher) => <label className="check-row" key={teacher.id}>
            <input
              type="checkbox"
              checked={selectedIds.includes(teacher.id)}
              onChange={(event) => toggleTeacher(teacher.id, event.target.checked)}
            />
            <span><strong>{teacher.full_name}</strong><small>{teacher.email}</small></span>
          </label>)}
        </div>
        <FormField label="Primary teacher">
          <select required value={primaryId} onChange={(event) => setPrimaryId(event.target.value)}>
            <option value="">Select primary teacher</option>
            {teachers.filter((teacher) => selectedIds.includes(teacher.id)).map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.full_name}</option>)}
          </select>
        </FormField>
        {error && <p className="inline-error" role="alert">{error}</p>}
        <div className="modal-actions"><button type="button" className="button button-secondary" onClick={onClose}>Cancel</button><button className="button button-primary" disabled={busy || !selectedIds.length}>{busy ? "Saving…" : "Save assignments"}</button></div>
      </form>
    </Modal>
  );
}
