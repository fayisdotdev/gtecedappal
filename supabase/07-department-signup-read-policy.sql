-- Allow teacher signup to list active departments without querying admins.
-- Run after 05-departments-and-student-enrollments.sql.

begin;

grant select on public.departments to anon, authenticated;

drop policy if exists "Anyone can read active departments"
  on public.departments;
create policy "Anyone can read active departments"
  on public.departments
  for select
  to anon, authenticated
  using (is_active);

commit;
