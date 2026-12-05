-- Shared student identities, department enrollments, and global admin tools.
-- Run after 04-teacher-signup-approval.sql.

begin;

create table if not exists public.departments (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 100),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create unique index if not exists departments_name_ci_uidx
  on public.departments (lower(btrim(name)));

alter table public.departments enable row level security;
revoke all on public.departments from anon, authenticated;
grant select on public.departments to anon, authenticated;
grant insert, update on public.departments to authenticated;

drop policy if exists "Anyone can read active departments"
  on public.departments;
create policy "Anyone can read active departments"
  on public.departments
  for select
  to anon, authenticated
  using (is_active);

drop policy if exists "Admins manage departments" on public.departments;
create policy "Admins manage departments"
  on public.departments
  for all
  to authenticated
  using (
    exists (
      select 1
      from public.admins
      where user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1
      from public.admins
      where user_id = (select auth.uid())
    )
  );

insert into public.departments (name)
select distinct btrim(department)
from public.teacher_signup_requests
where nullif(btrim(department), '') is not null
on conflict do nothing;

insert into public.departments (name, is_active)
values ('Unassigned', false)
on conflict do nothing;

alter table public.teacher_signup_requests
  add column if not exists department_id uuid
    references public.departments (id) on delete restrict;
alter table public.teacher_signup_requests
  add column if not exists is_active boolean not null default true;

drop policy if exists "Anyone can read active departments"
  on public.departments;
create policy "Anyone can read active departments"
  on public.departments
  for select
  to anon, authenticated
  using (is_active);

drop policy if exists "Teachers read their assigned department"
  on public.departments;
create policy "Teachers read their assigned department"
  on public.departments
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.teacher_signup_requests
      where user_id = (select auth.uid())
        and department_id = departments.id
    )
  );

insert into public.teacher_signup_requests (
  user_id,
  email,
  mobile_number,
  subject,
  department,
  status,
  reviewed_at
)
select
  users.id,
  coalesce(users.email, ''),
  coalesce(users.raw_user_meta_data ->> 'mobile_number', ''),
  coalesce(users.raw_user_meta_data ->> 'subject', ''),
  coalesce(users.raw_user_meta_data ->> 'department', ''),
  'approved',
  now()
from auth.users as users
where not exists (
    select 1
    from public.teacher_signup_requests as requests
    where requests.user_id = users.id
  )
  and not exists (
    select 1
    from public.admins
    where user_id = users.id
  )
on conflict (user_id) do nothing;

insert into public.departments (name)
select distinct btrim(department)
from public.teacher_signup_requests
where nullif(btrim(department), '') is not null
on conflict do nothing;

update public.teacher_signup_requests as requests
set department_id = departments.id
from public.departments as departments
where requests.department_id is null
  and nullif(btrim(requests.department), '') is not null
  and lower(btrim(requests.department)) = lower(btrim(departments.name));

update public.teacher_signup_requests as requests
set department_id = departments.id,
    department = departments.name
from public.departments as departments
where requests.department_id is null
  and departments.name = 'Unassigned';

alter table public.teacher_signup_requests
  alter column department_id set not null;

grant update (mobile_number, subject)
  on public.teacher_signup_requests
  to authenticated;

drop policy if exists "Approved teachers update their own profile"
  on public.teacher_signup_requests;
create policy "Approved teachers update their own profile"
  on public.teacher_signup_requests
  for update
  to authenticated
  using (
    user_id = (select auth.uid())
    and status = 'approved'
    and is_active
  )
  with check (
    user_id = (select auth.uid())
    and status = 'approved'
    and is_active
  );

drop policy if exists "Approved teachers manage their own students"
  on public.students;
drop policy if exists "Teachers manage their own students"
  on public.students;
drop policy if exists "Approved teachers manage their own attendance"
  on public.attendance;
drop policy if exists "Teachers manage their own attendance"
  on public.attendance;

alter table public.students rename to students_legacy_department_migration;
revoke all on public.students_legacy_department_migration from anon, authenticated;

create table public.students_global (
  id uuid primary key default gen_random_uuid(),
  student_code text,
  name text not null
    check (char_length(btrim(name)) between 1 and 80),
  created_at timestamptz not null default now(),
  constraint students_global_code_length
    check (
      student_code is null
      or char_length(btrim(student_code)) between 1 and 64
    )
);

create table public.student_enrollments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null
    references public.students_global (id) on delete cascade,
  department_id uuid not null
    references public.departments (id) on delete restrict,
  teacher_id uuid references auth.users (id) on delete set null,
  course text not null check (char_length(btrim(course)) between 1 and 80),
  batch_time time not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.students_global (id, name, created_at)
select id, name, created_at
from public.students_legacy_department_migration;

insert into public.student_enrollments (
  id,
  student_id,
  department_id,
  teacher_id,
  course,
  batch_time,
  created_at
)
select
  students.id,
  students.id,
  coalesce(teachers.department_id, unassigned.id),
  students.teacher_id,
  students.course,
  students.batch_time,
  students.created_at
from public.students_legacy_department_migration as students
left join public.teacher_signup_requests as teachers
  on teachers.user_id = students.teacher_id
cross join (
  select id from public.departments where name = 'Unassigned'
) as unassigned;

alter table public.attendance
  drop constraint if exists attendance_student_teacher_fk;
alter table public.attendance
  drop constraint if exists attendance_student_date_key;
drop index if exists public.attendance_teacher_date_idx;

alter table public.attendance
  add column marked_by uuid references auth.users (id) on delete set null;
update public.attendance
set marked_by = teacher_id;
alter table public.attendance rename column student_id to enrollment_id;
alter table public.attendance drop column teacher_id;
alter table public.attendance
  add constraint attendance_enrollment_fk
  foreign key (enrollment_id)
  references public.student_enrollments (id)
  on delete cascade;
alter table public.attendance
  add constraint attendance_enrollment_date_key
  unique (enrollment_id, attendance_date);

drop table public.students_legacy_department_migration;
alter table public.students_global rename to students;
alter table public.students
  rename constraint students_global_pkey to students_pkey;
alter table public.students
  rename constraint students_global_code_length to students_code_length;

create unique index students_student_code_ci_uidx
  on public.students (lower(btrim(student_code)))
  where student_code is not null;
create index student_enrollments_teacher_department_idx
  on public.student_enrollments (teacher_id, department_id, is_active);
create index student_enrollments_student_idx
  on public.student_enrollments (student_id, is_active);
create index attendance_enrollment_date_idx
  on public.attendance (enrollment_id, attendance_date);

alter table public.students enable row level security;
revoke all on public.students from anon, authenticated;
grant select on public.students to authenticated;

drop policy if exists "Admins read all students" on public.students;
create policy "Admins read all students"
  on public.students
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.admins
      where user_id = (select auth.uid())
    )
  );

drop policy if exists "Teachers read their enrolled students"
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

alter table public.student_enrollments enable row level security;
revoke all on public.student_enrollments from anon, authenticated;
grant select on public.student_enrollments to authenticated;

drop policy if exists "Admins read all student enrollments"
  on public.student_enrollments;
create policy "Admins read all student enrollments"
  on public.student_enrollments
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.admins
      where user_id = (select auth.uid())
    )
  );

drop policy if exists "Teachers read their active enrollments"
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

alter table public.attendance enable row level security;
revoke all on public.attendance from anon, authenticated;
grant select, insert, update, delete on public.attendance to authenticated;

drop policy if exists "Admins read all attendance" on public.attendance;
create policy "Admins read all attendance"
  on public.attendance
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.admins
      where user_id = (select auth.uid())
    )
  );

drop policy if exists "Approved teachers manage their enrollment attendance"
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

create or replace function public.require_student_code()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.student_code is null
    or char_length(btrim(new.student_code)) = 0
    or char_length(btrim(new.student_code)) > 64 then
    raise exception 'A valid school-wide student ID is required'
      using errcode = '22023';
  end if;
  new.student_code := btrim(new.student_code);
  return new;
end;
$$;

revoke all on function public.require_student_code()
  from public, anon, authenticated;

create trigger require_student_code
  before insert or update of student_code on public.students
  for each row
  execute function public.require_student_code();

create or replace function public.create_teacher_signup_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_department_id uuid;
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

    insert into public.teacher_signup_requests (
      user_id,
      email,
      mobile_number,
      subject,
      department,
      department_id
    )
    values (
      new.id,
      new.email,
      coalesce(new.raw_user_meta_data ->> 'mobile_number', ''),
      coalesce(new.raw_user_meta_data ->> 'subject', ''),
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

drop trigger if exists create_teacher_signup_request on auth.users;
create trigger create_teacher_signup_request
  after insert on auth.users
  for each row
  execute function public.create_teacher_signup_request();

create or replace function public.create_teacher_enrollment(
  p_student_code text,
  p_name text,
  p_course text,
  p_batch_time time
)
returns table (
  enrollment_id uuid,
  student_id uuid,
  name text,
  student_code text,
  course text,
  batch_time time
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_teacher_id uuid := (select auth.uid());
  v_department_id uuid;
  v_student_id uuid;
  v_existing_name text;
  v_enrollment_id uuid;
  v_code text := btrim(coalesce(p_student_code, ''));
  v_name text := btrim(coalesce(p_name, ''));
  v_course text := btrim(coalesce(p_course, ''));
begin
  select teachers.department_id
    into v_department_id
  from public.teacher_signup_requests as teachers
  join public.departments as departments
    on departments.id = teachers.department_id
  where teachers.user_id = v_teacher_id
    and teachers.status = 'approved'
    and teachers.is_active
    and departments.is_active;

  if not found then
    raise exception 'An active approved teacher account is required'
      using errcode = '42501';
  end if;

  if char_length(v_code) not between 1 and 64
    or char_length(v_name) not between 1 and 80
    or char_length(v_course) not between 1 and 80
    or p_batch_time is null then
    raise exception 'Enter a student ID, name, course, and batch time'
      using errcode = '22023';
  end if;

  select students.id, students.name
    into v_student_id, v_existing_name
  from public.students as students
  where lower(btrim(students.student_code)) = lower(v_code);

  if not found then
    insert into public.students (student_code, name)
    values (v_code, v_name)
    on conflict do nothing
    returning id into v_student_id;

    if v_student_id is null then
      select students.id, students.name
        into v_student_id, v_existing_name
      from public.students as students
      where lower(btrim(students.student_code)) = lower(v_code);
    end if;
  end if;

  if lower(btrim(v_existing_name)) <> lower(v_name) then
    raise exception 'This student ID belongs to a different student name'
      using errcode = '22023';
  end if;

  select enrollments.id
    into v_enrollment_id
  from public.student_enrollments as enrollments
  where enrollments.student_id = v_student_id
    and enrollments.department_id = v_department_id
    and enrollments.course = v_course
    and enrollments.batch_time = p_batch_time
  order by enrollments.is_active desc, enrollments.created_at desc
  limit 1
  for update;

  if found then
    update public.student_enrollments
    set teacher_id = v_teacher_id, is_active = true
    where id = v_enrollment_id;
  else
    insert into public.student_enrollments (
      student_id,
      department_id,
      teacher_id,
      course,
      batch_time
    )
    values (
      v_student_id,
      v_department_id,
      v_teacher_id,
      v_course,
      p_batch_time
    )
    returning id into v_enrollment_id;
  end if;

  return query
  select
    enrollments.id,
    students.id,
    students.name,
    students.student_code,
    enrollments.course,
    enrollments.batch_time
  from public.student_enrollments as enrollments
  join public.students as students
    on students.id = enrollments.student_id
  where enrollments.id = v_enrollment_id;
end;
$$;

revoke all on function public.create_teacher_enrollment(text, text, text, time)
  from public, anon, authenticated;
grant execute on function public.create_teacher_enrollment(text, text, text, time)
  to authenticated;

create or replace function public.admin_create_student_enrollment(
  p_student_code text,
  p_name text,
  p_department_id uuid,
  p_course text,
  p_batch_time time,
  p_teacher_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student_id uuid;
  v_existing_name text;
  v_enrollment_id uuid;
  v_code text := btrim(coalesce(p_student_code, ''));
  v_name text := btrim(coalesce(p_name, ''));
  v_course text := btrim(coalesce(p_course, ''));
begin
  if not exists (
    select 1 from public.admins where user_id = (select auth.uid())
  ) then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;

  if char_length(v_code) not between 1 and 64
    or char_length(v_name) not between 1 and 80
    or char_length(v_course) not between 1 and 80
    or p_batch_time is null
    or not exists (
      select 1
      from public.departments
      where id = p_department_id
        and is_active
    ) then
    raise exception 'Enter a valid student and active department'
      using errcode = '22023';
  end if;

  if p_teacher_id is not null and not exists (
    select 1
    from public.teacher_signup_requests
    where user_id = p_teacher_id
      and department_id = p_department_id
      and status = 'approved'
      and is_active
  ) then
    raise exception 'Choose an active approved teacher in this department'
      using errcode = '22023';
  end if;

  select students.id, students.name
    into v_student_id, v_existing_name
  from public.students as students
  where lower(btrim(students.student_code)) = lower(v_code);

  if not found then
    insert into public.students (student_code, name)
    values (v_code, v_name)
    on conflict do nothing
    returning id into v_student_id;

    if v_student_id is null then
      select students.id, students.name
        into v_student_id, v_existing_name
      from public.students as students
      where lower(btrim(students.student_code)) = lower(v_code);
    end if;
  end if;

  if lower(btrim(v_existing_name)) <> lower(v_name) then
    raise exception 'This student ID belongs to a different student name'
      using errcode = '22023';
  end if;

  select enrollments.id
    into v_enrollment_id
  from public.student_enrollments as enrollments
  where enrollments.student_id = v_student_id
    and enrollments.department_id = p_department_id
    and enrollments.course = v_course
    and enrollments.batch_time = p_batch_time
  order by enrollments.is_active desc, enrollments.created_at desc
  limit 1
  for update;

  if found then
    update public.student_enrollments
    set teacher_id = p_teacher_id, is_active = true
    where id = v_enrollment_id;
  else
    insert into public.student_enrollments (
      student_id,
      department_id,
      teacher_id,
      course,
      batch_time
    )
    values (
      v_student_id,
      p_department_id,
      p_teacher_id,
      v_course,
      p_batch_time
    )
    returning id into v_enrollment_id;
  end if;

  return v_enrollment_id;
end;
$$;

revoke all on function public.admin_create_student_enrollment(
  text, text, uuid, text, time, uuid
) from public, anon, authenticated;
grant execute on function public.admin_create_student_enrollment(
  text, text, uuid, text, time, uuid
) to authenticated;

create or replace function public.admin_update_student_identity(
  p_student_id uuid,
  p_student_code text,
  p_name text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_target_id uuid;
  v_code text := btrim(coalesce(p_student_code, ''));
  v_name text := btrim(coalesce(p_name, ''));
begin
  if not exists (
    select 1 from public.admins where user_id = (select auth.uid())
  ) then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;

  if char_length(v_code) not between 1 and 64
    or char_length(v_name) not between 1 and 80 then
    raise exception 'Enter a valid student ID and name'
      using errcode = '22023';
  end if;

  select students.id
    into v_target_id
  from public.students as students
  where lower(btrim(students.student_code)) = lower(v_code)
    and students.id <> p_student_id;

  if found then
    update public.student_enrollments
    set student_id = v_target_id
    where student_id = p_student_id;

    delete from public.students
    where id = p_student_id;

    update public.students
    set name = v_name
    where id = v_target_id;

    return v_target_id;
  end if;

  update public.students
  set student_code = v_code, name = v_name
  where id = p_student_id;

  if not found then
    raise exception 'Student record not found' using errcode = 'P0002';
  end if;

  return p_student_id;
end;
$$;

revoke all on function public.admin_update_student_identity(uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.admin_update_student_identity(uuid, text, text)
  to authenticated;

create or replace function public.admin_set_enrollment(
  p_enrollment_id uuid,
  p_department_id uuid,
  p_is_active boolean,
  p_teacher_id uuid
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
    from public.student_enrollments
    where id = p_enrollment_id
  ) then
    raise exception 'Student enrollment not found' using errcode = 'P0002';
  end if;

  if not exists (
    select 1
    from public.departments
    where id = p_department_id
      and is_active
  ) then
    raise exception 'Choose an active department' using errcode = '22023';
  end if;

  if p_teacher_id is not null and not exists (
    select 1
    from public.teacher_signup_requests
    where user_id = p_teacher_id
      and department_id = p_department_id
      and status = 'approved'
      and is_active
  ) then
    raise exception 'Choose an active approved teacher in this department'
      using errcode = '22023';
  end if;

  update public.student_enrollments
  set
    department_id = p_department_id,
    is_active = p_is_active,
    teacher_id = p_teacher_id
  where id = p_enrollment_id;
end;
$$;

revoke all on function public.admin_set_enrollment(uuid, uuid, boolean, uuid)
  from public, anon, authenticated;
grant execute on function public.admin_set_enrollment(uuid, uuid, boolean, uuid)
  to authenticated;

create or replace function public.admin_update_teacher(
  p_user_id uuid,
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
  v_mobile_number text := btrim(coalesce(p_mobile_number, ''));
  v_subject text := btrim(coalesce(p_subject, ''));
begin
  if not exists (
    select 1 from public.admins where user_id = (select auth.uid())
  ) then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;

  if char_length(v_mobile_number) > 32
    or char_length(v_subject) > 100
    or p_is_active is null
    or not exists (
      select 1 from public.departments where id = p_department_id
    ) then
    raise exception 'Enter valid teacher details and department'
      using errcode = '22023';
  end if;

  update public.teacher_signup_requests
  set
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

revoke all on function public.admin_update_teacher(uuid, text, text, uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.admin_update_teacher(uuid, text, text, uuid, boolean)
  to authenticated;

create or replace function public.admin_set_teacher_status(
  p_user_id uuid,
  p_status text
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

  if p_status is null or p_status not in ('pending', 'approved', 'rejected') then
    raise exception 'Invalid teacher status' using errcode = '22023';
  end if;

  update public.teacher_signup_requests
  set
    status = p_status,
    reviewed_at = now(),
    reviewed_by = (select auth.uid())
  where user_id = p_user_id;

  if not found then
    raise exception 'Teacher account not found' using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.admin_set_teacher_status(uuid, text)
  from public, anon, authenticated;
grant execute on function public.admin_set_teacher_status(uuid, text)
  to authenticated;

commit;
