-- Add a separate class end time without changing existing student records.
-- Run after 15-student-course-and-time.sql.

alter table public.class_students
  add column if not exists class_end_time time;
