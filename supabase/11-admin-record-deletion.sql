-- Add guarded admin deletion for student records and empty departments.
-- Run after 10-attendance-teacher-audit.sql.

begin;

create or replace function public.admin_delete_student_enrollment(
  p_enrollment_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.admins where user_id = (select auth.uid())
  ) then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;

  perform 1
  from public.student_enrollments as enrollment
  where enrollment.id = p_enrollment_id
  for update;

  if not found then
    raise exception 'Student enrollment not found' using errcode = 'P0002';
  end if;

  delete from public.attendance
  where enrollment_id = p_enrollment_id;

  delete from public.student_enrollments
  where id = p_enrollment_id;
end;
$$;

revoke all on function public.admin_delete_student_enrollment(uuid)
  from public, anon, authenticated;
grant execute on function public.admin_delete_student_enrollment(uuid)
  to authenticated;

create or replace function public.admin_delete_student(p_student_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.admins where user_id = (select auth.uid())
  ) then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;

  perform 1
  from public.students
  where id = p_student_id
  for update;

  if not found then
    raise exception 'Student record not found' using errcode = 'P0002';
  end if;

  delete from public.attendance as attendance
  using public.student_enrollments as enrollment
  where attendance.enrollment_id = enrollment.id
    and enrollment.student_id = p_student_id;

  delete from public.student_enrollments
  where student_id = p_student_id;

  delete from public.students
  where id = p_student_id;
end;
$$;

revoke all on function public.admin_delete_student(uuid)
  from public, anon, authenticated;
grant execute on function public.admin_delete_student(uuid)
  to authenticated;

create or replace function public.admin_delete_department(p_department_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.admins where user_id = (select auth.uid())
  ) then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;

  perform 1
  from public.departments
  where id = p_department_id
  for update;

  if not found then
    raise exception 'Department not found' using errcode = 'P0002';
  end if;

  if exists (
    select 1
    from public.teacher_signup_requests
    where department_id = p_department_id
  ) or exists (
    select 1
    from public.student_enrollments
    where department_id = p_department_id
  ) then
    raise exception 'Move or remove this department''s teachers and student enrollments first'
      using errcode = '23503';
  end if;

  delete from public.departments
  where id = p_department_id;
end;
$$;

revoke all on function public.admin_delete_department(uuid)
  from public, anon, authenticated;
grant execute on function public.admin_delete_department(uuid)
  to authenticated;

create or replace function public.admin_department_reference_counts()
returns table (
  department_id uuid,
  teacher_count bigint,
  enrollment_count bigint
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.admins where user_id = (select auth.uid())
  ) then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;

  return query
  select
    department.id,
    (
      select count(*)
      from public.teacher_signup_requests as teachers
      where teachers.department_id = department.id
    ),
    (
      select count(*)
      from public.student_enrollments as enrollments
      where enrollments.department_id = department.id
    )
  from public.departments as department
  order by department.name;
end;
$$;

revoke all on function public.admin_department_reference_counts()
  from public, anon, authenticated;
grant execute on function public.admin_department_reference_counts()
  to authenticated;

create or replace function public.admin_set_pending_teacher_department(
  p_user_id uuid,
  p_department_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.admins where user_id = (select auth.uid())
  ) then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.departments
    where id = p_department_id
      and is_active
  ) then
    raise exception 'Choose an active department' using errcode = '22023';
  end if;

  update public.teacher_signup_requests
  set
    department_id = p_department_id,
    department = (
      select department.name
      from public.departments as department
      where department.id = p_department_id
    )
  where user_id = p_user_id
    and status = 'pending';

  if not found then
    raise exception 'Pending teacher request not found' using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.admin_set_pending_teacher_department(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.admin_set_pending_teacher_department(uuid, uuid)
  to authenticated;

commit;
