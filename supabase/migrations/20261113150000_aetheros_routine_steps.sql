-- AetherOS routine steps and dated step completion history.
-- Forward-only addition; the existing routines and routine_completions tables
-- are intentionally left unchanged.

begin;

create table public.routine_steps (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  routine_id uuid not null,
  title text not null check (char_length(title) between 1 and 160),
  description text check (description is null or char_length(description) <= 1000),
  scheduled_time time,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint routine_steps_routine_owner_fkey
    foreign key (routine_id, user_id)
    references public.routines (id, user_id) on delete cascade,
  constraint routine_steps_id_routine_owner_key unique (id, routine_id, user_id)
);

create table public.routine_step_completions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  routine_id uuid not null,
  step_id uuid not null,
  occurrence_date date not null,
  completed_at timestamptz not null default now(),
  constraint routine_step_completions_routine_owner_fkey
    foreign key (routine_id, user_id)
    references public.routines (id, user_id) on delete cascade,
  constraint routine_step_completions_step_owner_fkey
    foreign key (step_id, routine_id, user_id)
    references public.routine_steps (id, routine_id, user_id) on delete cascade,
  constraint routine_step_completions_one_per_step_occurrence
    unique (step_id, occurrence_date)
);

create index routine_steps_owner_routine_order_idx
  on public.routine_steps (user_id, routine_id, is_active, sort_order);
create index routine_step_completions_owner_date_idx
  on public.routine_step_completions (user_id, occurrence_date desc);

create trigger routine_steps_set_updated_at
  before update on public.routine_steps
  for each row execute function public.aetheros_set_updated_at();

alter table public.routine_steps enable row level security;
alter table public.routine_step_completions enable row level security;

create policy routine_steps_select_own on public.routine_steps
  for select to authenticated using (user_id = (select auth.uid()));
create policy routine_steps_insert_own on public.routine_steps
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy routine_steps_update_own on public.routine_steps
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy routine_steps_delete_own on public.routine_steps
  for delete to authenticated using (user_id = (select auth.uid()));

create policy routine_step_completions_select_own on public.routine_step_completions
  for select to authenticated using (user_id = (select auth.uid()));
create policy routine_step_completions_insert_own on public.routine_step_completions
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy routine_step_completions_delete_own on public.routine_step_completions
  for delete to authenticated using (user_id = (select auth.uid()));

revoke all on table public.routine_steps, public.routine_step_completions
  from public, anon, authenticated;
grant select, delete on table public.routine_steps to authenticated;
grant insert (user_id, routine_id, title, description, scheduled_time, sort_order, is_active)
  on table public.routine_steps to authenticated;
grant update (title, description, scheduled_time, sort_order, is_active)
  on table public.routine_steps to authenticated;

grant select, delete on table public.routine_step_completions to authenticated;
grant insert (user_id, routine_id, step_id, occurrence_date)
  on table public.routine_step_completions to authenticated;

commit;
