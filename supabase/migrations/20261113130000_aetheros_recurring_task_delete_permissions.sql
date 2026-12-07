-- Forward-only repair for recurring task series deletion permissions.
-- Safe if the earlier migration already created the policy or grant.

do $migration$
begin
  if not exists (
    select 1
    from pg_catalog.pg_policies
    where schemaname = 'public'
      and tablename = 'recurring_tasks'
      and policyname = 'recurring_tasks_delete_own'
  ) then
    execute 'create policy recurring_tasks_delete_own
      on public.recurring_tasks
      for delete to authenticated
      using (user_id = (select auth.uid()))';
  end if;
end
$migration$;

grant delete on table public.recurring_tasks to authenticated;
