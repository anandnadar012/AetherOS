-- Hide one recurring task occurrence without changing its recurrence rule.
create table public.recurring_task_skips (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  recurring_task_id uuid not null,
  occurrence_date date not null,
  created_at timestamptz not null default now(),
  constraint recurring_task_skips_task_owner_fkey
    foreign key (recurring_task_id, user_id)
    references public.recurring_tasks (id, user_id) on delete cascade,
  constraint recurring_task_skips_one_per_occurrence
    unique (recurring_task_id, user_id, occurrence_date)
);

create index recurring_task_skips_user_occurrence_idx
  on public.recurring_task_skips (user_id, occurrence_date);

create function public.aetheros_validate_recurring_task_skip()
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
    or (v_task.recurrence_type = 'weekly'
      and not (extract(isodow from new.occurrence_date)::smallint = any(v_task.weekdays))) then
    raise exception 'Date is not an active occurrence for this recurring task'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function public.aetheros_validate_recurring_task_skip()
  from public, anon, authenticated;
create trigger recurring_task_skips_validate_occurrence
  before insert on public.recurring_task_skips
  for each row execute function public.aetheros_validate_recurring_task_skip();

alter table public.recurring_task_skips enable row level security;

create policy recurring_task_skips_select_own on public.recurring_task_skips
  for select to authenticated using (user_id = (select auth.uid()));
create policy recurring_task_skips_insert_own on public.recurring_task_skips
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy recurring_task_skips_delete_own on public.recurring_task_skips
  for delete to authenticated using (user_id = (select auth.uid()));

revoke all on table public.recurring_task_skips from anon, authenticated;
grant select, delete on table public.recurring_task_skips to authenticated;
grant insert (user_id, recurring_task_id, occurrence_date)
  on table public.recurring_task_skips to authenticated;
