-- AetherOS personal productivity foundation.
-- Local migration for Supabase project pklxzcunmhefsdvwcfvr.
-- Revised before application. Do not apply until the existing remote schema and
-- migration history have been inspected; the preflight below intentionally
-- stops if any target table already exists.

begin;

do $$
declare
  v_existing text;
begin
  select string_agg(c.relname, ', ' order by c.relname)
    into v_existing
  from pg_catalog.pg_class as c
  join pg_catalog.pg_namespace as n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relname = any (array[
      'profiles', 'habits', 'habit_logs', 'routines', 'routine_completions',
      'daily_tasks', 'task_completions', 'journal_entries'
    ])
    and c.relkind in ('r', 'p', 'v', 'm', 'f');

  if v_existing is not null then
    raise exception
      'AetherOS migration preflight stopped: public objects already exist (%). Inspect the remote schema and prepare a forward migration instead.',
      v_existing;
  end if;
end;
$$;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  -- Private handle: 3-24 lowercase ASCII letters/numbers/underscores; starts with a letter.
  username text not null,
  display_name text not null default 'New member'
    check (char_length(display_name) between 1 and 60),
  avatar_path text,
  timezone text not null default 'UTC'
    check (char_length(timezone) between 1 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_username_format_check
    check (username = pg_catalog.lower(username)
      and username ~ '^[a-z][a-z0-9_]{2,23}$'),
  constraint profiles_username_key unique (username)
);

comment on column public.profiles.username is
  'Private unique handle: 3-24 lowercase ASCII letters, numbers, or underscores; starts with a letter.';

create table public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  description text check (description is null or char_length(description) <= 1000),
  cadence text not null default 'daily'
    check (cadence in ('daily', 'weekly', 'custom')),
  target numeric(12, 2) check (target is null or target > 0),
  target_unit text check (target_unit is null or char_length(target_unit) <= 32),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint habits_id_user_id_key unique (id, user_id)
);

create table public.habit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  habit_id uuid not null,
  -- The app supplies this as a calendar date in the user's profile timezone.
  log_date date not null,
  completed boolean not null default true,
  value numeric(12, 2) check (value is null or value >= 0),
  note text check (note is null or char_length(note) <= 2000),
  created_at timestamptz not null default now(),
  constraint habit_logs_habit_owner_fkey
    foreign key (habit_id, user_id)
    references public.habits (id, user_id) on delete cascade,
  constraint habit_logs_one_per_habit_day unique (habit_id, log_date)
);

create table public.routines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 100),
  description text check (description is null or char_length(description) <= 1000),
  scheduled_time time,
  -- ISO weekday numbers: Monday=1 through Sunday=7.
  weekdays smallint[] not null default array[1,2,3,4,5,6,7]::smallint[],
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint routines_weekdays_valid check (
    cardinality(weekdays) between 1 and 7
    and weekdays <@ array[1,2,3,4,5,6,7]::smallint[]
  ),
  constraint routines_id_user_id_key unique (id, user_id)
);

create table public.routine_completions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  routine_id uuid not null,
  -- The app supplies this as a calendar date in the user's profile timezone.
  completion_date date not null,
  completed_at timestamptz not null default now(),
  note text check (note is null or char_length(note) <= 1000),
  constraint routine_completions_routine_owner_fkey
    foreign key (routine_id, user_id)
    references public.routines (id, user_id) on delete cascade,
  constraint routine_completions_one_per_routine_day
    unique (routine_id, completion_date)
);

create table public.daily_tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  task_date date not null,
  title text not null check (char_length(title) between 1 and 160),
  details text check (details is null or char_length(details) <= 2000),
  scheduled_time time,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint daily_tasks_id_user_id_key unique (id, user_id)
);

create table public.task_completions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  task_id uuid not null,
  completed_at timestamptz not null default now(),
  constraint task_completions_task_owner_fkey
    foreign key (task_id, user_id)
    references public.daily_tasks (id, user_id) on delete cascade,
  constraint task_completions_one_per_task unique (task_id)
);

create table public.journal_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  entry_date date not null,
  title text check (title is null or char_length(title) <= 160),
  content text not null check (char_length(content) between 1 and 20000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Dated indexes support per-user history and analytics over actual records.
create index habits_user_active_idx
  on public.habits (user_id, is_active);
create index habit_logs_user_date_idx
  on public.habit_logs (user_id, log_date desc);
create index routines_user_active_order_idx
  on public.routines (user_id, is_active, sort_order);
create index routine_completions_user_date_idx
  on public.routine_completions (user_id, completion_date desc);
create index daily_tasks_user_date_order_idx
  on public.daily_tasks (user_id, task_date, is_active, sort_order);
create index task_completions_user_time_idx
  on public.task_completions (user_id, completed_at desc);
create index journal_entries_user_date_idx
  on public.journal_entries (user_id, entry_date desc);

-- Keep modification timestamps server-managed.
create function public.aetheros_set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

revoke all on function public.aetheros_set_updated_at() from public, anon, authenticated;

-- Normalize values for signup and later profile edits. The table constraint
-- still rejects values that remain outside the allowed username format.
create function public.aetheros_normalize_username()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.username := pg_catalog.lower(pg_catalog.btrim(new.username));
  return new;
end;
$$;

revoke all on function public.aetheros_normalize_username() from public, anon, authenticated;


create trigger profiles_normalize_username
  before insert or update on public.profiles
  for each row execute function public.aetheros_normalize_username();
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.aetheros_set_updated_at();
create trigger habits_set_updated_at
  before update on public.habits
  for each row execute function public.aetheros_set_updated_at();
create trigger routines_set_updated_at
  before update on public.routines
  for each row execute function public.aetheros_set_updated_at();
create trigger daily_tasks_set_updated_at
  before update on public.daily_tasks
  for each row execute function public.aetheros_set_updated_at();
create trigger journal_entries_set_updated_at
  before update on public.journal_entries
  for each row execute function public.aetheros_set_updated_at();

-- Securely create one profile for each newly created Auth user. Metadata is
-- treated as untrusted display text and is length-limited by the table/check.
create function public.aetheros_handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_requested_username text;
  v_username text;
  v_uuid_hex text := pg_catalog.replace(new.id::text, '-', '');
  v_suffix integer := 0;
  v_suffix_text text;
begin
  -- Signup metadata is untrusted. Normalize supplied usernames before the
  -- database format check; omit username to receive a UUID-based temporary one.
  v_requested_username := nullif(
    pg_catalog.lower(pg_catalog.btrim(coalesce(new.raw_user_meta_data ->> 'username', ''))),
    ''
  );

  if v_requested_username is not null then
    if v_requested_username !~ '^[a-z][a-z0-9_]{2,23}$' then
      raise exception 'Username must be 3-24 lowercase letters, numbers, or underscores and start with a letter'
        using errcode = '23514';
    end if;
    v_username := v_requested_username;
  else
    v_username := 'u_' || pg_catalog.substr(v_uuid_hex, 1, 22);
  end if;

  loop
    begin
      insert into public.profiles (id, username, display_name)
      values (
        new.id,
        v_username,
        pg_catalog.left(coalesce(
          nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'display_name'), ''),
          'New member'
        ), 60)
      )
      on conflict (id) do nothing;

      -- A row already exists for this Auth ID, so keep the trigger idempotent.
      if found then
        return new;
      end if;
      return new;
    exception when unique_violation then
      if v_requested_username is not null then
        -- Stable conflict message; do not reveal the username's owner or email.
        raise exception 'Username is unavailable'
          using errcode = '23505', constraint = 'profiles_username_key';
      end if;

      -- A truncated UUID prefix can theoretically collide. Retry with a
      -- shortened prefix and numeric suffix; the unique constraint is final.
      if not exists (
        select 1 from public.profiles as p where p.username = v_username
      ) then
        raise;
      end if;
      v_suffix := v_suffix + 1;
      v_suffix_text := v_suffix::text;
      if pg_catalog.length(v_suffix_text) > 22 then
        raise exception 'Could not allocate a temporary username'
          using errcode = '54000';
      end if;
      v_username := 'u_' || pg_catalog.substr(
        v_uuid_hex, 1, 22 - pg_catalog.length(v_suffix_text)
      ) || v_suffix_text;
    end;
  end loop;
end;
$$;

revoke all on function public.aetheros_handle_new_user() from public, anon, authenticated;
create trigger aetheros_on_auth_user_created
  after insert on auth.users
  for each row execute function public.aetheros_handle_new_user();

-- Existing Auth accounts receive a private, changeable temporary username
-- derived from their Auth UUID. Email addresses are never used for handles.
do $$
declare
  v_auth_user record;
  v_uuid_hex text;
  v_username text;
  v_suffix integer;
  v_suffix_text text;
begin
  for v_auth_user in
    select u.id, u.raw_user_meta_data
    from auth.users as u
    where not exists (select 1 from public.profiles as p where p.id = u.id)
    order by u.id
  loop
    v_uuid_hex := pg_catalog.replace(v_auth_user.id::text, '-', '');
    v_username := 'u_' || pg_catalog.substr(v_uuid_hex, 1, 22);
    v_suffix := 0;

    loop
      begin
        insert into public.profiles (id, username, display_name)
        values (
          v_auth_user.id,
          v_username,
          pg_catalog.left(coalesce(
            nullif(pg_catalog.btrim(v_auth_user.raw_user_meta_data ->> 'display_name'), ''),
            'New member'
          ), 60)
        )
        on conflict (id) do nothing;
        exit;
      exception when unique_violation then
        if exists (
          select 1 from public.profiles as p where p.id = v_auth_user.id
        ) then
          exit;
        end if;
        if not exists (
          select 1 from public.profiles as p where p.username = v_username
        ) then
          raise;
        end if;
        v_suffix := v_suffix + 1;
        v_suffix_text := v_suffix::text;
        if pg_catalog.length(v_suffix_text) > 22 then
          raise exception 'Could not allocate a temporary username during profile backfill'
            using errcode = '54000';
        end if;
        v_username := 'u_' || pg_catalog.substr(
          v_uuid_hex, 1, 22 - pg_catalog.length(v_suffix_text)
        ) || v_suffix_text;
      end;
    end loop;
  end loop;
end;
$$;

-- RLS is enabled on every application table. Personal rows are scoped only by
-- the authenticated UID; composite foreign keys also prevent cross-user links.
alter table public.profiles enable row level security;
alter table public.habits enable row level security;
alter table public.habit_logs enable row level security;
alter table public.routines enable row level security;
alter table public.routine_completions enable row level security;
alter table public.daily_tasks enable row level security;
alter table public.task_completions enable row level security;
alter table public.journal_entries enable row level security;

create policy profiles_select_own on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy habits_select_own on public.habits
  for select to authenticated using (user_id = (select auth.uid()));
create policy habits_insert_own on public.habits
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy habits_update_own on public.habits
  for update to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy habits_delete_own on public.habits
  for delete to authenticated using (user_id = (select auth.uid()));

create policy habit_logs_select_own on public.habit_logs
  for select to authenticated using (user_id = (select auth.uid()));
create policy habit_logs_insert_own on public.habit_logs
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy habit_logs_update_own on public.habit_logs
  for update to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy habit_logs_delete_own on public.habit_logs
  for delete to authenticated using (user_id = (select auth.uid()));

create policy routines_select_own on public.routines
  for select to authenticated using (user_id = (select auth.uid()));
create policy routines_insert_own on public.routines
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy routines_update_own on public.routines
  for update to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy routines_delete_own on public.routines
  for delete to authenticated using (user_id = (select auth.uid()));

create policy routine_completions_select_own on public.routine_completions
  for select to authenticated using (user_id = (select auth.uid()));
create policy routine_completions_insert_own on public.routine_completions
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy routine_completions_delete_own on public.routine_completions
  for delete to authenticated using (user_id = (select auth.uid()));

create policy daily_tasks_select_own on public.daily_tasks
  for select to authenticated using (user_id = (select auth.uid()));
create policy daily_tasks_insert_own on public.daily_tasks
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy daily_tasks_update_own on public.daily_tasks
  for update to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy daily_tasks_delete_own on public.daily_tasks
  for delete to authenticated using (user_id = (select auth.uid()));

create policy task_completions_select_own on public.task_completions
  for select to authenticated using (user_id = (select auth.uid()));
create policy task_completions_insert_own on public.task_completions
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy task_completions_delete_own on public.task_completions
  for delete to authenticated using (user_id = (select auth.uid()));

create policy journal_entries_select_own on public.journal_entries
  for select to authenticated using (user_id = (select auth.uid()));
create policy journal_entries_insert_own on public.journal_entries
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy journal_entries_update_own on public.journal_entries
  for update to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy journal_entries_delete_own on public.journal_entries
  for delete to authenticated using (user_id = (select auth.uid()));

-- Least-privilege table grants. Column-level UPDATE prevents clients from
-- rewriting identifiers, ownership, or creation timestamps.
revoke all on table public.profiles, public.habits, public.habit_logs,
  public.routines, public.routine_completions, public.daily_tasks,
  public.task_completions, public.journal_entries from anon, authenticated;

grant select on table public.profiles to authenticated;
grant update (username, display_name, avatar_path, timezone)
  on table public.profiles to authenticated;

grant select, delete on table public.habits to authenticated;
grant insert (user_id, name, description, cadence, target, target_unit, is_active)
  on table public.habits to authenticated;
grant update (name, description, cadence, target, target_unit, is_active)
  on table public.habits to authenticated;

grant select, delete on table public.habit_logs to authenticated;
grant insert (user_id, habit_id, log_date, completed, value, note)
  on table public.habit_logs to authenticated;
grant update (completed, value, note)
  on table public.habit_logs to authenticated;

grant select, delete on table public.routines to authenticated;
grant insert (user_id, title, description, scheduled_time, weekdays, sort_order, is_active)
  on table public.routines to authenticated;
grant update (title, description, scheduled_time, weekdays, sort_order, is_active)
  on table public.routines to authenticated;

grant select, delete on table public.routine_completions to authenticated;
grant insert (user_id, routine_id, completion_date, note)
  on table public.routine_completions to authenticated;

grant select, delete on table public.daily_tasks to authenticated;
grant insert (user_id, task_date, title, details, scheduled_time, sort_order, is_active)
  on table public.daily_tasks to authenticated;
grant update (task_date, title, details, scheduled_time, sort_order, is_active)
  on table public.daily_tasks to authenticated;

grant select, delete on table public.task_completions to authenticated;
grant insert (user_id, task_id)
  on table public.task_completions to authenticated;

grant select, delete on table public.journal_entries to authenticated;
grant insert (user_id, entry_date, title, content)
  on table public.journal_entries to authenticated;
grant update (entry_date, title, content)
  on table public.journal_entries to authenticated;

commit;
