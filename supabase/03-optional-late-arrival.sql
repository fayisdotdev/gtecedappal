-- 03 - Add optional late marking to existing attendance tables.
-- Run this after 01-attendance-tables.sql and 02-teacher-only-row-security.sql.
-- Safe to run if is_late was already created by the updated 01 script.

alter table public.attendance
  add column if not exists is_late boolean not null default false;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'attendance_late_only_when_present'
      and conrelid = 'public.attendance'::regclass
  ) then
    alter table public.attendance
      add constraint attendance_late_only_when_present
      check (status = 'present' or is_late = false);
  end if;
end
$$;
