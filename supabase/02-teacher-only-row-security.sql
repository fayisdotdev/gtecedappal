-- 02 - Restrict all student and attendance records to their owning teacher.
-- Run this after 01-attendance-tables.sql.

alter table public.students enable row level security;
alter table public.attendance enable row level security;

grant select, insert, update, delete
  on public.students, public.attendance
  to authenticated;

drop policy if exists "Teachers manage their own students"
  on public.students;
create policy "Teachers manage their own students"
  on public.students
  for all
  to authenticated
  using ((select auth.uid()) = teacher_id)
  with check ((select auth.uid()) = teacher_id);

drop policy if exists "Teachers manage their own attendance"
  on public.attendance;
create policy "Teachers manage their own attendance"
  on public.attendance
  for all
  to authenticated
  using ((select auth.uid()) = teacher_id)
  with check ((select auth.uid()) = teacher_id);
