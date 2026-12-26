-- Standalone tables for the simple signup, student list, and attendance app.
-- Run this migration once in the Supabase SQL Editor.

create table if not exists public.class_students (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null default auth.uid()
    references auth.users (id) on delete cascade,
  name text not null
    check (char_length(btrim(name)) between 1 and 80),
  course text,
  class_time time,
  class_end_time time,
  phone text,
  details text,
  created_at timestamptz not null default now(),
  constraint class_students_course_length
    check (course is null or char_length(btrim(course)) between 1 and 80),
  constraint class_students_phone_length
    check (phone is null or char_length(btrim(phone)) between 1 and 32),
  constraint class_students_details_length
    check (details is null or char_length(details) <= 500),
  constraint class_students_id_teacher_id_key unique (id, teacher_id)
);

create index if not exists class_students_teacher_name_idx
  on public.class_students (teacher_id, name);

create table if not exists public.class_attendance (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null default auth.uid()
    references auth.users (id) on delete cascade,
  student_id uuid not null,
  attendance_date date not null,
  status text not null check (status in ('present', 'absent')),
  created_at timestamptz not null default now(),
  constraint class_attendance_student_teacher_fk
    foreign key (student_id, teacher_id)
    references public.class_students (id, teacher_id)
    on delete cascade,
  constraint class_attendance_student_date_key
    unique (student_id, attendance_date)
);

create index if not exists class_attendance_teacher_date_idx
  on public.class_attendance (teacher_id, attendance_date);

alter table public.class_students enable row level security;
alter table public.class_attendance enable row level security;

revoke all on public.class_students, public.class_attendance
  from anon, authenticated;
grant select, insert, update, delete
  on public.class_students, public.class_attendance
  to authenticated;

drop policy if exists "Users manage their own class students"
  on public.class_students;
create policy "Users manage their own class students"
  on public.class_students
  for all
  to authenticated
  using ((select auth.uid()) = teacher_id)
  with check ((select auth.uid()) = teacher_id);

drop policy if exists "Users manage their own class attendance"
  on public.class_attendance;
create policy "Users manage their own class attendance"
  on public.class_attendance
  for all
  to authenticated
  using ((select auth.uid()) = teacher_id)
  with check ((select auth.uid()) = teacher_id);
