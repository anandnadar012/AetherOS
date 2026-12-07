-- Add recurring task definitions and per-date completion records.
-- This migration is additive and does not alter one-time task tables.

create table public.recurring_tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  details text check (details is null or char_length(details) <= 2000),
  scheduled_time time,
  recurrence_type text not null check (recurrence_type in ('daily', 'weekly')),
  weekdays smallint[] not null default '{}'::smallint[],
  start_date date not null,
  end_date date,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint recurring_tasks_date_range_check
    check (end_date is null or end_date >= start_date),
  constraint recurring_tasks_weekdays_values_check
    check (
      weekdays <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[]
      and cardinality(weekdays) <= 7
      and (
        (recurrence_type = 'daily' and cardinality(weekdays) = 0)
        or (recurrence_type = 'weekly' and cardinality(weekdays) between 1 and 7)
      )
    ),
  constraint recurring_tasks_id_user_id_key unique (id, user_id)
);

create table public.recurring_task_completions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  recurring_task_id uuid not null,
  occurrence_date date not null,
  completed_at timestamptz not null default now(),
  constraint recurring_task_completions_task_owner_fkey
    foreign key (recurring_task_id, user_id)
    references public.recurring_tasks (id, user_id) on delete cascade,
  constraint recurring_task_completions_one_per_occurrence
    unique (recurring_task_id, occurrence_date)
);

create index recurring_tasks_user_range_order_idx
  on public.recurring_tasks (user_id, start_date, end_date, sort_order);
create index recurring_task_completions_user_occurrence_idx
  on public.recurring_task_completions (user_id, occurrence_date desc);

create trigger recurring_tasks_set_updated_at
  before update on public.recurring_tasks
  for each row execute function public.aetheros_set_updated_at();

-- Enforce that a completion can only be recorded for an applicable occurrence.
create function public.aetheros_validate_recurring_task_completion()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_task public.recurring_tasks%rowtype;
begin
  select * into v_task
    from public.recurring_tasks
    where id = new.recurring_task_id and user_id = new.user_id;

  if not found then
    raise exception 'Recurring task occurrence is unavailable'
      using errcode = '23503';
  end if;

  if new.occurrence_date < v_task.start_date
    or (v_task.end_date is not null and new.occurrence_date > v_task.end_date)
    or (
      v_task.recurrence_type = 'weekly'
      and not (extract(isodow from new.occurrence_date)::smallint = any(v_task.weekdays))
    ) then
    raise exception 'Date is not an active occurrence for this recurring task'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke all on function public.aetheros_validate_recurring_task_completion()
  from public, anon, authenticated;

create trigger recurring_task_completions_validate_occurrence
  before insert on public.recurring_task_completions
  for each row execute function public.aetheros_validate_recurring_task_completion();

alter table public.recurring_tasks enable row level security;
alter table public.recurring_task_completions enable row level security;

create policy recurring_tasks_select_own on public.recurring_tasks
  for select to authenticated using (user_id = (select auth.uid()));
create policy recurring_tasks_insert_own on public.recurring_tasks
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy recurring_tasks_update_own on public.recurring_tasks
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy recurring_tasks_delete_own on public.recurring_tasks
  for delete to authenticated using (user_id = (select auth.uid()));

create policy recurring_task_completions_select_own on public.recurring_task_completions
  for select to authenticated using (user_id = (select auth.uid()));
create policy recurring_task_completions_insert_own on public.recurring_task_completions
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy recurring_task_completions_delete_own on public.recurring_task_completions
  for delete to authenticated using (user_id = (select auth.uid()));

revoke all on table public.recurring_tasks, public.recurring_task_completions
  from anon, authenticated;

grant select, delete on table public.recurring_tasks to authenticated;
grant insert (user_id, title, details, scheduled_time, recurrence_type, weekdays, start_date, end_date, sort_order)
  on table public.recurring_tasks to authenticated;
grant update (title, details, scheduled_time, recurrence_type, weekdays, start_date, end_date, sort_order)
  on table public.recurring_tasks to authenticated;

grant select, delete on table public.recurring_task_completions to authenticated;
grant insert (user_id, recurring_task_id, occurrence_date)
  on table public.recurring_task_completions to authenticated;
