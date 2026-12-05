-- Keep a separate attendance record for each enrollment, date, and subject.
-- Run after 11-admin-record-deletion.sql.

begin;

alter table public.attendance
  add column if not exists attendance_subject text;

update public.attendance
set attendance_subject = coalesce(
  nullif(btrim(marker_subject), ''),
  'Unassigned / historical'
)
where attendance_subject is null;

alter table public.attendance
  alter column attendance_subject set not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'attendance_subject_length'
      and conrelid = 'public.attendance'::regclass
  ) then
    alter table public.attendance
      add constraint attendance_subject_length
      check (char_length(btrim(attendance_subject)) between 1 and 100);
  end if;
end
$$;

alter table public.attendance
  add column if not exists attendance_subject_key text
  generated always as (lower(btrim(attendance_subject))) stored;

alter table public.attendance
  drop constraint if exists attendance_enrollment_date_key;
alter table public.attendance
  drop constraint if exists attendance_enrollment_date_subject_key;
alter table public.attendance
  add constraint attendance_enrollment_date_subject_key
  unique (enrollment_id, attendance_date, attendance_subject_key);

alter table public.attendance_audit
  add column if not exists attendance_subject text;

update public.attendance_audit as audit
set attendance_subject = coalesce(
  nullif(btrim(attendance.attendance_subject), ''),
  nullif(btrim(audit.teacher_subject), ''),
  'Unassigned / historical'
)
from public.attendance as attendance
where audit.attendance_id = attendance.id
  and audit.attendance_subject is null;

update public.attendance_audit as audit
set attendance_subject = coalesce(
  nullif(btrim(audit.teacher_subject), ''),
  (
    select nullif(btrim(snapshot.teacher_subject), '')
    from public.attendance_audit as snapshot
    where snapshot.attendance_id = audit.attendance_id
      and snapshot.action = 'legacy_snapshot'
    order by snapshot.changed_at desc
    limit 1
  ),
  'Unassigned / historical'
)
where audit.attendance_subject is null;

alter table public.attendance_audit
  alter column attendance_subject set not null;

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
        and lower(btrim(teachers.subject)) = attendance.attendance_subject_key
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
        and lower(btrim(teachers.subject)) = attendance.attendance_subject_key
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
        and lower(btrim(teachers.subject)) = attendance.attendance_subject_key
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
        and lower(btrim(teachers.subject)) = attendance.attendance_subject_key
    )
  );

create or replace function public.set_attendance_marker()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_teacher_name text;
  v_teacher_email text;
  v_teacher_subject text;
begin
  select
    nullif(btrim(teachers.teacher_name), ''),
    nullif(btrim(teachers.email), ''),
    nullif(btrim(teachers.subject), '')
  into v_teacher_name, v_teacher_email, v_teacher_subject
  from public.teacher_signup_requests as teachers
  where teachers.user_id = (select auth.uid())
    and teachers.status = 'approved'
    and teachers.is_active;

  if not found then
    raise exception 'An active approved teacher account is required'
      using errcode = '42501';
  end if;
  if v_teacher_name is null or v_teacher_email is null or v_teacher_subject is null then
    raise exception 'Complete your name and subject in Profile before marking attendance'
      using errcode = '22023';
  end if;

  new.attendance_subject := v_teacher_subject;
  new.marked_by := (select auth.uid());
  new.marker_name := v_teacher_name;
  new.marker_email := v_teacher_email;
  new.marker_subject := v_teacher_subject;
  return new;
end;
$$;

create or replace function public.write_attendance_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student_id uuid;
  v_department_id uuid;
  v_teacher_name text;
  v_teacher_email text;
  v_teacher_subject text;
  v_actor_id uuid;
begin
  if tg_op = 'DELETE' then
    select enrollments.student_id, enrollments.department_id
      into v_student_id, v_department_id
    from public.student_enrollments as enrollments
    where enrollments.id = old.enrollment_id;

    select
      nullif(btrim(teachers.teacher_name), ''),
      nullif(btrim(teachers.email), ''),
      nullif(btrim(teachers.subject), '')
      into v_teacher_name, v_teacher_email, v_teacher_subject
    from public.teacher_signup_requests as teachers
    where teachers.user_id = (select auth.uid())
      and teachers.status = 'approved'
      and teachers.is_active;

    if found then
      if v_teacher_name is null or v_teacher_email is null or v_teacher_subject is null then
        raise exception 'Complete your name and subject in Profile before changing attendance'
          using errcode = '22023';
      end if;
      v_actor_id := (select auth.uid());
    end if;

    insert into public.attendance_audit (
      attendance_id,
      enrollment_id,
      student_id,
      department_id,
      attendance_date,
      status,
      is_late,
      arrival_time,
      attendance_subject,
      action,
      marked_by,
      teacher_name,
      teacher_email,
      teacher_subject
    )
    values (
      old.id,
      old.enrollment_id,
      v_student_id,
      v_department_id,
      old.attendance_date,
      old.status,
      old.is_late,
      old.arrival_time,
      old.attendance_subject,
      'delete',
      v_actor_id,
      v_teacher_name,
      v_teacher_email,
      v_teacher_subject
    );
    return old;
  end if;

  select enrollments.student_id, enrollments.department_id
    into v_student_id, v_department_id
  from public.student_enrollments as enrollments
  where enrollments.id = new.enrollment_id;

  if not found then
    raise exception 'Student enrollment not found'
      using errcode = 'P0002';
  end if;

  insert into public.attendance_audit (
    attendance_id,
    enrollment_id,
    student_id,
    department_id,
    attendance_date,
    status,
    is_late,
    arrival_time,
    attendance_subject,
    action,
    marked_by,
    teacher_name,
    teacher_email,
    teacher_subject
  )
  values (
    new.id,
    new.enrollment_id,
    v_student_id,
    v_department_id,
    new.attendance_date,
    new.status,
    new.is_late,
    new.arrival_time,
    new.attendance_subject,
    lower(tg_op),
    new.marked_by,
    new.marker_name,
    new.marker_email,
    new.marker_subject
  );
  return new;
end;
$$;

commit;
