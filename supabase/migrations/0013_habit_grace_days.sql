-- 0013_habit_grace_days.sql  (P4-2 forgiving streaks)
-- Already applied to the live database; this file only syncs the repo.
alter table public.profiles
  add column if not exists habit_grace_days smallint not null default 1
  check (habit_grace_days between 0 and 3);

comment on column public.profiles.habit_grace_days is
  'Forgiving streaks: max missed due days forgiven per rolling 7-day window (0 = strict).';
