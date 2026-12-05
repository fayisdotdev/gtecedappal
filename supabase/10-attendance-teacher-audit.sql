-- Capture the profile of the teacher who marks or updates attendance.
-- Run after 09-department-shared-teacher-access.sql.

begin;

alter table public.teacher_signup_requests
  add column if not exists teacher_name text not null default '';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'teacher_signup_teacher_name_length'
      and conrelid = 'public.teacher_signup_requests'::regclass
  ) then
    alter table public.teacher_signup_requests
      add constraint teacher_signup_teacher_name_length
      check (char_length(teacher_name) <= 100);
  end if;
end
$$;

grant update (teacher_name, mobile_number, subject)
  on public.teacher_signup_requests
  to authenticated;

create or replace function public.create_teacher_signup_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_department_id uuid;
  v_teacher_name text := btrim(coalesce(new.raw_user_meta_data ->> 'teacher_name', ''));
  v_subject text := btrim(coalesce(new.raw_user_meta_data ->> 'subject', ''));
begin
  if new.raw_user_meta_data ->> 'account_type' = 'teacher' then
    v_department_id := nullif(
      new.raw_user_meta_data ->> 'department_id',
      ''
    )::uuid;

    if v_department_id is null or not exists (
      select 1
      from public.departments
      where id = v_department_id
        and is_active
    ) then
      raise exception 'Select an active department to sign up'
        using errcode = '22023';
    end if;

    if char_length(v_teacher_name) not between 1 and 100 then
      raise exception 'Enter your full name'
        using errcode = '22023';
    end if;
    if char_length(v_subject) not between 1 and 100 then
      raise exception 'Enter your subject'
        using errcode = '22023';
    end if;

    insert into public.teacher_signup_requests (
      user_id,
      email,
      teacher_name,
      mobile_number,
      subject,
      department,
      department_id
    )
    values (
      new.id,
      new.email,
      v_teacher_name,
      coalesce(new.raw_user_meta_data ->> 'mobile_number', ''),
      v_subject,
      (select name from public.departments where id = v_department_id),
      v_department_id
    )
    on conflict (user_id) do nothing;
  end if;
  return new;
end;
$$;

revoke all on function public.create_teacher_signup_request()
  from public, anon, authenticated;

drop function if exists public.admin_update_teacher(uuid, text, text, uuid, boolean);
create function public.admin_update_teacher(
  p_user_id uuid,
  p_teacher_name text,
  p_mobile_number text,
  p_subject text,
  p_department_id uuid,
  p_is_active boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_teacher_name text := btrim(coalesce(p_teacher_name, ''));
  v_mobile_number text := btrim(coalesce(p_mobile_number, ''));
  v_subject text := btrim(coalesce(p_subject, ''));
begin
  if not exists (
    select 1 from public.admins where user_id = (select auth.uid())
  ) then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;

  if char_length(v_teacher_name) not between 1 and 100
    or char_length(v_mobile_number) > 32
    or char_length(v_subject) not between 1 and 100
    or p_is_active is null
    or not exists (
      select 1 from public.departments where id = p_department_id
    ) then
    raise exception 'Enter valid teacher details and department'
      using errcode = '22023';
  end if;

  update public.teacher_signup_requests
  set
    teacher_name = v_teacher_name,
    mobile_number = v_mobile_number,
    subject = v_subject,
    department_id = p_department_id,
    department = (
      select departments.name
      from public.departments as departments
      where departments.id = p_department_id
    ),
    is_active = p_is_active
  where user_id = p_user_id;

  if not found then
    raise exception 'Teacher account not found' using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.admin_update_teacher(
  uuid, text, text, text, uuid, boolean
) from public, anon, authenticated;
grant execute on function public.admin_update_teacher(
  uuid, text, text, text, uuid, boolean
) to authenticated;

alter table public.attendance
  add column if not exists marked_by uuid
    references auth.users (id) on delete set null;
alter table public.attendance
  add column if not exists marker_name text;
alter table public.attendance
  add column if not exists marker_email text;
alter table public.attendance
  add column if not exists marker_subject text;

update public.attendance as attendance
set
  marker_name = nullif(btrim(teachers.teacher_name), ''),
  marker_email = teachers.email,
  marker_subject = nullif(btrim(teachers.subject), '')
from public.teacher_signup_requests as teachers
where attendance.marked_by = teachers.user_id
  and attendance.marker_email is null;

create table if not exists public.attendance_audit (
  id uuid primary key default gen_random_uuid(),
  attendance_id uuid not null,
  enrollment_id uuid not null,
  student_id uuid,
  department_id uuid,
  attendance_date date not null,
  status text not null check (status in ('present', 'absent')),
  is_late boolean not null,
  arrival_time time,
  action text not null
    check (action in ('insert', 'update', 'delete', 'legacy_snapshot')),
  marked_by uuid references auth.users (id) on delete set null,
  teacher_name text,
  teacher_email text,
  teacher_subject text,
  changed_at timestamptz not null default now()
);

alter table public.attendance_audit
  alter column student_id drop not null,
  alter column department_id drop not null;

create index if not exists attendance_audit_record_changed_idx
  on public.attendance_audit (attendance_id, changed_at desc);
create index if not exists attendance_audit_department_changed_idx
  on public.attendance_audit (department_id, changed_at desc);

alter table public.attendance_audit enable row level security;
revoke all on public.attendance_audit from anon, authenticated;
grant select on public.attendance_audit to authenticated;

drop policy if exists "Admins read all attendance audit"
  on public.attendance_audit;
create policy "Admins read all attendance audit"
  on public.attendance_audit
  for select
  to authenticated
  using (
    exists (
      select 1 from public.admins
      where user_id = (select auth.uid())
    )
  );

drop policy if exists "Approved teachers read department attendance audit"
  on public.attendance_audit;
create policy "Approved teachers read department attendance audit"
  on public.attendance_audit
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.teacher_signup_requests as teachers
      where teachers.user_id = (select auth.uid())
        and teachers.status = 'approved'
        and teachers.is_active
        and teachers.department_id = attendance_audit.department_id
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

insert into public.attendance_audit (
  attendance_id,
  enrollment_id,
  student_id,
  department_id,
  attendance_date,
  status,
  is_late,
  arrival_time,
  action,
  marked_by,
  teacher_name,
  teacher_email,
  teacher_subject,
  changed_at
)
select
  attendance.id,
  attendance.enrollment_id,
  enrollments.student_id,
  enrollments.department_id,
  attendance.attendance_date,
  attendance.status,
  attendance.is_late,
  attendance.arrival_time,
  'legacy_snapshot',
  attendance.marked_by,
  attendance.marker_name,
  attendance.marker_email,
  attendance.marker_subject,
  now()
from public.attendance as attendance
join public.student_enrollments as enrollments
  on enrollments.id = attendance.enrollment_id
where not exists (
  select 1
  from public.attendance_audit as audit
  where audit.attendance_id = attendance.id
    and audit.action = 'legacy_snapshot'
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

  new.marked_by := (select auth.uid());
  new.marker_name := v_teacher_name;
  new.marker_email := v_teacher_email;
  new.marker_subject := v_teacher_subject;
  return new;
end;
$$;

revoke all on function public.set_attendance_marker()
  from public, anon, authenticated;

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
    lower(tg_op),
    new.marked_by,
    new.marker_name,
    new.marker_email,
    new.marker_subject
  );
  return new;
end;
$$;

revoke all on function public.write_attendance_audit()
  from public, anon, authenticated;

drop trigger if exists set_attendance_marker on public.attendance;
create trigger set_attendance_marker
  before insert or update on public.attendance
  for each row
  execute function public.set_attendance_marker();

drop trigger if exists write_attendance_audit on public.attendance;
create trigger write_attendance_audit
  after insert or update or delete on public.attendance
  for each row
  execute function public.write_attendance_audit();

commit;
