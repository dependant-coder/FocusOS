-- 0014_courses.sql  (P4-4 courses, timetable, exams)
-- Run this ONCE in Supabase Dashboard -> SQL Editor (it has not been applied yet).

-- ===== courses =====
create table if not exists public.courses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  name text not null check (char_length(btrim(name)) between 1 and 100),
  code text check (code is null or char_length(btrim(code)) between 1 and 20),
  color text not null default '#6366f1' check (color ~ '^#[0-9a-fA-F]{6}$'),
  instructor text check (instructor is null or char_length(instructor) <= 100),
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  -- lets child tables prove "same owner" with a composite foreign key
  constraint courses_user_id_id_key unique (user_id, id)
);
-- One ACTIVE course per code per user (case-insensitive) so #cs101 maps to exactly one course
create unique index if not exists courses_user_code_active_uidx
  on public.courses (user_id, upper(code)) where code is not null and not archived;
create index if not exists courses_user_idx on public.courses (user_id, archived);

-- ===== timetable_slots =====
create table if not exists public.timetable_slots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  course_id uuid not null,
  weekday smallint not null check (weekday between 0 and 6),      -- 0 = Sunday (same as JS getDay())
  start_time time not null,
  end_time time not null,
  location text check (location is null or char_length(location) <= 100),
  constraint timetable_slots_time_order check (end_time > start_time),
  constraint timetable_slots_same_owner foreign key (user_id, course_id)
    references public.courses (user_id, id) on delete cascade
);
create index if not exists timetable_slots_user_day_idx on public.timetable_slots (user_id, weekday, start_time);
create index if not exists timetable_slots_course_idx on public.timetable_slots (course_id);

-- ===== exams =====
create table if not exists public.exams (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  course_id uuid,
  title text not null check (char_length(btrim(title)) between 1 and 150),
  exam_date date not null,
  exam_time time,
  location text check (location is null or char_length(location) <= 100),
  weight_pct int check (weight_pct is null or weight_pct between 0 and 100),
  constraint exams_same_owner foreign key (user_id, course_id)
    references public.courses (user_id, id) on delete set null (course_id)
);
create index if not exists exams_user_date_idx on public.exams (user_id, exam_date);
create index if not exists exams_course_idx on public.exams (course_id) where course_id is not null;

-- ===== tasks.course_id =====
alter table public.tasks add column if not exists course_id uuid;
alter table public.tasks add constraint tasks_course_same_owner foreign key (user_id, course_id)
  references public.courses (user_id, id) on delete set null (course_id);
create index if not exists tasks_course_idx on public.tasks (course_id) where course_id is not null;

-- ===== RLS (same model as every other table) =====
alter table public.courses enable row level security;
alter table public.timetable_slots enable row level security;
alter table public.exams enable row level security;

create policy courses_select on public.courses for select using ((select auth.uid()) = user_id);
create policy courses_insert on public.courses for insert with check ((select auth.uid()) = user_id);
create policy courses_update on public.courses for update using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy courses_delete on public.courses for delete using ((select auth.uid()) = user_id);

create policy timetable_slots_select on public.timetable_slots for select using ((select auth.uid()) = user_id);
create policy timetable_slots_insert on public.timetable_slots for insert with check ((select auth.uid()) = user_id);
create policy timetable_slots_update on public.timetable_slots for update using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy timetable_slots_delete on public.timetable_slots for delete using ((select auth.uid()) = user_id);

create policy exams_select on public.exams for select using ((select auth.uid()) = user_id);
create policy exams_insert on public.exams for insert with check ((select auth.uid()) = user_id);
create policy exams_update on public.exams for update using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy exams_delete on public.exams for delete using ((select auth.uid()) = user_id);

-- ===== least privilege =====
revoke all on public.courses, public.timetable_slots, public.exams from anon;
revoke truncate, trigger, references on public.courses, public.timetable_slots, public.exams from authenticated;
grant select, insert, update, delete on public.courses, public.timetable_slots, public.exams to authenticated;
grant all on public.courses, public.timetable_slots, public.exams to service_role;

-- ===== realtime =====
alter publication supabase_realtime add table public.courses, public.timetable_slots, public.exams;
