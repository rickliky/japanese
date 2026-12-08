begin;

create table public.study_workspaces (
  user_id uuid primary key references auth.users (id) on delete cascade,
  revision integer not null check (revision > 0),
  workspace jsonb not null check (
    jsonb_typeof(workspace) = 'object'
    and workspace ?& array['schemaVersion', 'progress', 'drafts']
    and workspace->>'schemaVersion' = '1'
    and jsonb_typeof(workspace->'progress') = 'object'
    and jsonb_typeof(workspace->'drafts') = 'object'
    and octet_length(workspace::text) <= 6291456
  )
);

alter table public.study_workspaces enable row level security;
revoke all on public.study_workspaces from public, anon, authenticated;
grant select, insert, update on public.study_workspaces to authenticated;

create policy "Read own study workspace" on public.study_workspaces
  for select to authenticated using ((select auth.uid()) = user_id);

create policy "Create own study workspace" on public.study_workspaces
  for insert to authenticated with check ((select auth.uid()) = user_id);

create policy "Update own study workspace" on public.study_workspaces
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

commit;
