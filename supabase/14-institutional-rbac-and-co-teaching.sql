-- Additive RBAC and co-teaching upgrade.
-- Apply after schema.sql. This preserves legacy attendance and batches.teacher_id.

begin;

create table if not exists public.batch_teacher_assignments (
  batch_id uuid not null references public.batches (id) on delete cascade,
  teacher_id uuid not null references public.profiles (id) on delete cascade,
  is_primary boolean not null default false,
  assigned_by uuid references public.profiles (id) on delete set null,
  assigned_at timestamptz not null default now(),
  primary key (batch_id, teacher_id)
);

create or replace function public.validate_batch_enrollment_department()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1
    from public.students student
    join public.batches batch on batch.id = new.batch_id
    where student.id = new.student_id
      and student.department_id is not null
      and student.department_id is distinct from batch.department_id
  ) then
    raise exception 'Student and batch must belong to the same department'
      using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists validate_batch_enrollment_department
  on public.batch_enrollments;
create trigger validate_batch_enrollment_department
  before insert or update of batch_id, student_id
  on public.batch_enrollments
  for each row execute function public.validate_batch_enrollment_department();

create unique index if not exists batch_teacher_one_primary_uidx
  on public.batch_teacher_assignments (batch_id)
  where is_primary;

insert into public.batch_teacher_assignments (
  batch_id, teacher_id, is_primary
)
select batch.id, batch.teacher_id, true
from public.batches batch
join public.profiles teacher
  on teacher.id = batch.teacher_id
  and teacher.role in ('teacher', 'hod')
  and teacher.department_id = batch.department_id
  and teacher.is_active
  and teacher.approval_status = 'approved'
where batch.teacher_id is not null
on conflict (batch_id, teacher_id) do update
set is_primary = true;

create or replace function public.validate_batch_teacher_assignment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from public.batches batch
    join public.profiles teacher on teacher.id = new.teacher_id
    where batch.id = new.batch_id
      and teacher.role in ('teacher', 'hod')
      and teacher.department_id = batch.department_id
      and teacher.is_active
      and teacher.approval_status = 'approved'
  ) then
    raise exception 'Assign an active teacher in the batch department'
      using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists validate_batch_teacher_assignment
  on public.batch_teacher_assignments;
create trigger validate_batch_teacher_assignment
  before insert or update of batch_id, teacher_id
  on public.batch_teacher_assignments
  for each row execute function public.validate_batch_teacher_assignment();

create or replace function public.is_batch_teacher(
  p_batch_id uuid,
  p_teacher_id uuid default auth.uid()
)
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
        batch.teacher_id = p_teacher_id
        or exists (
          select 1
          from public.batch_teacher_assignments assignment
          where assignment.batch_id = batch.id
            and assignment.teacher_id = p_teacher_id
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
    select 1 from public.batches batch
    where batch.id = p_batch_id
      and (
        public.has_role(array['ceo', 'manager', 'admin']::text[])
        or (
          public.has_role(array['hod']::text[])
          and public.can_access_department(batch.department_id)
        )
        or (
          public.has_role(array['teacher']::text[])
          and public.is_batch_teacher(batch.id, (select auth.uid()))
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
    select 1 from public.courses course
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
              and public.is_batch_teacher(batch.id, (select auth.uid()))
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
        select 1 from public.students student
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
          (
            public.has_role(array['hod']::text[])
            and public.can_access_department(batch.department_id)
          )
          or (
            public.has_role(array['teacher']::text[])
            and public.is_batch_teacher(batch.id, (select auth.uid()))
          )
        )
    );
$$;

create or replace function public.can_manage_staff(
  p_target_role text,
  p_target_department_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles actor
    where actor.id = (select auth.uid())
      and actor.is_active
      and actor.approval_status = 'approved'
      and (
        (actor.role = 'ceo' and p_target_role in ('manager', 'admin', 'hod'))
        or (actor.role = 'manager' and p_target_role in ('admin', 'hod', 'teacher'))
        or (actor.role = 'admin' and p_target_role in ('hod', 'teacher'))
        or (
          actor.role = 'hod'
          and p_target_role = 'teacher'
          and actor.department_id = p_target_department_id
        )
      )
  );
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
  v_actor_id uuid := (select auth.uid());
  v_invitation_id uuid;
begin
  if p_role is null or p_role not in ('manager', 'admin', 'hod', 'teacher') then
    raise exception 'Choose a supported staff role' using errcode = '22023';
  end if;
  if not public.can_manage_staff(p_role, p_department_id) then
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
    nullif(btrim(p_employee_id), ''), p_role, p_department_id, v_actor_id
  )
  returning id into v_invitation_id;
  return v_invitation_id;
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
  v_target public.profiles%rowtype;
begin
  if p_is_active is null or p_profile_id = (select auth.uid()) then
    raise exception 'Invalid account status change' using errcode = '22023';
  end if;
  select * into v_target
  from public.profiles
  where id = p_profile_id
  for update;
  if not found then
    raise exception 'Staff profile not found' using errcode = 'P0002';
  end if;
  if not public.can_manage_staff(v_target.role, v_target.department_id) then
    raise exception 'You cannot change this account status'
      using errcode = '42501';
  end if;

  update public.profiles
  set is_active = p_is_active, updated_at = now()
  where id = p_profile_id;
  insert into public.audit_logs (actor_id, action, target_table, target_id, details)
  values (
    (select auth.uid()), 'staff_status_changed', 'profiles', p_profile_id,
    jsonb_build_object('is_active', p_is_active, 'role', v_target.role)
  );
end;
$$;

create or replace function public.update_staff_profile(
  p_profile_id uuid,
  p_full_name text,
  p_phone text,
  p_employee_id text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_target public.profiles%rowtype;
begin
  if nullif(btrim(p_full_name), '') is null
    or char_length(btrim(p_full_name)) > 120 then
    raise exception 'Enter a valid full name' using errcode = '22023';
  end if;
  select * into v_target
  from public.profiles
  where id = p_profile_id
  for update;
  if not found then
    raise exception 'Staff profile not found' using errcode = 'P0002';
  end if;
  if not public.can_manage_staff(v_target.role, v_target.department_id) then
    raise exception 'You cannot edit this staff profile'
      using errcode = '42501';
  end if;

  update public.profiles
  set full_name = btrim(p_full_name),
      phone = coalesce(btrim(p_phone), ''),
      employee_id = nullif(btrim(p_employee_id), ''),
      updated_at = now()
  where id = p_profile_id;
  insert into public.audit_logs (actor_id, action, target_table, target_id, details)
  values (
    (select auth.uid()), 'staff_profile_updated', 'profiles', p_profile_id,
    jsonb_build_object('role', v_target.role)
  );
end;
$$;

create or replace function public.create_student_for_batch(
  p_batch_id uuid,
  p_roll_number text,
  p_full_name text,
  p_email text default '',
  p_parent_phone text default ''
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor public.profiles%rowtype;
  v_batch public.batches%rowtype;
  v_student_id uuid;
begin
  select * into v_actor
  from public.profiles
  where id = (select auth.uid())
    and is_active and approval_status = 'approved';
  if not found or v_actor.role <> 'teacher' then
    raise exception 'Active teacher account required' using errcode = '42501';
  end if;
  select * into v_batch
  from public.batches
  where id = p_batch_id and is_active;
  if not found or not public.is_batch_teacher(p_batch_id, v_actor.id) then
    raise exception 'You are not assigned to this active batch'
      using errcode = '42501';
  end if;
  if v_actor.department_id is distinct from v_batch.department_id then
    raise exception 'Student batch must be in your department'
      using errcode = '42501';
  end if;
  if nullif(btrim(p_roll_number), '') is null
    or nullif(btrim(p_full_name), '') is null then
    raise exception 'Roll number and full name are required'
      using errcode = '22023';
  end if;

  insert into public.students (
    roll_number, full_name, department_id, email, parent_phone
  )
  values (
    btrim(p_roll_number), btrim(p_full_name), v_batch.department_id,
    coalesce(btrim(p_email), ''), coalesce(btrim(p_parent_phone), '')
  )
  returning id into v_student_id;

  insert into public.batch_enrollments (batch_id, student_id)
  values (p_batch_id, v_student_id);
  return v_student_id;
end;
$$;

create or replace function public.set_batch_teachers(
  p_batch_id uuid,
  p_teacher_ids uuid[],
  p_primary_teacher_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_batch public.batches%rowtype;
  v_actor public.profiles%rowtype;
  v_distinct_count integer;
begin
  select * into v_actor
  from public.profiles
  where id = (select auth.uid())
    and is_active and approval_status = 'approved';
  if not found or v_actor.role not in ('manager', 'admin', 'hod') then
    raise exception 'Manager, Admin, or HOD access required'
      using errcode = '42501';
  end if;
  select * into v_batch
  from public.batches
  where id = p_batch_id
  for update;
  if not found then
    raise exception 'Batch not found' using errcode = 'P0002';
  end if;
  if v_actor.role = 'hod'
    and v_actor.department_id is distinct from v_batch.department_id then
    raise exception 'Department scope required' using errcode = '42501';
  end if;
  if p_teacher_ids is null or cardinality(p_teacher_ids) = 0
    or p_primary_teacher_id is null
    or not (p_primary_teacher_id = any (p_teacher_ids)) then
    raise exception 'Choose at least one teacher and a primary teacher'
      using errcode = '22023';
  end if;
  select count(distinct selected.teacher_id) into v_distinct_count
  from unnest(p_teacher_ids) as selected(teacher_id);
  if v_distinct_count <> cardinality(p_teacher_ids)
    or exists (
      select 1
      from unnest(p_teacher_ids) as selected(teacher_id)
      left join public.profiles teacher on teacher.id = selected.teacher_id
      where teacher.id is null
        or teacher.role not in ('teacher', 'hod')
        or teacher.department_id is distinct from v_batch.department_id
        or not teacher.is_active
        or teacher.approval_status <> 'approved'
    ) then
    raise exception 'All assigned teachers must be active in the batch department'
      using errcode = '22023';
  end if;

  update public.batches
  set teacher_id = p_primary_teacher_id
  where id = p_batch_id;
  delete from public.batch_teacher_assignments
  where batch_id = p_batch_id;
  insert into public.batch_teacher_assignments (
    batch_id, teacher_id, is_primary, assigned_by
  )
  select p_batch_id, selected.teacher_id,
         selected.teacher_id = p_primary_teacher_id, v_actor.id
  from unnest(p_teacher_ids) as selected(teacher_id);
end;
$$;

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
  v_profile public.profiles%rowtype;
  v_batch public.batches%rowtype;
  v_session_id uuid;
  v_end_time time;
  v_expected integer;
begin
  select * into v_profile
  from public.profiles
  where id = v_user_id and is_active and approval_status = 'approved';
  if not found or v_profile.role not in ('teacher', 'hod') then
    raise exception 'Active teacher or HOD account required'
      using errcode = '42501';
  end if;
  select * into v_batch
  from public.batches
  where id = p_batch_id and is_active;
  if not found then
    raise exception 'Active batch not found' using errcode = 'P0002';
  end if;
  if (v_profile.role = 'teacher'
      and not public.is_batch_teacher(p_batch_id, v_user_id))
    or (v_profile.role = 'hod'
      and v_profile.department_id is distinct from v_batch.department_id) then
    raise exception 'You are not authorized for this batch'
      using errcode = '42501';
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
  if p_start_time is null or p_session_date is null then
    raise exception 'Session date and start time are required'
      using errcode = '22023';
  end if;
  v_end_time := (p_start_time + make_interval(mins => p_duration_minutes))::time;
  if jsonb_array_length(p_records) = 0 then
    raise exception 'At least one student attendance record is required'
      using errcode = '22023';
  end if;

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
  ) or jsonb_array_length(p_records) <> (
    select count(distinct record.student_id)
    from jsonb_to_recordset(p_records) as record(student_id uuid, status text, remarks text)
  ) or exists (
    select 1 from public.batch_enrollments enrollment
    where enrollment.batch_id = p_batch_id
      and enrollment.is_active
      and not exists (
        select 1 from jsonb_to_recordset(p_records) as record(student_id uuid, status text, remarks text)
        where record.student_id = enrollment.student_id
      )
  ) then
    raise exception 'Attendance must contain one valid record per active enrolled student'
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

  insert into public.attendance_records (session_id, student_id, status, remarks)
  select v_session_id, record.student_id, record.status, coalesce(record.remarks, '')
  from jsonb_to_recordset(p_records) as record(student_id uuid, status text, remarks text);
  return v_session_id;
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
  v_actor public.profiles%rowtype;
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
  select * into v_actor
  from public.profiles
  where id = (select auth.uid())
    and is_active and approval_status = 'approved';
  if not found or v_actor.role not in ('teacher', 'hod', 'manager') then
    raise exception 'Attendance edit access required' using errcode = '42501';
  end if;
  if (v_actor.role = 'teacher'
      and not public.is_batch_teacher(v_session.batch_id, v_actor.id))
    or (v_actor.role = 'hod'
      and not public.can_access_department(v_department_id))
    or (v_actor.role = 'manager'
      and not public.has_role(array['manager']::text[])) then
    raise exception 'You are not authorized to edit this session'
      using errcode = '42501';
  end if;

  v_locked := public.is_session_effectively_locked(p_session_id);
  if v_locked and v_actor.role not in ('manager', 'hod') then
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
  ) or jsonb_array_length(p_records) <> (
    select count(distinct record.student_id)
    from jsonb_to_recordset(p_records) as record(student_id uuid, status text, remarks text)
  ) or exists (
    select 1 from public.batch_enrollments enrollment
    where enrollment.batch_id = v_session.batch_id
      and enrollment.is_active
      and not exists (
        select 1 from jsonb_to_recordset(p_records) as record(student_id uuid, status text, remarks text)
        where record.student_id = enrollment.student_id
      )
  ) then
    raise exception 'Attendance must contain one valid record per active enrolled student'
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
    and public.is_batch_teacher(v_session.batch_id, (select auth.uid()))
  ) then
    raise exception 'Only an assigned teacher can request an override'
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

drop policy if exists "Profiles readable in authorized scope" on public.profiles;
create policy "Profiles readable by management scope"
  on public.profiles for select to authenticated
  using (
    id = (select auth.uid())
    or (
      public.has_role(array['ceo']::text[])
      and role in ('manager', 'admin', 'hod')
    )
    or (
      public.has_role(array['manager']::text[])
      and role in ('admin', 'hod', 'teacher')
    )
    or (
      public.has_role(array['admin']::text[])
      and role in ('hod', 'teacher')
    )
    or (
      public.has_role(array['hod']::text[])
      and role = 'teacher'
      and public.can_access_department(department_id)
    )
  );

drop policy if exists "Students read in authorized scope" on public.students;
create policy "Students read in authorized scope"
  on public.students for select to authenticated
  using (public.can_access_student(id));

drop policy if exists "Authorized staff update students" on public.students;
create policy "Authorized scoped student updates"
  on public.students for update to authenticated
  using (
    public.has_role(array['manager', 'admin']::text[])
    or (
      public.has_role(array['hod']::text[])
      and public.can_access_student(id)
    )
    or (
      public.has_role(array['teacher']::text[])
      and public.can_access_student(id)
      and exists (
        select 1 from public.profiles teacher
        where teacher.id = (select auth.uid())
          and teacher.department_id = students.department_id
      )
    )
  )
  with check (
    public.has_role(array['manager', 'admin']::text[])
    or (
      public.has_role(array['hod']::text[])
      and public.can_access_student(id)
    )
    or (
      public.has_role(array['teacher']::text[])
      and exists (
        select 1 from public.profiles teacher
        where teacher.id = (select auth.uid())
          and teacher.department_id = students.department_id
          and teacher.is_active
          and teacher.approval_status = 'approved'
      )
      and public.can_access_student(id)
    )
  );

revoke update on public.students from authenticated;
grant update (roll_number, full_name, email, parent_phone, is_active)
  on public.students to authenticated;

create policy "Read teacher assignments in accessible batches"
  on public.batch_teacher_assignments for select to authenticated
  using (public.can_access_batch(batch_id));

alter table public.batch_teacher_assignments enable row level security;
revoke all on public.batch_teacher_assignments from anon, authenticated;
grant select on public.batch_teacher_assignments to authenticated;

revoke all on function public.create_staff_invitation(text, text, text, text, text, uuid)
  from public, anon, authenticated;
grant execute on function public.create_staff_invitation(text, text, text, text, text, uuid)
  to authenticated;
revoke all on function public.set_profile_active(uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.set_profile_active(uuid, boolean)
  to authenticated;
revoke all on function public.update_staff_profile(uuid, text, text, text)
  from public, anon, authenticated;
grant execute on function public.update_staff_profile(uuid, text, text, text)
  to authenticated;
revoke all on function public.create_student_for_batch(uuid, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.create_student_for_batch(uuid, text, text, text, text)
  to authenticated;
revoke all on function public.set_batch_teachers(uuid, uuid[], uuid)
  from public, anon, authenticated;
grant execute on function public.set_batch_teachers(uuid, uuid[], uuid)
  to authenticated;
revoke all on function public.is_batch_teacher(uuid, uuid),
  public.can_manage_staff(text, uuid)
  from public, anon;
grant execute on function public.is_batch_teacher(uuid, uuid),
  public.can_manage_staff(text, uuid)
  to authenticated;

commit;
