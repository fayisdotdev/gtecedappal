-- Limit attendance audit history to main admins and assigned department heads.
-- Run after 12-subject-wise-attendance.sql.

begin;

create table if not exists public.department_heads (
  user_id uuid primary key
    references public.teacher_signup_requests(user_id) on delete cascade,
  department_id uuid not null
    references public.departments(id) on delete restrict,
  assigned_by uuid references auth.users(id) on delete set null,
  assigned_at timestamptz not null default now()
);

create index if not exists department_heads_department_idx
  on public.department_heads (department_id);

alter table public.department_heads enable row level security;
revoke all on public.department_heads from anon, authenticated;
grant select on public.department_heads to authenticated;

drop policy if exists "Admins read all department heads"
  on public.department_heads;
create policy "Admins read all department heads"
  on public.department_heads
  for select
  to authenticated
  using (
    exists (
      select 1 from public.admins
      where user_id = (select auth.uid())
    )
  );

drop policy if exists "Teachers read their department head assignment"
  on public.department_heads;
create policy "Teachers read their department head assignment"
  on public.department_heads
  for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Approved teachers read department attendance audit"
  on public.attendance_audit;
drop policy if exists "Department heads read department attendance audit"
  on public.attendance_audit;
create policy "Department heads read department attendance audit"
  on public.attendance_audit
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.department_heads as heads
      join public.teacher_signup_requests as teachers
        on teachers.user_id = heads.user_id
      where heads.user_id = (select auth.uid())
        and heads.department_id = attendance_audit.department_id
        and teachers.department_id = heads.department_id
        and teachers.status = 'approved'
        and teachers.is_active
    )
  );

create or replace function public.admin_assign_department_head(
  p_department_id uuid,
  p_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing_department_id uuid;
  v_head_count bigint;
begin
  if not exists (
    select 1 from public.admins where user_id = (select auth.uid())
  ) then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;

  perform 1
  from public.departments
  where id = p_department_id
    and is_active
  for update;

  if not found then
    raise exception 'Choose an active department' using errcode = '22023';
  end if;

  if not exists (
    select 1
    from public.teacher_signup_requests
    where user_id = p_user_id
      and department_id = p_department_id
      and status = 'approved'
      and is_active
  ) then
    raise exception 'Choose an active approved teacher in this department'
      using errcode = '22023';
  end if;

  select heads.department_id
    into v_existing_department_id
  from public.department_heads as heads
  where heads.user_id = p_user_id;

  if found then
    if v_existing_department_id = p_department_id then
      return;
    end if;
    raise exception 'This teacher is already a department head elsewhere'
      using errcode = '23505';
  end if;

  select count(*)
    into v_head_count
  from public.department_heads as heads
  where heads.department_id = p_department_id;

  if v_head_count >= 2 then
    raise exception 'A department can have no more than two heads'
      using errcode = '23514';
  end if;

  insert into public.department_heads (
    user_id,
    department_id,
    assigned_by
  )
  values (
    p_user_id,
    p_department_id,
    (select auth.uid())
  );
end;
$$;

revoke all on function public.admin_assign_department_head(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.admin_assign_department_head(uuid, uuid)
  to authenticated;

create or replace function public.admin_remove_department_head(
  p_department_id uuid,
  p_user_id uuid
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

  delete from public.department_heads
  where department_id = p_department_id
    and user_id = p_user_id;
end;
$$;

revoke all on function public.admin_remove_department_head(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.admin_remove_department_head(uuid, uuid)
  to authenticated;

create or replace function public.clear_moved_department_head()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.department_id is distinct from old.department_id
    or new.status is distinct from 'approved'
    or not new.is_active then
    delete from public.department_heads
    where user_id = new.user_id;
  end if;
  return new;
end;
$$;

revoke all on function public.clear_moved_department_head()
  from public, anon, authenticated;

drop trigger if exists clear_moved_department_head
  on public.teacher_signup_requests;
create trigger clear_moved_department_head
  after update of department_id, status, is_active
  on public.teacher_signup_requests
  for each row
  execute function public.clear_moved_department_head();

commit;
