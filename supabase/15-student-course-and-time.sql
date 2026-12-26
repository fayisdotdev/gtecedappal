-- Add course and class time details to existing student lists.
-- Run after 14-simple-attendance-platform.sql.

alter table public.class_students
  add column if not exists course text;

alter table public.class_students
  add column if not exists class_time time;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'class_students_course_length'
      and conrelid = 'public.class_students'::regclass
  ) then
    alter table public.class_students
      add constraint class_students_course_length
      check (course is null or char_length(btrim(course)) between 1 and 80);
  end if;
end
$$;
