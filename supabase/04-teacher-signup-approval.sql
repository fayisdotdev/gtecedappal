-- Teacher signup requests and administrator approval.
-- Run after 01-attendance-tables.sql, 02-teacher-only-row-security.sql,
-- and 03-optional-late-arrival.sql.

create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.admins enable row level security;
revoke all on public.admins from anon, authenticated;
grant select on public.admins to authenticated;

drop policy if exists "Admins can read their own role" on public.admins;
create policy "Admins can read their own role"
  on public.admins
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create table if not exists public.teacher_signup_requests (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  mobile_number text not null default '',
  subject text not null default '',
  department text not null default '',
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.admins (user_id) on delete set null,
  constraint teacher_signup_mobile_length
    check (char_length(mobile_number) <= 32),
  constraint teacher_signup_subject_length
    check (char_length(subject) <= 100),
  constraint teacher_signup_department_length
    check (char_length(department) <= 100)
);

alter table public.teacher_signup_requests enable row level security;
revoke all on public.teacher_signup_requests from anon, authenticated;
grant select on public.teacher_signup_requests to authenticated;

drop policy if exists "Users and admins can read signup requests"
  on public.teacher_signup_requests;
create policy "Users and admins can read signup requests"
  on public.teacher_signup_requests
  for select
  to authenticated
  using (
    (select auth.uid()) = user_id
    or exists (
      select 1
      from public.admins
      where user_id = (select auth.uid())
    )
  );

create or replace function public.create_teacher_signup_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.raw_user_meta_data ->> 'account_type' = 'teacher' then
    insert into public.teacher_signup_requests (
      user_id,
      email,
      mobile_number,
      subject,
      department
    )
    values (
      new.id,
      new.email,
      coalesce(new.raw_user_meta_data ->> 'mobile_number', ''),
      coalesce(new.raw_user_meta_data ->> 'subject', ''),
      coalesce(new.raw_user_meta_data ->> 'department', '')
    )
    on conflict (user_id) do nothing;
  end if;
  return new;
end;
$$;

revoke all on function public.create_teacher_signup_request()
  from public, anon, authenticated;

drop trigger if exists create_teacher_signup_request
  on auth.users;
create trigger create_teacher_signup_request
  after insert on auth.users
  for each row
  execute function public.create_teacher_signup_request();

-- Existing accounts remain approved; new teacher signups are pending.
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
  id,
  email,
  coalesce(raw_user_meta_data ->> 'mobile_number', ''),
  coalesce(raw_user_meta_data ->> 'subject', ''),
  coalesce(raw_user_meta_data ->> 'department', ''),
  'approved',
  now()
from auth.users
where email is not null
  and coalesce(raw_user_meta_data ->> 'account_type', '') <> 'teacher'
on conflict (user_id) do nothing;

create or replace function public.review_teacher_signup(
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
    select 1
    from public.admins
    where user_id = (select auth.uid())
  ) then
    raise exception 'Administrator access required'
      using errcode = '42501';
  end if;

  if p_status is null or p_status not in ('approved', 'rejected') then
    raise exception 'Status must be approved or rejected'
      using errcode = '22023';
  end if;

  update public.teacher_signup_requests
  set
    status = p_status,
    reviewed_at = now(),
    reviewed_by = (select auth.uid())
  where user_id = p_user_id
    and status = 'pending';

  if not found then
    raise exception 'Pending teacher request not found'
      using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.review_teacher_signup(uuid, text)
  from public, anon, authenticated;
grant execute on function public.review_teacher_signup(uuid, text)
  to authenticated;

drop policy if exists "Teachers manage their own students" on public.students;
create policy "Approved teachers manage their own students"
  on public.students
  for all
  to authenticated
  using (
    (select auth.uid()) = teacher_id
    and exists (
      select 1
      from public.teacher_signup_requests
      where user_id = (select auth.uid())
        and status = 'approved'
    )
  )
  with check (
    (select auth.uid()) = teacher_id
    and exists (
      select 1
      from public.teacher_signup_requests
      where user_id = (select auth.uid())
        and status = 'approved'
    )
  );

drop policy if exists "Teachers manage their own attendance"
  on public.attendance;
create policy "Approved teachers manage their own attendance"
  on public.attendance
  for all
  to authenticated
  using (
    (select auth.uid()) = teacher_id
    and exists (
      select 1
      from public.teacher_signup_requests
      where user_id = (select auth.uid())
        and status = 'approved'
    )
  )
  with check (
    (select auth.uid()) = teacher_id
    and exists (
      select 1
      from public.teacher_signup_requests
      where user_id = (select auth.uid())
        and status = 'approved'
    )
  );
