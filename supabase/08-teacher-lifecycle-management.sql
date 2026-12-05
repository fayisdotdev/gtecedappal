-- Allow admins to activate a declined teacher without a new signup request.
-- Run after 05-departments-and-student-enrollments.sql.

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
    select 1
    from public.admins
    where user_id = (select auth.uid())
  ) then
    raise exception 'Administrator access required'
      using errcode = '42501';
  end if;

  if p_status is null or p_status not in ('pending', 'approved', 'rejected') then
    raise exception 'Invalid teacher status'
      using errcode = '22023';
  end if;

  if p_status = 'approved'
    and not exists (
      select 1
      from public.teacher_signup_requests as teachers
      join public.departments as departments
        on departments.id = teachers.department_id
      where teachers.user_id = p_user_id
        and departments.is_active
    ) then
    raise exception 'Assign the teacher to an active department before activation'
      using errcode = '22023';
  end if;

  update public.teacher_signup_requests
  set
    status = p_status,
    is_active = case when p_status = 'approved' then true else is_active end,
    reviewed_at = now(),
    reviewed_by = (select auth.uid())
  where user_id = p_user_id;

  if not found then
    raise exception 'Teacher account not found'
      using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.admin_set_teacher_status(uuid, text)
  from public, anon, authenticated;
grant execute on function public.admin_set_teacher_status(uuid, text)
  to authenticated;
