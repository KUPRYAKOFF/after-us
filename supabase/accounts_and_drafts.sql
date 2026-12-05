-- Apply after schema.sql and plot_occupancy.sql. Owner email is seeded privately, never in Git.
grant usage on schema private to authenticated;
create table private.admin_accounts (
  email text primary key check(email=lower(btrim(email)) and email like '%@%'),
  is_owner boolean not null default false,
  created_at timestamptz not null default now()
);
alter table private.admin_accounts enable row level security;
revoke all on private.admin_accounts from public,anon,authenticated;

create function private.is_admin() returns boolean language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and exists(
    select 1 from auth.users u join private.admin_accounts a on a.email=lower(u.email)
    where u.id=auth.uid() and u.email_confirmed_at is not null and exists(select 1 from public.profiles p where p.id=u.id)
    and exists(select 1 from auth.identities i where i.user_id=u.id and i.provider='google')
  );
$$;
create function private.is_owner() returns boolean language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and exists(
    select 1 from auth.users u join private.admin_accounts a on a.email=lower(u.email)
    where u.id=auth.uid() and u.email_confirmed_at is not null and a.is_owner and exists(select 1 from public.profiles p where p.id=u.id)
    and exists(select 1 from auth.identities i where i.user_id=u.id and i.provider='google')
  );
$$;
revoke all on function private.is_admin(),private.is_owner() from public,anon;
grant execute on function private.is_admin(),private.is_owner() to authenticated;
create function public.my_admin_access() returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object('admin',private.is_admin(),'owner',private.is_owner());
$$;
revoke all on function public.my_admin_access() from public,anon;
grant execute on function public.my_admin_access() to authenticated;

-- Complete a profile by explicitly choosing a name after Google sign-in.
create policy graves_read_own on public.graves for select to authenticated using(owner_id=(select auth.uid()));
create policy flowers_read_own on public.flowers for select to authenticated using(author_id=(select auth.uid()));
grant select on public.reports to authenticated;
create policy reports_read_own on public.reports for select to authenticated using(reporter_id=(select auth.uid()));
alter policy reports_create on public.reports with check(reporter_id is not distinct from (select auth.uid()) and status='open' and (auth.uid() is null or exists(select 1 from public.profiles p where p.id=auth.uid())) and exists(select 1 from public.graves g where g.id=grave_id and not g.hidden));

create table public.site_settings (
  id boolean primary key default true check(id),
  donation_url text not null default '' check(char_length(donation_url)<=2048 and (donation_url='' or donation_url ~ '^https://[A-Za-z0-9.-]+(:[0-9]{1,5})?([/?#][^[:space:]]*)?$')),
  updated_at timestamptz not null default now()
);
insert into public.site_settings(id) values(true);
alter table public.site_settings enable row level security;
revoke all on public.site_settings from anon,authenticated;
grant select(id,donation_url) on public.site_settings to anon,authenticated;
create policy settings_public_read on public.site_settings for select to anon,authenticated using(true);

create function private.admin_dashboard() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not private.is_admin() then raise insufficient_privilege using message='admin_required'; end if;
  return jsonb_build_object(
    'owner',private.is_owner(),
    'reports',(select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc),'[]'::jsonb) from public.reports r),
    'graves',(select coalesce(jsonb_agg(to_jsonb(g) order by g.created_at desc),'[]'::jsonb) from public.graves g),
    'accounts',case when private.is_owner() then (select coalesce(jsonb_agg(to_jsonb(a) order by a.created_at),'[]'::jsonb) from private.admin_accounts a) else '[]'::jsonb end,
    'donation_url',(select donation_url from public.site_settings where id)
  );
end;
$$;
create function private.admin_change(action text,payload jsonb) returns void language plpgsql security definer set search_path='' as $$
declare target_email text;
begin
  if auth.uid() is null or not private.is_admin() then raise insufficient_privilege using message='admin_required'; end if;
  case action
    when 'donation' then
      update public.site_settings set donation_url=btrim(coalesce(payload->>'url','')),updated_at=now() where id;
    when 'visibility' then
      if jsonb_typeof(payload->'hidden') <> 'boolean' then raise exception 'invalid_visibility'; end if;
      update public.graves set hidden=(payload->>'hidden')::boolean where id=(payload->>'id')::uuid;
      if not found then raise exception 'grave_not_found'; end if;
    when 'report_status' then
      if payload->>'status' not in ('open','resolved','dismissed') then raise exception 'invalid_status'; end if;
      update public.reports set status=payload->>'status' where id=(payload->>'id')::uuid;
      if not found then raise exception 'report_not_found'; end if;
    when 'add_admin' then
      if not private.is_owner() then raise insufficient_privilege using message='owner_required'; end if;
      target_email:=lower(btrim(payload->>'email'));
      if target_email is null or char_length(target_email)>254 or target_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'invalid_email'; end if;
      insert into private.admin_accounts(email) values(target_email) on conflict(email) do nothing;
    when 'remove_admin' then
      if not private.is_owner() then raise insufficient_privilege using message='owner_required'; end if;
      target_email:=lower(btrim(payload->>'email'));
      if exists(select 1 from private.admin_accounts where email=target_email and is_owner) then raise exception 'owner_cannot_be_removed'; end if;
      delete from private.admin_accounts where email=target_email and not is_owner;
    else raise exception 'invalid_admin_action';
  end case;
end;
$$;
revoke all on function private.admin_dashboard(),private.admin_change(text,jsonb) from public,anon;
grant execute on function private.admin_dashboard(),private.admin_change(text,jsonb) to authenticated;
create function public.admin_dashboard() returns jsonb language sql stable security invoker set search_path='' as $$ select private.admin_dashboard(); $$;
create function public.admin_change(action text,payload jsonb) returns void language sql security invoker set search_path='' as $$ select private.admin_change(action,payload); $$;
revoke all on function public.admin_dashboard(),public.admin_change(text,jsonb) from public,anon;
grant execute on function public.admin_dashboard(),public.admin_change(text,jsonb) to authenticated;

create function private.valid_draft(content jsonb) returns boolean language sql immutable security invoker set search_path='' as $$
  select jsonb_typeof(content)='object' and octet_length(content::text)<=64000
    and not exists(select 1 from jsonb_each(content) f where f.key not in ('author_name','partner_name','start_date','end_date','epitaph','story','sector_id','plot') or jsonb_typeof(f.value)<>'string')
    and char_length(coalesce(content->>'author_name',''))<=80 and char_length(coalesce(content->>'partner_name',''))<=80
    and char_length(coalesce(content->>'start_date',''))<=10 and char_length(coalesce(content->>'end_date',''))<=10
    and char_length(coalesce(content->>'epitaph',''))<=160 and char_length(coalesce(content->>'story',''))<=12000
    and char_length(coalesce(content->>'sector_id',''))<=40 and char_length(coalesce(content->>'plot',''))<=3;
$$;
revoke all on function private.valid_draft(jsonb) from public,anon;
grant execute on function private.valid_draft(jsonb) to authenticated;
create table public.grave_drafts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  content jsonb not null default '{}'::jsonb check(private.valid_draft(content)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null default(now()+interval '1 month')
);
create index grave_drafts_owner_idx on public.grave_drafts(owner_id);
create index grave_drafts_expiry_idx on public.grave_drafts(expires_at);
alter table public.grave_drafts enable row level security;
revoke all on public.grave_drafts from anon,authenticated;
grant select,delete on public.grave_drafts to authenticated;
grant insert(id,content),update(content) on public.grave_drafts to authenticated;
create policy drafts_read_own on public.grave_drafts for select to authenticated using(owner_id=(select auth.uid()) and expires_at>now());
create policy drafts_insert_own on public.grave_drafts for insert to authenticated with check(owner_id=(select auth.uid()) and expires_at>now());
create policy drafts_update_own on public.grave_drafts for update to authenticated using(owner_id=(select auth.uid()) and expires_at>now()) with check(owner_id=(select auth.uid()) and expires_at>now());
create policy drafts_delete_own on public.grave_drafts for delete to authenticated using(owner_id=(select auth.uid()));
create function private.prepare_draft() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or new.owner_id<>auth.uid() then raise insufficient_privilege using message='draft_owner_required'; end if;
  if tg_op='INSERT' then
    -- One existing profile row serializes concurrent inserts from all tabs/devices.
    perform 1 from public.profiles where id=auth.uid() for update;
    delete from public.grave_drafts where owner_id=auth.uid() and expires_at<=now();
    if (select count(*) from public.grave_drafts where owner_id=auth.uid())>=5 then raise exception 'draft_limit'; end if;
    new.created_at:=now(); new.expires_at:=((now() at time zone 'UTC')+interval '1 month') at time zone 'UTC';
  else
    if old.expires_at<=now() then raise exception 'draft_expired'; end if;
    new.owner_id:=old.owner_id; new.created_at:=old.created_at; new.expires_at:=old.expires_at;
  end if;
  new.updated_at:=now(); return new;
end;
$$;
revoke all on function private.prepare_draft() from public,anon,authenticated;
create trigger draft_limits before insert or update of content on public.grave_drafts for each row execute function private.prepare_draft();

create extension if not exists pg_cron;
select cron.schedule('after-us-expire-drafts','* * * * *','delete from public.grave_drafts where expires_at<=now()');
select cron.schedule('after-us-cron-history-cleanup','0 3 * * *', $$delete from cron.job_run_details where jobid in(select jobid from cron.job where jobname like 'after-us-%') and end_time<now()-interval '7 days'$$);
