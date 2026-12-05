-- Transactional fixtures only. No real Google user, email, or public content is created.
begin;
create temporary table account_checks(name text);
grant insert,select on account_checks to anon,authenticated;
insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values
('00000000-0000-4000-8000-000000000011','owner@garden-test.invalid',now(),'{}'),
('00000000-0000-4000-8000-000000000012','admin@garden-test.invalid',now(),'{}'),
('00000000-0000-4000-8000-000000000013','visitor@garden-test.invalid',now(),'{"role":"admin","email":"owner@garden-test.invalid","provider":"google"}'),
('00000000-0000-4000-8000-000000000014','password-owner@garden-test.invalid',now(),'{}');
insert into auth.identities(provider_id,user_id,identity_data,provider) select id::text,id,jsonb_build_object('sub',id::text,'email',email,'email_verified',true),'google' from auth.users where id in('00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000013');
insert into public.profiles(id,display_name) values('00000000-0000-4000-8000-000000000011','Owner'),('00000000-0000-4000-8000-000000000012','Admin'),('00000000-0000-4000-8000-000000000013','Visitor'),('00000000-0000-4000-8000-000000000014','Password');
insert into private.admin_accounts(email,is_owner) values('owner@garden-test.invalid',true),('admin@garden-test.invalid',false),('password-owner@garden-test.invalid',true);
set local request.jwt.claims='{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000013","user_metadata":{"role":"admin"}}';
set local role authenticated;
do $$
begin
  if (public.my_admin_access()->>'admin')::boolean then raise exception 'Metadata granted admin access';end if;
  begin perform public.admin_dashboard();raise exception 'Visitor read admin dashboard';exception when insufficient_privilege then insert into account_checks values('regular user and forged metadata cannot access admin dashboard');end;
  begin perform public.admin_change('donation','{"url":"https://example.com"}');raise exception 'Visitor changed settings';exception when insufficient_privilege then insert into account_checks values('regular user cannot change settings');end;
  begin insert into public.grave_drafts(content) values('{"unknown":"data"}');raise exception 'Unknown field accepted';exception when check_violation then insert into account_checks values('draft schema rejects unknown fields');end;
  begin update public.profiles set display_name=' ' where id=auth.uid();raise exception 'Empty name accepted';exception when check_violation then insert into account_checks values('blank account name rejected');end;
  for n in 1..5 loop insert into public.grave_drafts(content) values(jsonb_build_object('author_name','Visitor','story','Draft '||n));end loop;
  begin insert into public.grave_drafts(content) values('{"story":"sixth"}');raise exception 'Sixth draft allowed';exception when raise_exception then if sqlerrm<>'draft_limit' then raise;end if;insert into account_checks values('sixth active draft rejected');end;
  begin insert into public.grave_drafts(content,owner_id) values('{}','00000000-0000-4000-8000-000000000011');raise exception 'Forged draft owner accepted';exception when insufficient_privilege then insert into account_checks values('draft ownership cannot be forged');end;
  begin update public.grave_drafts set expires_at=now()+interval '1 year';raise exception 'Expiry writable';exception when insufficient_privilege then insert into account_checks values('draft expiry cannot be extended by client');end;
  insert into public.graves(author_name,partner_name,start_date,end_date,sector_id,plot_row,plot_column) values('Visitor','Partner','2020-01-01','2021-01-01','quiet-rain',0,1);
  insert into public.flowers(grave_id,kind,note) select id,'rose','My note' from public.graves where author_name='Visitor';
  insert into public.reports(grave_id,category,details) select id,'Иное','Private report' from public.graves where author_name='Visitor';
  if (select count(*) from public.reports where details='Private report')<>1 then raise exception 'Own report not readable';end if;
  insert into account_checks values('user can read own reports and statuses');
end;
$$;
reset role;
update public.grave_drafts set expires_at=now()+interval '1 day' where owner_id='00000000-0000-4000-8000-000000000013';
set local role authenticated;
do $$begin update public.grave_drafts set content=content||'{"epitaph":"Edited"}'::jsonb;if exists(select 1 from public.grave_drafts where expires_at<>now()+interval '1 day') then raise exception 'Editing extended expiry';end if;insert into account_checks values('editing preserves original draft expiry');end;$$;
reset role;
-- Changing expiry is a privileged fixture operation; the client has no grant for it.
update public.grave_drafts set expires_at=now()-interval '1 minute' where id=(select id from public.grave_drafts where owner_id='00000000-0000-4000-8000-000000000013' limit 1);
set local role authenticated;
do $$
begin
  if(select count(*) from public.grave_drafts)<>4 then raise exception 'Expired draft still readable';end if;
  insert into public.grave_drafts(content) values('{"story":"replacement"}');
  if(select count(*) from public.grave_drafts)<>5 then raise exception 'Expired slot not reused';end if;
  insert into account_checks values('expired drafts hidden and do not consume a slot');
end;
$$;
reset role;
set local request.jwt.claims='{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000012"}';
set local role authenticated;
do $$
begin
  if not(public.my_admin_access()->>'admin')::boolean or(public.my_admin_access()->>'owner')::boolean then raise exception 'Additional admin role incorrect';end if;
  if exists(select 1 from public.grave_drafts) then raise exception 'Another user read drafts';end if;
  if exists(select 1 from public.reports) then raise exception 'Another user read private reports';end if;
  insert into account_checks values('other accounts cannot read drafts or reports through normal API');
  perform public.admin_change('donation','{"url":"https://example.com/donate"}');
  if(public.admin_dashboard()->>'donation_url')<>'https://example.com/donate' then raise exception 'Settings update failed';end if;
  insert into account_checks values('allowed Google admin can configure donation URL');
  begin perform public.admin_change('add_admin','{"email":"extra@garden-test.invalid"}');raise exception 'Additional admin granted access';exception when insufficient_privilege then insert into account_checks values('only owner can manage admin allowlist');end;
  begin perform public.admin_change('donation','{"url":"javascript:alert(1)"}');raise exception 'Unsafe URL accepted';exception when check_violation then insert into account_checks values('unsafe donation URL rejected in database');end;
end;
$$;
reset role;
set local request.jwt.claims='{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000011"}';
delete from public.profiles where id='00000000-0000-4000-8000-000000000011';
set local role authenticated;
do $$begin if(public.my_admin_access()->>'admin')::boolean then raise exception 'Incomplete profile granted admin';end if;insert into public.profiles(id,display_name)values(auth.uid(),'Chosen name');if not(public.my_admin_access()->>'owner')::boolean then raise exception 'Completed profile not recognized';end if;insert into account_checks values('owner must choose a name before admin access');end;$$;
reset role;
set local role authenticated;
do $$
declare gid uuid;
begin
  perform public.admin_change('add_admin','{"email":" EXTRA@garden-test.invalid "}');
  if not exists(select 1 from jsonb_array_elements(public.admin_dashboard()->'accounts') a where a->>'email'='extra@garden-test.invalid') then raise exception 'Admin not added';end if;
  perform public.admin_change('remove_admin','{"email":"extra@garden-test.invalid"}');
  insert into account_checks values('owner can add and revoke additional Google accounts');
  begin perform public.admin_change('remove_admin','{"email":"owner@garden-test.invalid"}');raise exception 'Owner removed';exception when raise_exception then if sqlerrm<>'owner_cannot_be_removed' then raise;end if;insert into account_checks values('owner cannot be removed through UI API');end;
  select id into gid from public.graves where author_name='Visitor';
  perform public.admin_change('visibility',jsonb_build_object('id',gid,'hidden',true));
  if not exists(select 1 from jsonb_array_elements(public.admin_dashboard()->'graves') g where g->>'id'=gid::text and (g->>'hidden')::boolean) then raise exception 'Moderation did not hide grave';end if;
  insert into account_checks values('admin can moderate hidden graves');
end;
$$;
reset role;
set local request.jwt.claims='{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000014"}';
set local role authenticated;
do $$begin if(public.my_admin_access()->>'admin')::boolean then raise exception 'Password-only account accepted';end if;insert into account_checks values('allowlisted account still requires verified Google identity');end;$$;
reset role;
set local request.jwt.claims='{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000013"}';
set local role authenticated;
do $$begin if(select count(*) from public.flowers where note='My note')<>1 then raise exception 'Own note lost after moderation';end if;insert into account_checks values('own flower and note history survives moderation');end;$$;
reset role;
select name as passed from account_checks order by name;
rollback;
