-- 01 - Create teacher-owned student and daily attendance tables.
-- Run this first in the Supabase SQL Editor.

create table public.students (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null default auth.uid()
    references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  course text not null check (char_length(btrim(course)) between 1 and 80),
  batch_time time not null,
  created_at timestamptz not null default now(),
  constraint students_id_teacher_id_key unique (id, teacher_id)
);

create index students_teacher_name_idx
  on public.students (teacher_id, name);

create table public.attendance (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null default auth.uid()
    references auth.users (id) on delete cascade,
  student_id uuid not null,
  attendance_date date not null,
  status text not null check (status in ('present', 'absent')),
  is_late boolean not null default false,
  arrival_time time,
  created_at timestamptz not null default now(),
  constraint attendance_student_teacher_fk
    foreign key (student_id, teacher_id)
    references public.students (id, teacher_id)
    on delete cascade,
  constraint attendance_absent_has_no_arrival_time
    check (status = 'present' or arrival_time is null),
  constraint attendance_late_only_when_present
    check (status = 'present' or is_late = false),
  constraint attendance_student_date_key
    unique (student_id, attendance_date)
);

create index attendance_teacher_date_idx
  on public.attendance (teacher_id, attendance_date);
