begin;

insert into auth.users (id, role) values
  ('0a1ea577-951b-42c5-877d-128efca2d57f', 'authenticated'),
  ('fe23415b-8b21-48d1-bc5e-e0818e51d465', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claim.sub', '0a1ea577-951b-42c5-877d-128efca2d57f', true);

insert into public.study_workspaces (user_id, revision, workspace) values (
  '0a1ea577-951b-42c5-877d-128efca2d57f', 1,
  '{"schemaVersion":1,"progress":{"schemaVersion":1,"plans":[],"sessions":[]},"drafts":{}}'
);

do $$
begin
  if (select revision from public.study_workspaces where user_id = auth.uid()) is distinct from 1 then
    raise exception 'The owner could not read their workspace';
  end if;
  update public.study_workspaces set revision = 2 where user_id = auth.uid() and revision = 1;
  if not found then raise exception 'The owner could not update their workspace'; end if;
end $$;

select set_config('request.jwt.claim.sub', 'fe23415b-8b21-48d1-bc5e-e0818e51d465', true);

do $$
begin
  if exists (select 1 from public.study_workspaces where user_id = '0a1ea577-951b-42c5-877d-128efca2d57f') then
    raise exception 'Another account could read the workspace';
  end if;
  update public.study_workspaces set revision = 3 where user_id = '0a1ea577-951b-42c5-877d-128efca2d57f';
  if found then raise exception 'Another account could update the workspace'; end if;
end $$;

set local role anon;
do $$
begin
  if has_table_privilege('public.study_workspaces', 'select,insert,update,delete') then
    raise exception 'Signed-out clients have a grant on private workspaces';
  end if;
end $$;

rollback;
