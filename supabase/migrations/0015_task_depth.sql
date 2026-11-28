-- 0015_task_depth.sql  (P4-5 subtasks, recurrence, daily capacity)
-- Already applied to the live database; this file only syncs the repo.

-- ===== lets child tables prove "same owner" with composite foreign keys =====
alter table public.tasks add constraint tasks_user_id_id_key unique (user_id, id);

-- ===== subtasks =====
create table if not exists public.subtasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  task_id uuid not null,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  done boolean not null default false,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  constraint subtasks_same_owner foreign key (user_id, task_id)
    references public.tasks (user_id, id) on delete cascade
);
create index if not exists subtasks_task_idx on public.subtasks (task_id, sort_order);
create index if not exists subtasks_user_idx on public.subtasks (user_id);

alter table public.subtasks enable row level security;
create policy subtasks_select on public.subtasks for select using ((select auth.uid()) = user_id);
create policy subtasks_insert on public.subtasks for insert with check ((select auth.uid()) = user_id);
create policy subtasks_update on public.subtasks for update using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy subtasks_delete on public.subtasks for delete using ((select auth.uid()) = user_id);

revoke all on public.subtasks from anon;
revoke truncate, trigger, references on public.subtasks from authenticated;
grant select, insert, update, delete on public.subtasks to authenticated;
grant all on public.subtasks to service_role;
alter publication supabase_realtime add table public.subtasks;

-- ===== recurrence columns on tasks =====
alter table public.tasks add column if not exists recurrence_rule text;
alter table public.tasks add column if not exists recurrence_until date;
alter table public.tasks add column if not exists recurrence_source_id uuid;

alter table public.tasks add constraint tasks_recurrence_rule_format check (
  recurrence_rule is null or recurrence_rule ~
  '^(daily|weekdays|weekly:(mon|tue|wed|thu|fri|sat|sun)(,(mon|tue|wed|thu|fri|sat|sun))*|monthly:([1-9]|[12][0-9]|3[01]))$'
);
alter table public.tasks add constraint tasks_recurrence_needs_due check (recurrence_rule is null or due_date is not null);
alter table public.tasks add constraint tasks_recurrence_until_needs_rule check (recurrence_until is null or recurrence_rule is not null);
alter table public.tasks add constraint tasks_recurrence_source_same_owner foreign key (user_id, recurrence_source_id)
  references public.tasks (user_id, id) on delete set null (recurrence_source_id);
-- A task can spawn at most ONE next instance, no matter how often it is completed/reopened/replayed
create unique index if not exists tasks_recurrence_source_uidx
  on public.tasks (recurrence_source_id) where recurrence_source_id is not null;

-- ===== optional daily capacity for the over-plan warning =====
alter table public.profiles add column if not exists daily_capacity_min int
  check (daily_capacity_min is null or daily_capacity_min between 30 and 960);

-- ===== pure date math (testable in isolation) =====
create or replace function public.next_occurrence(p_rule text, p_after date)
returns date language plpgsql immutable set search_path = public as $$
declare
  kind text := split_part(coalesce(p_rule, ''), ':', 1);
  arg text := nullif(split_part(coalesce(p_rule, ''), ':', 2), '');
  d date; i int; days int[]; dom int; m date; last_day int; target date;
begin
  if p_rule is null or p_after is null then return null; end if;

  if kind = 'daily' then
    return p_after + 1;

  elsif kind = 'weekdays' then
    d := p_after + 1;
    while extract(isodow from d) > 5 loop d := d + 1; end loop;
    return d;

  elsif kind = 'weekly' then
    select array_agg(case x when 'mon' then 1 when 'tue' then 2 when 'wed' then 3 when 'thu' then 4
                            when 'fri' then 5 when 'sat' then 6 when 'sun' then 7 end)
      into days from unnest(string_to_array(arg, ',')) as x;
    if days is null or array_position(days, null) is not null then return null; end if;
    for i in 1..7 loop
      d := p_after + i;
      if extract(isodow from d)::int = any(days) then return d; end if;
    end loop;
    return null;

  elsif kind = 'monthly' then
    if arg is null or arg !~ '^[0-9]{1,2}$' then return null; end if;
    dom := arg::int;
    if dom < 1 or dom > 31 then return null; end if;
    m := date_trunc('month', p_after)::date;
    for i in 0..1 loop
      last_day := extract(day from (m + interval '1 month' - interval '1 day'))::int;
      target := m + (least(dom, last_day) - 1);          -- clamp e.g. day 31 to the month's last day
      if target > p_after then return target; end if;
      m := (m + interval '1 month')::date;
    end loop;
    return null;
  end if;

  return null;
end $$;

-- ===== complete_task: mark done and, if recurring, create the next instance (SECURITY INVOKER: RLS applies) =====
create or replace function public.complete_task(p_task_id uuid)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  t public.tasks%rowtype;
  tz text; local_today date; base date; nxt date; new_id uuid;
begin
  select * into t from public.tasks where id = p_task_id for update;       -- row lock: concurrent calls serialize
  if not found then raise exception 'task not found' using errcode = 'P0002'; end if;
  if t.status = 'done' then return null; end if;                           -- already completed: never spawn twice

  update public.tasks set status = 'done', pin_to_today = false where id = p_task_id;

  select coalesce(nullif(timezone, ''), 'UTC') into tz from public.profiles where id = t.user_id;
  begin
    local_today := (now() at time zone coalesce(tz, 'UTC'))::date;
  exception when others then
    local_today := (now() at time zone 'UTC')::date;
  end;

  update public.daily_todos set done = true
   where task_id = p_task_id and done = false and date = local_today;

  if t.recurrence_rule is null then return null; end if;

  -- a task completed late never gets a next instance that is already in the past
  base := greatest(coalesce(t.due_date, local_today), local_today);
  nxt := public.next_occurrence(t.recurrence_rule, base);
  if nxt is null or (t.recurrence_until is not null and nxt > t.recurrence_until) then return null; end if;

  insert into public.tasks (user_id, title, description, category, priority, status, due_date, due_time, estimate_min,
                            energy_level, resources_url, course_id, auto_escalate, pin_to_today, is_overdue,
                            recurrence_rule, recurrence_until, recurrence_source_id)
  values (t.user_id, t.title, t.description, t.category, t.priority, 'not_started', nxt, t.due_time, t.estimate_min,
          t.energy_level, t.resources_url, t.course_id, t.auto_escalate, false, false,
          t.recurrence_rule, t.recurrence_until, t.id)
  on conflict (recurrence_source_id) where recurrence_source_id is not null do nothing
  returning id into new_id;

  if new_id is not null then
    insert into public.subtasks (user_id, task_id, title, done, sort_order)
    select user_id, new_id, title, false, sort_order from public.subtasks where task_id = p_task_id;
  end if;
  return new_id;
end $$;

revoke execute on function public.complete_task(uuid) from public, anon;
grant execute on function public.complete_task(uuid) to authenticated;
revoke execute on function public.next_occurrence(text, date) from public, anon;
grant execute on function public.next_occurrence(text, date) to authenticated;
