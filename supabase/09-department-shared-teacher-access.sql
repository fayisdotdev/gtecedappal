-- Let active, approved teachers collaborate within their own department.
-- Run after 05-departments-and-student-enrollments.sql.

begin;

drop policy if exists "Teachers read their enrolled students"
  on public.students;
drop policy if exists "Approved teachers read department students"
  on public.students;
create policy "Approved teachers read department students"
  on public.students
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.student_enrollments as enrollments
      join public.teacher_signup_requests as teachers
        on teachers.user_id = (select auth.uid())
      where enrollments.student_id = students.id
        and enrollments.is_active
        and teachers.status = 'approved'
        and teachers.is_active
        and teachers.department_id = enrollments.department_id
    )
  );

drop policy if exists "Teachers read their active enrollments"
  on public.student_enrollments;
drop policy if exists "Approved teachers read department enrollments"
  on public.student_enrollments;
create policy "Approved teachers read department enrollments"
  on public.student_enrollments
  for select
  to authenticated
  using (
    is_active
    and exists (
      select 1
      from public.teacher_signup_requests as teachers
      where teachers.user_id = (select auth.uid())
        and teachers.status = 'approved'
        and teachers.is_active
        and teachers.department_id = student_enrollments.department_id
    )
  );

drop policy if exists "Approved teachers manage their enrollment attendance"
  on public.attendance;
drop policy if exists "Approved department teachers read attendance"
  on public.attendance;
create policy "Approved department teachers read attendance"
  on public.attendance
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.student_enrollments as enrollments
      join public.teacher_signup_requests as teachers
        on teachers.user_id = (select auth.uid())
      where enrollments.id = attendance.enrollment_id
        and enrollments.is_active
        and teachers.status = 'approved'
        and teachers.is_active
        and teachers.department_id = enrollments.department_id
    )
  );

drop policy if exists "Approved department teachers insert attendance"
  on public.attendance;
create policy "Approved department teachers insert attendance"
  on public.attendance
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.student_enrollments as enrollments
      join public.teacher_signup_requests as teachers
        on teachers.user_id = (select auth.uid())
      where enrollments.id = attendance.enrollment_id
        and enrollments.is_active
        and teachers.status = 'approved'
        and teachers.is_active
        and teachers.department_id = enrollments.department_id
    )
  );

drop policy if exists "Approved department teachers update attendance"
  on public.attendance;
create policy "Approved department teachers update attendance"
  on public.attendance
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.student_enrollments as enrollments
      join public.teacher_signup_requests as teachers
        on teachers.user_id = (select auth.uid())
      where enrollments.id = attendance.enrollment_id
        and enrollments.is_active
        and teachers.status = 'approved'
        and teachers.is_active
        and teachers.department_id = enrollments.department_id
    )
  )
  with check (
    exists (
      select 1
      from public.student_enrollments as enrollments
      join public.teacher_signup_requests as teachers
        on teachers.user_id = (select auth.uid())
      where enrollments.id = attendance.enrollment_id
        and enrollments.is_active
        and teachers.status = 'approved'
        and teachers.is_active
        and teachers.department_id = enrollments.department_id
    )
  );

drop policy if exists "Approved department teachers delete attendance"
  on public.attendance;
create policy "Approved department teachers delete attendance"
  on public.attendance
  for delete
  to authenticated
  using (
    exists (
      select 1
      from public.student_enrollments as enrollments
      join public.teacher_signup_requests as teachers
        on teachers.user_id = (select auth.uid())
      where enrollments.id = attendance.enrollment_id
        and enrollments.is_active
        and teachers.status = 'approved'
        and teachers.is_active
        and teachers.department_id = enrollments.department_id
    )
  );

commit;
