-- Add optional student contact and notes fields without changing existing rows.
-- Run after 16-student-class-end-time.sql.

alter table public.class_students
  add column if not exists phone text;

alter table public.class_students
  add column if not exists details text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'class_students_phone_length'
      and conrelid = 'public.class_students'::regclass
  ) then
    alter table public.class_students
      add constraint class_students_phone_length
      check (phone is null or char_length(btrim(phone)) between 1 and 32);
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'class_students_details_length'
      and conrelid = 'public.class_students'::regclass
  ) then
    alter table public.class_students
      add constraint class_students_details_length
      check (details is null or char_length(details) <= 500);
  end if;
end
$$;
