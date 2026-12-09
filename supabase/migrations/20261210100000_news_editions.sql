begin;

create table public.news_editions (
  edition_date date primary key,
  edition jsonb not null check (
    jsonb_typeof(edition) = 'object'
    and edition ?& array['version', 'date', 'stories']
    and edition->'version' = '1'::jsonb
    and edition->>'date' = to_char(edition_date, 'YYYY-MM-DD')
    and case when jsonb_typeof(edition->'stories') = 'array'
      then jsonb_array_length(edition->'stories') = 10 else false end
    and octet_length(edition::text) <= 65536
  )
);

alter table public.news_editions enable row level security;
revoke all on public.news_editions from public, anon, authenticated, service_role;
grant select on public.news_editions to anon, authenticated;
grant select, insert on public.news_editions to service_role;

create policy "Read published news editions" on public.news_editions
  for select to anon, authenticated
  using (edition_date <= (now() at time zone 'Asia/Tokyo')::date);

commit;
