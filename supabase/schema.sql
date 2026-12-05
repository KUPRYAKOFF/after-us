-- После нас: production schema, 9 sectors × 5 × 5 places.
-- Apply once to a new Supabase project. No service-role key is used by the browser.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table public.sectors (
  id text primary key,
  name text not null,
  grid_x smallint not null check (grid_x between 0 and 2),
  grid_y smallint not null check (grid_y between 0 and 2),
  unique (grid_x, grid_y)
);
insert into public.sectors (id,name,grid_x,grid_y) values
('quiet-rain','Тихих дождей',0,0),('unsent-letters','Ненаписанных писем',1,0),('last-summer','Последнего лета',2,0),
('faded-stars','Погасших звёзд',0,1),('tender-silence','Нежной тишины',1,1),('lost-spring','Несбывшейся весны',2,1),
('distant-shores','Далёких берегов',0,2),('falling-leaves','Опавших листьев',1,2),('new-dawn','Нового рассвета',2,2);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 80),
  created_at timestamptz not null default now()
);
create table public.graves (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid default auth.uid() references public.profiles(id) on delete set null,
  author_name text not null check (char_length(btrim(author_name)) between 1 and 80),
  partner_name text not null check (char_length(btrim(partner_name)) between 1 and 80),
  start_date date not null check (start_date between '0001-01-01'::date and '9999-12-31'::date),
  end_date date not null check (end_date between start_date and '9999-12-31'::date),
  epitaph text not null default '' check (char_length(epitaph) <= 160),
  story text not null default '' check (char_length(story) <= 12000),
  sector_id text not null references public.sectors(id),
  plot_row smallint not null check (plot_row between 0 and 4),
  plot_column smallint not null check (plot_column between 1 and 5),
  appearance jsonb not null default '{}'::jsonb,
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  unique (sector_id,plot_row,plot_column)
);
create index graves_owner_idx on public.graves(owner_id);
create table public.flowers (
  id uuid primary key default gen_random_uuid(),
  grave_id uuid not null references public.graves(id) on delete cascade,
  author_id uuid default auth.uid() references public.profiles(id) on delete set null,
  visitor_name text not null default 'Гость' check (char_length(btrim(visitor_name)) between 1 and 80),
  kind text not null check (kind in ('daisy','rose','tulip')),
  note text not null default '' check (char_length(note) <= 400),
  created_at timestamptz not null default now()
);
create index flowers_grave_created_idx on public.flowers(grave_id,created_at desc);
create index flowers_author_idx on public.flowers(author_id);
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  grave_id uuid not null references public.graves(id) on delete cascade,
  reporter_id uuid default auth.uid() references auth.users(id) on delete set null,
  category text not null check (category in ('Личная информация','Несоответствие тематике сайта','Реклама','Политика','Иное')),
  details text not null default '' check (char_length(details) <= 2000),
  status text not null default 'open' check (status in ('open','resolved','dismissed')),
  created_at timestamptz not null default now()
);
create index reports_grave_idx on public.reports(grave_id);
create index reports_reporter_idx on public.reports(reporter_id);
create index reports_open_idx on public.reports(created_at desc) where status = 'open';

alter table public.sectors enable row level security;
alter table public.profiles enable row level security;
alter table public.graves enable row level security;
alter table public.flowers enable row level security;
alter table public.reports enable row level security;
revoke all on public.sectors,public.profiles,public.graves,public.flowers,public.reports from anon,authenticated;
grant select on public.sectors,public.profiles,public.graves,public.flowers to anon,authenticated;
grant insert (id,display_name),update (id,display_name) on public.profiles to authenticated;
grant insert (author_name,partner_name,start_date,end_date,epitaph,story,sector_id,plot_row,plot_column) on public.graves to anon,authenticated;
grant insert (grave_id,visitor_name,kind,note) on public.flowers to anon,authenticated;
grant insert (grave_id,category,details) on public.reports to anon,authenticated;

create policy sectors_read on public.sectors for select to anon,authenticated using (true);
create policy profiles_read on public.profiles for select to anon,authenticated using (true);
create policy profiles_create_self on public.profiles for insert to authenticated with check (id = (select auth.uid()));
create policy profiles_update_self on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy graves_read on public.graves for select to anon,authenticated using (not hidden);
create policy graves_create on public.graves for insert to anon,authenticated
  with check (owner_id is not distinct from (select auth.uid()) and not hidden);
create policy flowers_read on public.flowers for select to anon,authenticated
  using (exists (select 1 from public.graves g where g.id = grave_id and not g.hidden));
create policy flowers_create on public.flowers for insert to anon,authenticated
  with check (author_id is not distinct from (select auth.uid()) and exists (select 1 from public.graves g where g.id = grave_id and not g.hidden));
create policy reports_create on public.reports for insert to anon,authenticated
  with check (reporter_id is not distinct from (select auth.uid()) and status = 'open' and exists (select 1 from public.graves g where g.id = grave_id and not g.hidden));
-- Reports have deliberately no SELECT policy or SELECT grant for clients.
-- Owners moderate in the Supabase dashboard; hidden content and its notes disappear together.

create table private.write_buckets (
  actor text not null,
  action text not null,
  bucket timestamptz not null,
  count integer not null,
  primary key (actor,action,bucket)
);
alter table private.write_buckets enable row level security;
-- Trigger needs privilege to write an internal, unexposed table. Not an RPC endpoint.
create function private.limit_writes() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  request_headers jsonb := coalesce(nullif(current_setting('request.headers',true),''),'{}')::jsonb;
  ip text;
  actor_key text;
  current_count integer;
  maximum integer;
begin
  ip := coalesce(nullif(split_part(request_headers->>'x-forwarded-for',',',1),''),'unknown');
  actor_key := md5(coalesce(auth.uid()::text,ip) || ':' || current_database());
  maximum := case tg_table_name when 'graves' then 3 when 'flowers' then 20 else 10 end;
  insert into private.write_buckets(actor,action,bucket,count)
    values(actor_key,tg_table_name,date_trunc('hour',now()),1)
    on conflict (actor,action,bucket) do update set count = private.write_buckets.count + 1
    returning count into current_count;
  if current_count > maximum then raise exception 'rate_limit: please try again later' using errcode = 'P0001'; end if;
  -- Bounded lifetime: no permanent IP log. Headers are never stored, only a bucket hash.
  delete from private.write_buckets where bucket < now() - interval '2 days';
  return new;
end;
$$;
revoke all on function private.limit_writes() from public,anon,authenticated;
create trigger graves_rate_limit before insert on public.graves for each row execute function private.limit_writes();
create trigger flowers_rate_limit before insert on public.flowers for each row execute function private.limit_writes();
create trigger reports_rate_limit before insert on public.reports for each row execute function private.limit_writes();
