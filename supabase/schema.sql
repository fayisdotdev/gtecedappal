-- Institutional Attendance & Control Management upgrade.
-- Apply only after the existing migrations 01-13 have been reviewed and the
-- live database has been backed up. Legacy attendance remains in public.attendance.

begin;

alter table public.departments
  add column if not exists code text,
  add column if not exists hod_id uuid;

update public.departments
set code = 'D-' || upper(substr(md5(id::text), 1, 8))
where code is null or btrim(code) = '';

create unique index if not exists departments_code_ci_uidx
  on public.departments (lower(btrim(code)));

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null check (char_length(btrim(full_name)) between 1 and 120),
  email text not null,
  phone text not null default '',
  employee_id text,
  role text not null check (role in ('ceo', 'manager', 'admin', 'hod', 'teacher')),
  department_id uuid references public.departments (id) on delete restrict,
  is_active boolean not null default true,
  approval_status text not null default 'approved'
    check (approval_status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_department_scope
    check (role not in ('hod', 'teacher') or department_id is not null)
);

alter table public.profiles
  add column if not exists phone text not null default '',
  add column if not exists employee_id text,
  add column if not exists approval_status text not null default 'approved',
  add column if not exists updated_at timestamptz not null default now();

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'departments_hod_fk'
      and conrelid = 'public.departments'::regclass
  ) then
    alter table public.departments
      add constraint departments_hod_fk
      foreign key (hod_id) references public.profiles (id) on delete set null;
  end if;
end
$$;

create unique index if not exists profiles_employee_id_ci_uidx
  on public.profiles (lower(btrim(employee_id)))
  where employee_id is not null and btrim(employee_id) <> '';

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users (id) on delete set null,
  action text not null,
  target_table text not null,
  target_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists audit_logs_created_at_idx
  on public.audit_logs (created_at desc);
create index if not exists audit_logs_target_idx
  on public.audit_logs (target_table, target_id, created_at desc);

alter table public.students
  add column if not exists roll_number text,
  add column if not exists full_name text,
  add column if not exists department_id uuid
    references public.departments (id) on delete set null,
  add column if not exists parent_phone text not null default '',
  add column if not exists email text not null default '',
  add column if not exists is_active boolean not null default true;

update public.students
set
  roll_number = coalesce(nullif(btrim(roll_number), ''), nullif(btrim(student_code), '')),
  full_name = coalesce(nullif(btrim(full_name), ''), btrim(name))
where full_name is null or btrim(full_name) = '' or roll_number is null;

alter table public.students
  alter column full_name set not null;

create unique index if not exists students_roll_number_ci_uidx
  on public.students (lower(btrim(roll_number)))
  where roll_number is not null and btrim(roll_number) <> '';

update public.students student
set department_id = enrollment.department_id
from (
  select student_id, min(department_id::text)::uuid as department_id
  from public.student_enrollments
  group by student_id
  having count(distinct department_id) = 1
) enrollment
where enrollment.student_id = student.id
  and student.department_id is null;

create or replace function public.sync_student_legacy_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.full_name := coalesce(nullif(btrim(new.full_name), ''), btrim(new.name));
  new.name := new.full_name;
  new.roll_number := nullif(btrim(new.roll_number), '');
  new.student_code := coalesce(new.roll_number, new.student_code);
  return new;
end;
$$;

drop trigger if exists sync_student_legacy_columns on public.students;
create trigger sync_student_legacy_columns
  before insert or update of name, full_name, student_code, roll_number
  on public.students
  for each row execute function public.sync_student_legacy_columns();

insert into public.profiles (
  id, full_name, email, phone, role, department_id, is_active, approval_status
)
select
  teacher.user_id,
  coalesce(nullif(btrim(teacher.teacher_name), ''), split_part(teacher.email, '@', 1)),
  teacher.email,
  coalesce(teacher.mobile_number, ''),
  case
    when exists (
      select 1 from public.department_heads heads
      where heads.user_id = teacher.user_id
    ) then 'hod'
    else 'teacher'
  end,
  teacher.department_id,
  coalesce(teacher.is_active, true),
  teacher.status
from public.teacher_signup_requests teacher
on conflict (id) do nothing;

insert into public.profiles (
  id, full_name, email, role, is_active, approval_status
)
select
  users.id,
  coalesce(nullif(btrim(users.raw_user_meta_data ->> 'full_name'), ''), split_part(users.email, '@', 1)),
  users.email,
  'admin',
  true,
  'approved'
from public.admins admins
join auth.users users on users.id = admins.user_id
on conflict (id) do nothing;

update public.departments departments
set hod_id = heads.user_id
from public.department_heads heads
where heads.department_id = departments.id
  and departments.hod_id is null;

create table if not exists public.courses (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references public.departments (id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  code text,
  default_duration_minutes integer not null default 90
    check (default_duration_minutes between 90 and 480),
  is_full_day_capable boolean not null default true,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create unique index if not exists courses_department_name_ci_uidx
  on public.courses (department_id, lower(btrim(name)));
create unique index if not exists courses_id_department_uidx
  on public.courses (id, department_id);

create table if not exists public.batches (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references public.departments (id) on delete restrict,
  course_id uuid not null references public.courses (id) on delete restrict,
  teacher_id uuid references auth.users (id) on delete set null,
  batch_name text not null check (char_length(btrim(batch_name)) between 1 and 120),
  schedule_info text not null default '',
  academic_year text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint batches_course_department_fk
    foreign key (course_id, department_id)
    references public.courses (id, department_id) on delete restrict
);

create unique index if not exists batches_legacy_key_uidx
  on public.batches (
    course_id,
    (coalesce(teacher_id, '00000000-0000-0000-0000-000000000000'::uuid)),
    schedule_info,
    academic_year
  )
  where academic_year = 'Legacy';

create or replace function public.validate_batch_teacher()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.teacher_id is not null and not exists (
    select 1 from public.profiles profile
    where profile.id = new.teacher_id
      and profile.role in ('teacher', 'hod')
      and profile.department_id = new.department_id
      and profile.is_active
      and profile.approval_status = 'approved'
  ) then
    raise exception 'Assign an active teacher in the batch department'
      using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists validate_batch_teacher on public.batches;
create trigger validate_batch_teacher
  before insert or update of teacher_id, department_id
  on public.batches
  for each row execute function public.validate_batch_teacher();

create table if not exists public.batch_enrollments (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.batches (id) on delete restrict,
  student_id uuid not null references public.students (id) on delete cascade,
  enrolled_at timestamptz not null default now(),
  is_active boolean not null default true,
  legacy_enrollment_id uuid unique
    references public.student_enrollments (id) on delete set null
);

create unique index if not exists batch_enrollments_batch_student_uidx
  on public.batch_enrollments (batch_id, student_id);

insert into public.courses (department_id, name)
select distinct enrollments.department_id, btrim(enrollments.course)
from public.student_enrollments enrollments
where nullif(btrim(enrollments.course), '') is not null
on conflict do nothing;

insert into public.batches (
  department_id, course_id, teacher_id, batch_name, schedule_info, academic_year
)
select
  enrollments.department_id,
  courses.id,
  (
    select profile.id from public.profiles profile
    where profile.id = enrollments.teacher_id
      and profile.role in ('teacher', 'hod')
      and profile.department_id = enrollments.department_id
      and profile.is_active and profile.approval_status = 'approved'
  ),
  left(btrim(enrollments.course) || ' ' || to_char(enrollments.batch_time, 'HH24:MI'), 120),
  to_char(enrollments.batch_time, 'HH24:MI'),
  'Legacy'
from public.student_enrollments enrollments
join public.courses courses
  on courses.department_id = enrollments.department_id
  and lower(btrim(courses.name)) = lower(btrim(enrollments.course))
where enrollments.batch_time is not null
on conflict do nothing;

insert into public.batch_enrollments (
  id, batch_id, student_id, enrolled_at, is_active, legacy_enrollment_id
)
select distinct on (batches.id, enrollments.student_id)
  enrollments.id,
  batches.id,
  enrollments.student_id,
  enrollments.created_at,
  enrollments.is_active,
  enrollments.id
from public.student_enrollments enrollments
join public.courses courses
  on courses.department_id = enrollments.department_id
  and lower(btrim(courses.name)) = lower(btrim(enrollments.course))
join public.batches batches
  on batches.course_id = courses.id
  and batches.teacher_id is not distinct from (
    select profile.id from public.profiles profile
    where profile.id = enrollments.teacher_id
      and profile.role in ('teacher', 'hod')
      and profile.department_id = enrollments.department_id
      and profile.is_active and profile.approval_status = 'approved'
  )
  and batches.schedule_info = to_char(enrollments.batch_time, 'HH24:MI')
  and batches.academic_year = 'Legacy'
order by batches.id, enrollments.student_id, enrollments.is_active desc, enrollments.created_at, enrollments.id
on conflict (batch_id, student_id) do nothing;

create table if not exists public.attendance_sessions (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.batches (id) on delete restrict,
  teacher_id uuid not null references auth.users (id) on delete restrict,
  session_date date not null,
  start_time time not null,
  end_time time not null,
  duration_minutes integer not null
    check (duration_minutes between 90 and 480),
  session_mode text not null
    check (session_mode in ('regular_90m', 'extended', 'full_day')),
  topic_covered text not null default '',
  is_locked boolean not null default false,
  lock_override_until timestamptz,
  created_at timestamptz not null default now(),
  constraint attendance_session_mode_duration check (
    (session_mode = 'regular_90m' and duration_minutes = 90)
    or (session_mode = 'extended' and duration_minutes between 91 and 359)
    or (session_mode = 'full_day' and duration_minutes between 360 and 480)
  ),
  constraint attendance_session_time_matches_duration check (
    duration_minutes =
      (extract(epoch from (end_time - start_time)) / 60)::integer
      + case when end_time < start_time then 1440 else 0 end
  )
);

alter table public.attendance
  add column if not exists attendance_session_id uuid
    references public.attendance_sessions (id) on delete restrict;

create table if not exists public.attendance_records (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.attendance_sessions (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete restrict,
  status text not null check (status in ('present', 'absent', 'late', 'excused')),
  remarks text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (session_id, student_id)
);

create table if not exists public.attendance_override_requests (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.attendance_sessions (id) on delete cascade,
  requested_by uuid not null references auth.users (id) on delete restrict,
  reason text not null check (char_length(btrim(reason)) between 1 and 500),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create or replace function public.lock_expired_attendance_sessions()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session record;
  v_locked_count integer := 0;
  v_department_id uuid;
begin
  for v_session in
    update public.attendance_sessions session
    set is_locked = true
    where not session.is_locked
      and now() >= (
        session.session_date + session.end_time
        + case when session.end_time < session.start_time then interval '1 day' else interval '0 day' end
        + interval '24 hours'
      )
      and coalesce(session.lock_override_until, '-infinity'::timestamptz) <= now()
    returning session.id, session.batch_id
  loop
    select batch.department_id into v_department_id
    from public.batches batch
    where batch.id = v_session.batch_id;
    insert into public.audit_logs (action, target_table, target_id, details)
    values (
      'attendance_session_auto_locked',
      'attendance_sessions',
      v_session.id,
      jsonb_build_object('department_id', v_department_id)
    );
    v_locked_count := v_locked_count + 1;
  end loop;
  return v_locked_count;
end;
$$;

do $$
declare
  v_cron_available boolean;
  v_job_exists boolean;
begin
  select exists (
    select 1 from pg_available_extensions where name = 'pg_cron'
  ) into v_cron_available;
  if v_cron_available then
    execute 'create extension if not exists pg_cron with schema pg_catalog';
    execute
      'select exists (select 1 from cron.job where jobname = $1)'
      into v_job_exists
      using 'attendance-session-auto-lock';
    if not v_job_exists then
      execute $job$
        select cron.schedule(
          'attendance-session-auto-lock',
          '*/5 * * * *',
          'select public.lock_expired_attendance_sessions()'
        )
      $job$;
    end if;
  end if;
end
$$;

create index if not exists batches_department_active_idx
  on public.batches (department_id, is_active);
create index if not exists batches_teacher_active_idx
  on public.batches (teacher_id, is_active);
create index if not exists batch_enrollments_student_idx
  on public.batch_enrollments (student_id, is_active);
create index if not exists attendance_sessions_batch_date_idx
  on public.attendance_sessions (batch_id, session_date desc);
create index if not exists attendance_records_student_idx
  on public.attendance_records (student_id, session_id);
create index if not exists attendance_override_pending_idx
  on public.attendance_override_requests (status, created_at desc);

create table if not exists public.staff_invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  full_name text not null,
  phone text not null default '',
  employee_id text,
  role text not null check (role in ('manager', 'admin', 'hod', 'teacher')),
  department_id uuid references public.departments (id) on delete restrict,
  invited_by uuid not null references auth.users (id) on delete restrict,
  expires_at timestamptz not null default now() + interval '7 days',
  consumed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint staff_invitation_department_scope
    check (role not in ('hod', 'teacher') or department_id is not null)
);

create unique index if not exists staff_invitation_pending_email_uidx
  on public.staff_invitations (lower(btrim(email)))
  where consumed_at is null;

create or replace function public.has_role(p_roles text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles profile
    where profile.id = (select auth.uid())
      and profile.is_active
      and profile.approval_status = 'approved'
      and profile.role = any (p_roles)
  );
$$;

create or replace function public.can_access_department(p_department_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles profile
    where profile.id = (select auth.uid())
      and profile.is_active
      and profile.approval_status = 'approved'
      and (
        profile.role in ('ceo', 'manager', 'admin')
        or (
          profile.role in ('hod', 'teacher')
          and profile.department_id = p_department_id
        )
      )
  );
$$;

create or replace function public.can_access_batch(p_batch_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.batches batch
    where batch.id = p_batch_id
      and (
        public.has_role(array['ceo', 'manager', 'admin']::text[])
        or (
          public.has_role(array['hod']::text[])
          and public.can_access_department(batch.department_id)
        )
        or (
          public.has_role(array['teacher']::text[])
          and batch.teacher_id = (select auth.uid())
        )
      )
  );
$$;

create or replace function public.can_access_course(p_course_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.courses course
    where course.id = p_course_id
      and (
        public.has_role(array['ceo', 'manager', 'admin']::text[])
        or (
          public.has_role(array['hod']::text[])
          and public.can_access_department(course.department_id)
        )
        or (
          public.has_role(array['teacher']::text[])
          and exists (
            select 1 from public.batches batch
            where batch.course_id = course.id
              and batch.teacher_id = (select auth.uid())
          )
        )
      )
  );
$$;

create or replace function public.can_access_student(p_student_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    public.has_role(array['ceo', 'manager', 'admin']::text[])
    or (
      public.has_role(array['hod']::text[])
      and exists (
      select 1
      from public.students student
      where student.id = p_student_id
        and student.department_id is not null
        and public.can_access_department(student.department_id)
      )
    )
    or exists (
      select 1
      from public.batch_enrollments enrollment
      join public.batches batch on batch.id = enrollment.batch_id
      where enrollment.student_id = p_student_id
        and enrollment.is_active
        and (
          public.has_role(array['ceo', 'manager', 'admin']::text[])
          or (
            batch.department_id = (
              select profile.department_id
              from public.profiles profile
              where profile.id = (select auth.uid())
                and profile.is_active
                and profile.approval_status = 'approved'
                and profile.role in ('hod', 'teacher')
            )
            and (
              public.has_role(array['hod']::text[])
              or batch.teacher_id = (select auth.uid())
            )
          )
        )
    );
$$;

create or replace function public.can_manage_department(p_department_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.has_role(array['manager']::text[])
    or (
      public.has_role(array['hod']::text[])
      and exists (
        select 1 from public.profiles profile
        where profile.id = (select auth.uid())
          and profile.department_id = p_department_id
      )
    );
$$;

create or replace function public.is_session_effectively_locked(p_session_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select session.is_locked
    or (
      now() >= (
        session.session_date + session.end_time
        + case when session.end_time < session.start_time then interval '1 day' else interval '0 day' end
        + interval '24 hours'
      )
      and coalesce(session.lock_override_until, '-infinity'::timestamptz) <= now()
    )
  from public.attendance_sessions session
  where session.id = p_session_id;
$$;

create or replace function public.create_staff_invitation(
  p_email text,
  p_full_name text,
  p_phone text,
  p_employee_id text,
  p_role text,
  p_department_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor public.profiles%rowtype;
  v_allowed boolean := false;
  v_invitation_id uuid;
begin
  if p_role is null or p_role not in ('manager', 'admin', 'hod', 'teacher') then
    raise exception 'Choose a supported staff role' using errcode = '22023';
  end if;
  select * into v_actor
  from public.profiles
  where id = (select auth.uid())
    and is_active
    and approval_status = 'approved';

  if not found then
    raise exception 'Active staff account required' using errcode = '42501';
  end if;

  v_allowed :=
    (v_actor.role = 'ceo' and p_role in ('manager', 'admin'))
    or (v_actor.role = 'manager' and p_role in ('admin', 'hod', 'teacher'))
    or (v_actor.role = 'admin' and p_role = 'teacher')
    or (v_actor.role = 'hod' and p_role = 'teacher'
        and v_actor.department_id = p_department_id);

  if not v_allowed then
    raise exception 'You cannot create this role' using errcode = '42501';
  end if;
  if p_role in ('hod', 'teacher') and not exists (
    select 1 from public.departments
    where id = p_department_id and is_active
  ) then
    raise exception 'Choose an active department' using errcode = '22023';
  end if;
  if p_role not in ('hod', 'teacher') then
    p_department_id := null;
  end if;
  if nullif(btrim(p_email), '') is null
    or nullif(btrim(p_full_name), '') is null then
    raise exception 'Email and full name are required' using errcode = '22023';
  end if;

  insert into public.staff_invitations (
    email, full_name, phone, employee_id, role, department_id, invited_by
  )
  values (
    lower(btrim(p_email)), btrim(p_full_name), coalesce(btrim(p_phone), ''),
    nullif(btrim(p_employee_id), ''), p_role, p_department_id, v_actor.id
  )
  returning id into v_invitation_id;

  return v_invitation_id;
end;
$$;

create or replace function public.cancel_staff_invitation(p_invitation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.staff_invitations
  where id = p_invitation_id
    and invited_by = (select auth.uid())
    and consumed_at is null;
  if not found then
    raise exception 'Pending invitation not found' using errcode = 'P0002';
  end if;
end;
$$;

create or replace function public.set_profile_active(
  p_profile_id uuid,
  p_is_active boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_role text;
  v_target_role text;
begin
  select role into v_actor_role
  from public.profiles
  where id = (select auth.uid())
    and is_active and approval_status = 'approved';
  select role into v_target_role
  from public.profiles
  where id = p_profile_id
  for update;
  if v_target_role is null then
    raise exception 'Staff profile not found' using errcode = 'P0002';
  end if;
  if p_is_active is null
    or not (
      (v_actor_role = 'ceo' and v_target_role in ('manager', 'admin'))
      or (v_actor_role = 'manager' and v_target_role <> 'ceo')
    ) then
    raise exception 'You cannot change this account status'
      using errcode = '42501';
  end if;
  update public.profiles
  set is_active = p_is_active, updated_at = now()
  where id = p_profile_id;
  insert into public.audit_logs (actor_id, action, target_table, target_id, details)
  values (
    (select auth.uid()), 'staff_status_changed', 'profiles', p_profile_id,
    jsonb_build_object('is_active', p_is_active)
  );
end;
$$;

create or replace function public.create_profile_from_invitation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invitation public.staff_invitations%rowtype;
  v_metadata jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  select * into v_invitation
  from public.staff_invitations
  where id = nullif(v_metadata ->> 'invitation_id', '')::uuid
    and lower(btrim(email)) = lower(btrim(new.email))
    and consumed_at is null
    and expires_at > now()
  for update;

  if not found then
    raise exception 'A valid staff invitation is required'
      using errcode = '42501';
  end if;
  if v_metadata ->> 'role' is distinct from v_invitation.role
    or nullif(v_metadata ->> 'full_name', '') is distinct from v_invitation.full_name
    or nullif(v_metadata ->> 'employee_id', '') is distinct from v_invitation.employee_id
    or nullif(v_metadata ->> 'department_id', '') is distinct from v_invitation.department_id::text then
    raise exception 'Signup details do not match the staff invitation'
      using errcode = '22023';
  end if;

  insert into public.profiles (
    id, full_name, email, phone, employee_id, role, department_id,
    is_active, approval_status
  )
  values (
    new.id, v_invitation.full_name, lower(new.email), v_invitation.phone,
    v_invitation.employee_id, v_invitation.role, v_invitation.department_id,
    true, 'approved'
  );

  update public.staff_invitations
  set consumed_at = now()
  where id = v_invitation.id;

  insert into public.audit_logs (actor_id, action, target_table, target_id, details)
  values (
    v_invitation.invited_by, 'staff_user_created', 'profiles', new.id,
    jsonb_build_object('role', v_invitation.role, 'email', lower(new.email))
  );

  if v_invitation.role = 'hod' then
    update public.departments
    set hod_id = new.id
    where id = v_invitation.department_id;
  end if;

  return new;
end;
$$;

drop trigger if exists create_profile_from_invitation on auth.users;
create trigger create_profile_from_invitation
  after insert on auth.users
  for each row execute function public.create_profile_from_invitation();

create or replace function public.create_attendance_session(
  p_batch_id uuid,
  p_session_date date,
  p_start_time time,
  p_duration_minutes integer,
  p_session_mode text,
  p_topic_covered text,
  p_records jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_batch public.batches%rowtype;
  v_session_id uuid;
  v_end_time time;
  v_expected integer;
begin
  select * into v_batch
  from public.batches
  where id = p_batch_id and is_active;

  if not found then
    raise exception 'Active batch not found' using errcode = 'P0002';
  end if;
  if not exists (
    select 1 from public.profiles profile
    where profile.id = v_user_id
      and profile.is_active
      and profile.approval_status = 'approved'
      and (
        (profile.role = 'teacher' and v_batch.teacher_id = v_user_id)
        or (
          profile.role = 'hod'
          and profile.department_id = v_batch.department_id
        )
      )
  ) then
    raise exception 'You are not assigned to this batch' using errcode = '42501';
  end if;
  if p_duration_minutes not between 90 and 480
    or p_session_mode not in ('regular_90m', 'extended', 'full_day')
    or p_records is null or jsonb_typeof(p_records) <> 'array' then
    raise exception 'Invalid session duration, mode, or attendance list'
      using errcode = '22023';
  end if;

  v_expected := case
    when p_session_mode = 'regular_90m' and p_duration_minutes = 90 then 90
    when p_session_mode = 'extended' and p_duration_minutes between 91 and 359 then p_duration_minutes
    when p_session_mode = 'full_day' and p_duration_minutes between 360 and 480 then p_duration_minutes
    else null
  end;
  if v_expected is null then
    raise exception 'Duration does not match the selected session mode'
      using errcode = '22023';
  end if;

  v_end_time := (p_start_time + make_interval(mins => p_duration_minutes))::time;
  if jsonb_array_length(p_records) = 0 then
    raise exception 'At least one student attendance record is required'
      using errcode = '22023';
  end if;

  insert into public.attendance_sessions (
    batch_id, teacher_id, session_date, start_time, end_time,
    duration_minutes, session_mode, topic_covered
  )
  values (
    p_batch_id, v_user_id, p_session_date, p_start_time, v_end_time,
    p_duration_minutes, p_session_mode, coalesce(p_topic_covered, '')
  )
  returning id into v_session_id;

  if exists (
    select 1
    from jsonb_to_recordset(p_records) as record(student_id uuid, status text, remarks text)
    where record.status not in ('present', 'absent', 'late', 'excused')
      or not exists (
        select 1 from public.batch_enrollments enrollment
        where enrollment.batch_id = p_batch_id
          and enrollment.student_id = record.student_id
          and enrollment.is_active
      )
  ) then
    raise exception 'Attendance contains an invalid status or non-enrolled student'
      using errcode = '22023';
  end if;
  if jsonb_array_length(p_records) <> (
    select count(distinct record.student_id)
    from jsonb_to_recordset(p_records) as record(student_id uuid, status text, remarks text)
  ) then
    raise exception 'Attendance contains duplicate student records'
      using errcode = '22023';
  end if;
  if exists (
    select 1
    from public.batch_enrollments enrollment
    where enrollment.batch_id = p_batch_id
      and enrollment.is_active
      and not exists (
        select 1
        from jsonb_to_recordset(p_records) as record(student_id uuid, status text, remarks text)
        where record.student_id = enrollment.student_id
      )
  ) then
    raise exception 'Submit one attendance record for every active batch student'
      using errcode = '22023';
  end if;

  insert into public.attendance_records (session_id, student_id, status, remarks)
  select v_session_id, record.student_id, record.status, coalesce(record.remarks, '')
  from jsonb_to_recordset(p_records) as record(student_id uuid, status text, remarks text);

  return v_session_id;
end;
$$;

create or replace function public.override_attendance_session(
  p_session_id uuid,
  p_reason text,
  p_unlock boolean default true
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.attendance_sessions%rowtype;
  v_department_id uuid;
begin
  select session.*
    into v_session
  from public.attendance_sessions session
  where session.id = p_session_id
  for update of session;

  if not found then
    raise exception 'Attendance session not found' using errcode = 'P0002';
  end if;
  select batch.department_id into v_department_id
  from public.batches batch
  where batch.id = v_session.batch_id;
  if not (
    public.has_role(array['manager']::text[])
    or (
      public.has_role(array['hod']::text[])
      and exists (
        select 1 from public.profiles profile
        where profile.id = (select auth.uid())
          and profile.department_id = v_department_id
      )
    )
  ) then
    raise exception 'Manager or department HOD access required'
      using errcode = '42501';
  end if;
  if p_unlock is null then
    raise exception 'Unlock decision is required' using errcode = '22023';
  end if;
  if nullif(btrim(p_reason), '') is null then
    raise exception 'An override reason is required' using errcode = '22023';
  end if;

  update public.attendance_sessions
  set
    is_locked = not p_unlock,
    lock_override_until = case when p_unlock then now() + interval '24 hours' else null end
  where id = p_session_id;

  insert into public.audit_logs (
    actor_id, action, target_table, target_id, details
  )
  values (
    (select auth.uid()), 'attendance_lock_override', 'attendance_sessions',
    p_session_id,
    jsonb_build_object(
      'reason', btrim(p_reason),
      'unlocked', p_unlock,
      'department_id', v_department_id
    )
  );
end;
$$;

create or replace function public.request_attendance_override(
  p_session_id uuid,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.attendance_sessions%rowtype;
  v_request_id uuid;
begin
  select * into v_session
  from public.attendance_sessions
  where id = p_session_id;
  if not found then
    raise exception 'Attendance session not found' using errcode = 'P0002';
  end if;
  if not (
    public.has_role(array['teacher']::text[])
    and exists (
      select 1 from public.batches batch
      where batch.id = v_session.batch_id
        and batch.teacher_id = (select auth.uid())
    )
  ) then
    raise exception 'Only the assigned teacher can request an override'
      using errcode = '42501';
  end if;
  if not public.is_session_effectively_locked(p_session_id) then
    raise exception 'This session is not locked' using errcode = '22023';
  end if;
  if nullif(btrim(p_reason), '') is null then
    raise exception 'An override reason is required' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.attendance_override_requests
    where session_id = p_session_id and status = 'pending'
  ) then
    raise exception 'A pending override request already exists'
      using errcode = '23505';
  end if;

  insert into public.attendance_override_requests (session_id, requested_by, reason)
  values (p_session_id, (select auth.uid()), btrim(p_reason))
  returning id into v_request_id;
  return v_request_id;
end;
$$;

create or replace function public.review_attendance_override(
  p_request_id uuid,
  p_approve boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.attendance_override_requests%rowtype;
  v_department_id uuid;
begin
  select * into v_request
  from public.attendance_override_requests
  where id = p_request_id
  for update;
  if not found or v_request.status <> 'pending' then
    raise exception 'Pending override request not found'
      using errcode = 'P0002';
  end if;
  select batch.department_id into v_department_id
  from public.attendance_sessions session
  join public.batches batch on batch.id = session.batch_id
  where session.id = v_request.session_id;
  if p_approve is null then
    raise exception 'Approval decision is required' using errcode = '22023';
  end if;
  if not (
    public.has_role(array['manager']::text[])
    or (
      public.has_role(array['hod']::text[])
      and public.can_access_department(v_department_id)
    )
  ) then
    raise exception 'Manager or department HOD access required'
      using errcode = '42501';
  end if;

  update public.attendance_override_requests
  set status = case when p_approve then 'approved' else 'rejected' end,
      reviewed_by = (select auth.uid()),
      reviewed_at = now()
  where id = p_request_id;
  if p_approve then
    update public.attendance_sessions
    set is_locked = false, lock_override_until = now() + interval '24 hours'
    where id = v_request.session_id;
  end if;
  insert into public.audit_logs (actor_id, action, target_table, target_id, details)
  values (
    (select auth.uid()), 'attendance_override_request_reviewed',
    'attendance_override_requests', p_request_id,
    jsonb_build_object(
      'approved', p_approve,
      'session_id', v_request.session_id,
      'department_id', v_department_id,
      'reason', v_request.reason
    )
  );
end;
$$;

create or replace function public.edit_attendance_records(
  p_session_id uuid,
  p_records jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.attendance_sessions%rowtype;
  v_department_id uuid;
  v_actor_role text;
  v_locked boolean;
begin
  select * into v_session
  from public.attendance_sessions
  where id = p_session_id
  for update;
  if not found then
    raise exception 'Attendance session not found' using errcode = 'P0002';
  end if;
  select batch.department_id into v_department_id
  from public.batches batch where batch.id = v_session.batch_id;
  select role into v_actor_role
  from public.profiles
  where id = (select auth.uid())
    and is_active and approval_status = 'approved';
  if v_actor_role is null or v_actor_role not in ('teacher', 'hod', 'manager') then
    raise exception 'Attendance edit access required' using errcode = '42501';
  end if;
  if v_actor_role = 'teacher' and v_session.teacher_id <> (select auth.uid()) then
    raise exception 'You are not assigned to this session' using errcode = '42501';
  end if;
  if v_actor_role = 'hod' and not public.can_access_department(v_department_id) then
    raise exception 'Department scope required' using errcode = '42501';
  end if;

  v_locked := public.is_session_effectively_locked(p_session_id);
  if v_locked and v_actor_role not in ('manager', 'hod') then
    raise exception 'This session is locked; request an override from your HOD'
      using errcode = '42501';
  end if;
  if p_records is null or jsonb_typeof(p_records) <> 'array' then
    raise exception 'Attendance records must be an array' using errcode = '22023';
  end if;
  if exists (
    select 1
    from jsonb_to_recordset(p_records) as record(student_id uuid, status text, remarks text)
    where record.status not in ('present', 'absent', 'late', 'excused')
      or not exists (
        select 1 from public.batch_enrollments enrollment
        where enrollment.batch_id = v_session.batch_id
          and enrollment.student_id = record.student_id
          and enrollment.is_active
      )
  ) then
    raise exception 'Attendance contains an invalid status or non-enrolled student'
      using errcode = '22023';
  end if;
  if jsonb_array_length(p_records) <> (
    select count(distinct record.student_id)
    from jsonb_to_recordset(p_records) as record(student_id uuid, status text, remarks text)
  ) then
    raise exception 'Attendance contains duplicate student records'
      using errcode = '22023';
  end if;
  if exists (
    select 1
    from public.batch_enrollments enrollment
    where enrollment.batch_id = v_session.batch_id
      and enrollment.is_active
      and not exists (
        select 1
        from jsonb_to_recordset(p_records) as record(student_id uuid, status text, remarks text)
        where record.student_id = enrollment.student_id
      )
  ) then
    raise exception 'Submit one attendance record for every active batch student'
      using errcode = '22023';
  end if;

  delete from public.attendance_records where session_id = p_session_id;
  insert into public.attendance_records (session_id, student_id, status, remarks)
  select p_session_id, record.student_id, record.status, coalesce(record.remarks, '')
  from jsonb_to_recordset(p_records) as record(student_id uuid, status text, remarks text);

  if v_locked then
    insert into public.audit_logs (actor_id, action, target_table, target_id, details)
    values (
      (select auth.uid()), 'locked_attendance_edited',
      'attendance_sessions', p_session_id,
      jsonb_build_object('department_id', v_department_id, 'records_changed', jsonb_array_length(p_records))
    );
  end if;
end;
$$;

create or replace view public.attendance_report_rows
with (security_invoker = true)
as
select
  record.id as record_id,
  session.id as session_id,
  session.session_date,
  session.duration_minutes,
  session.session_mode,
  session.is_locked,
  session.lock_override_until,
  session.created_at as session_created_at,
  batch.id as batch_id,
  batch.batch_name,
  batch.department_id,
  course.id as course_id,
  course.name as course_name,
  student.id as student_id,
  student.roll_number,
  student.full_name,
  record.status,
  record.remarks
from public.attendance_records record
join public.attendance_sessions session on session.id = record.session_id
join public.batches batch on batch.id = session.batch_id
join public.courses course on course.id = batch.course_id
join public.students student on student.id = record.student_id;

grant select on public.attendance_report_rows to authenticated;

create or replace function public.drop_all_policies(p_table regclass)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_policy record;
begin
  for v_policy in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = (select relname from pg_class where oid = p_table)
  loop
    execute format('drop policy %I on %s', v_policy.policyname, p_table);
  end loop;
end;
$$;

select public.drop_all_policies('public.departments'::regclass);
select public.drop_all_policies('public.students'::regclass);
select public.drop_all_policies('public.profiles'::regclass);
select public.drop_all_policies('public.courses'::regclass);
select public.drop_all_policies('public.batches'::regclass);
select public.drop_all_policies('public.batch_enrollments'::regclass);
select public.drop_all_policies('public.attendance_sessions'::regclass);
select public.drop_all_policies('public.attendance_records'::regclass);
select public.drop_all_policies('public.attendance_override_requests'::regclass);
select public.drop_all_policies('public.audit_logs'::regclass);
select public.drop_all_policies('public.staff_invitations'::regclass);
drop function public.drop_all_policies(regclass);

alter table public.departments enable row level security;
alter table public.profiles enable row level security;
alter table public.students enable row level security;
alter table public.courses enable row level security;
alter table public.batches enable row level security;
alter table public.batch_enrollments enable row level security;
alter table public.attendance_sessions enable row level security;
alter table public.attendance_records enable row level security;
alter table public.attendance_override_requests enable row level security;
alter table public.audit_logs enable row level security;
alter table public.staff_invitations enable row level security;

revoke all on public.staff_invitations from anon, authenticated;
revoke all on public.audit_logs from anon, authenticated;
revoke all on public.attendance_sessions from anon, authenticated;
revoke all on public.attendance_records from anon, authenticated;
revoke all on public.attendance_override_requests from anon, authenticated;
grant select on public.audit_logs, public.attendance_sessions,
  public.attendance_records, public.attendance_override_requests to authenticated;
grant select, insert, update on public.departments, public.students,
  public.courses, public.batches, public.batch_enrollments to authenticated;
grant select on public.profiles to authenticated;

create policy "Profiles readable in authorized scope"
  on public.profiles for select to authenticated
  using (
    id = (select auth.uid())
    or public.has_role(array['ceo', 'manager', 'admin']::text[])
    or (
      public.has_role(array['hod']::text[])
      and public.can_access_department(department_id)
    )
  );

create policy "Departments read by active staff"
  on public.departments for select to authenticated
  using (public.can_access_department(id));
create policy "Managers manage departments"
  on public.departments for all to authenticated
  using (public.has_role(array['manager']::text[]))
  with check (public.has_role(array['manager']::text[]));

create policy "Students read in authorized scope"
  on public.students for select to authenticated
  using (public.can_access_student(id));
create policy "Authorized staff add students"
  on public.students for insert to authenticated
  with check (
    public.has_role(array['manager', 'admin']::text[])
    or (
      public.has_role(array['hod']::text[])
      and public.can_access_department(department_id)
    )
  );
create policy "Authorized staff update students"
  on public.students for update to authenticated
  using (
    public.has_role(array['manager', 'admin']::text[])
    or (
      public.has_role(array['hod']::text[])
      and public.can_access_department(department_id)
    )
  )
  with check (
    public.has_role(array['manager', 'admin']::text[])
    or (
      public.has_role(array['hod']::text[])
      and public.can_access_department(department_id)
    )
  );

create policy "Courses read in department scope"
  on public.courses for select to authenticated
  using (public.can_access_course(id));
create policy "Manager and HOD manage scoped courses"
  on public.courses for all to authenticated
  using (public.can_manage_department(department_id))
  with check (public.can_manage_department(department_id));

create policy "Batches read in department scope"
  on public.batches for select to authenticated
  using (public.can_access_batch(id));
create policy "Managers manage batches"
  on public.batches for all to authenticated
  using (public.has_role(array['manager']::text[]))
  with check (public.has_role(array['manager']::text[]));

create policy "Enrollments read by authorized batch members"
  on public.batch_enrollments for select to authenticated
  using (public.can_access_batch(batch_id));
create policy "Authorized staff manage batch enrollments"
  on public.batch_enrollments for all to authenticated
  using (
    exists (
      select 1 from public.batches batch
      where batch.id = batch_id
        and (
          public.has_role(array['manager', 'admin']::text[])
          or (
            public.has_role(array['hod']::text[])
            and public.can_access_department(batch.department_id)
          )
        )
    )
  )
  with check (
    exists (
      select 1 from public.batches batch
      where batch.id = batch_id
        and (
          public.has_role(array['manager', 'admin']::text[])
          or (
            public.has_role(array['hod']::text[])
            and public.can_access_department(batch.department_id)
          )
        )
    )
  );

create policy "Sessions read in department scope"
  on public.attendance_sessions for select to authenticated
  using (
    exists (
      select 1 from public.batches batch
      where batch.id = batch_id
        and public.can_access_batch(batch.id)
    )
  );
create policy "Attendance records read in department scope"
  on public.attendance_records for select to authenticated
  using (
    exists (
      select 1
      from public.attendance_sessions session
      join public.batches batch on batch.id = session.batch_id
      where session.id = session_id
        and public.can_access_batch(batch.id)
    )
  );

create policy "Audit logs read by CEO and Manager"
  on public.audit_logs for select to authenticated
  using (public.has_role(array['ceo', 'manager']::text[]));

create policy "Override requests read by requestor or approver"
  on public.attendance_override_requests for select to authenticated
  using (
    requested_by = (select auth.uid())
    or exists (
      select 1
      from public.attendance_sessions session
      join public.batches batch on batch.id = session.batch_id
      where session.id = session_id
        and (
          public.has_role(array['manager']::text[])
          or (
            public.has_role(array['hod']::text[])
            and public.can_access_department(batch.department_id)
          )
        )
    )
  );

revoke all on function public.create_staff_invitation(
  text, text, text, text, text, uuid
) from public, anon, authenticated;
grant execute on function public.create_staff_invitation(
  text, text, text, text, text, uuid
) to authenticated;
revoke all on function public.cancel_staff_invitation(uuid)
  from public, anon, authenticated;
grant execute on function public.cancel_staff_invitation(uuid) to authenticated;
revoke all on function public.set_profile_active(uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.set_profile_active(uuid, boolean) to authenticated;
revoke all on function public.create_attendance_session(
  uuid, date, time, integer, text, text, jsonb
) from public, anon, authenticated;
grant execute on function public.create_attendance_session(
  uuid, date, time, integer, text, text, jsonb
) to authenticated;
revoke all on function public.override_attendance_session(uuid, text, boolean)
  from public, anon, authenticated;
grant execute on function public.override_attendance_session(uuid, text, boolean)
  to authenticated;
revoke all on function public.request_attendance_override(uuid, text)
  from public, anon, authenticated;
grant execute on function public.request_attendance_override(uuid, text) to authenticated;
revoke all on function public.review_attendance_override(uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.review_attendance_override(uuid, boolean) to authenticated;
revoke all on function public.edit_attendance_records(uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.edit_attendance_records(uuid, jsonb) to authenticated;

revoke all on function public.has_role(text[]), public.can_access_department(uuid),
  public.can_access_batch(uuid), public.can_access_course(uuid),
  public.can_access_student(uuid), public.can_manage_department(uuid),
  public.is_session_effectively_locked(uuid)
  from public, anon;
grant execute on function public.has_role(text[]), public.can_access_department(uuid),
  public.can_access_batch(uuid), public.can_access_course(uuid),
  public.can_access_student(uuid), public.can_manage_department(uuid),
  public.is_session_effectively_locked(uuid)
  to authenticated;

commit;
