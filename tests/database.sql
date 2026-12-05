-- Run in SQL Editor as project owner. Every fixture is rolled back.
begin;
create temporary table garden_checks (name text);
grant insert,select on garden_checks to anon,authenticated;
insert into auth.users(id,email) values
('00000000-0000-4000-8000-000000000001','garden-test-one@example.invalid'),
('00000000-0000-4000-8000-000000000002','garden-test-two@example.invalid');
insert into public.profiles(id,display_name) values
('00000000-0000-4000-8000-000000000001','Test One'),
('00000000-0000-4000-8000-000000000002','Test Two');
set local request.jwt.claims = '{"role":"anon"}';
set local request.headers = '{"x-forwarded-for":"198.51.100.23"}';
set local role anon;
do $$
declare gid uuid; n integer;
begin
  select count(*) into n from public.sectors;
  if n <> 9 then raise exception 'Expected 9 sectors'; end if;
  insert into garden_checks values ('nine sectors');
  insert into public.graves(author_name,partner_name,start_date,end_date,sector_id,plot_row,plot_column)
    values ('Test guest','Test partner','2020-01-01','2021-01-01','quiet-rain',0,1) returning id into gid;
  if not exists(select 1 from public.graves where id=gid and owner_id is null) then raise exception 'Guest insert/read failed'; end if;
  insert into garden_checks values ('guest can create and read without login');
  begin
    insert into public.graves(author_name,partner_name,start_date,end_date,sector_id,plot_row,plot_column)
      values('Duplicate','Duplicate','2020-01-01','2021-01-01','quiet-rain',0,1);
    raise exception 'Duplicate address accepted';
  exception when unique_violation then insert into garden_checks values ('duplicate plot rejected'); end;
  begin
    insert into public.graves(author_name,partner_name,start_date,end_date,sector_id,plot_row,plot_column)
      values('Outside','Outside','2020-01-01','2021-01-01','quiet-rain',5,1);
    raise exception 'Outside 5x5 accepted';
  exception when check_violation then insert into garden_checks values ('outside 5x5 rejected'); end;
  begin
    insert into public.graves(author_name,partner_name,start_date,end_date,sector_id,plot_row,plot_column)
      values('Backwards','Dates','2021-01-01','2020-01-01','quiet-rain',0,2);
    raise exception 'Backwards dates accepted';
  exception when check_violation then insert into garden_checks values ('date order enforced'); end;
  begin
    insert into public.graves(author_name,partner_name,start_date,end_date,sector_id,plot_row,plot_column,owner_id)
      values('Forged','Owner','2020-01-01','2021-01-01','quiet-rain',0,2,'00000000-0000-4000-8000-000000000001');
    raise exception 'Forged owner accepted';
  exception when insufficient_privilege then insert into garden_checks values ('owner cannot be forged'); end;
  insert into public.flowers(grave_id,kind,note) values(gid,'daisy',repeat('🌷',400));
  if not exists(select 1 from public.flowers where grave_id=gid and char_length(note)=400) then raise exception '400 codepoints not saved'; end if;
  insert into garden_checks values ('400 Unicode characters accepted');
  begin
    insert into public.flowers(grave_id,kind,note) values(gid,'daisy',repeat('🌷',401));
    raise exception '401 characters accepted';
  exception when check_violation then insert into garden_checks values ('401 Unicode characters rejected'); end;
  insert into public.reports(grave_id,category,details) values(gid,'Личная информация','Test report');
  begin
    perform id from public.reports;
    raise exception 'Reports readable by guest';
  exception when insufficient_privilege then insert into garden_checks values ('reports private'); end;
  begin
    update public.graves set hidden=true where id=gid;
    raise exception 'Guest changed moderation';
  exception when insufficient_privilege then insert into garden_checks values ('moderation protected'); end;
  begin
    delete from public.flowers where grave_id=gid;
    raise exception 'Guest deleted notes';
  exception when insufficient_privilege then insert into garden_checks values ('notes cannot be deleted by visitor'); end;
end;
$$;
reset role;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';
set local role authenticated;
do $$
declare gid uuid; n integer;
begin
  insert into public.profiles(id,display_name) values('00000000-0000-4000-8000-000000000001','Renamed')
    on conflict(id) do update set id=excluded.id,display_name=excluded.display_name;
  insert into garden_checks values ('own profile upsert works');
  update public.profiles set display_name='Hacked' where id='00000000-0000-4000-8000-000000000002';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'Other profile modified'; end if;
  insert into garden_checks values ('other profile cannot be modified');
  insert into public.graves(author_name,partner_name,start_date,end_date,sector_id,plot_row,plot_column)
    values('Signed user','Partner','2020-01-01','2021-01-01','quiet-rain',0,2) returning id into gid;
  if not exists(select 1 from public.graves where id=gid and owner_id=auth.uid()) then raise exception 'Owner missing'; end if;
  insert into public.flowers(grave_id,kind,note) values(gid,'rose','Signed note');
  if not exists(select 1 from public.flowers where grave_id=gid and author_id=auth.uid()) then raise exception 'Note author missing'; end if;
  insert into garden_checks values ('signed graves and notes linked to account');
end;
$$;
reset role;
set local request.jwt.claims = '{"role":"anon"}';
set local request.headers = '{"x-forwarded-for":"198.51.100.24"}';
set local role anon;
do $$
begin
  for c in 1..3 loop
    insert into public.graves(author_name,partner_name,start_date,end_date,sector_id,plot_row,plot_column)
      values('Rate test','Partner','2020-01-01','2021-01-01','unsent-letters',0,c);
  end loop;
  begin
    insert into public.graves(author_name,partner_name,start_date,end_date,sector_id,plot_row,plot_column)
      values('Fourth','Partner','2020-01-01','2021-01-01','unsent-letters',0,4);
    raise exception 'Rate limit did not reject fourth grave';
  exception when raise_exception then
    if sqlerrm not like 'rate_limit:%' then raise; end if;
    insert into garden_checks values ('fourth hourly grave rejected atomically');
  end;
end;
$$;
reset role;
update public.graves set hidden=true where author_name='Test guest';
set local request.jwt.claims = '{"role":"anon"}';
set local role anon;
do $$
begin
  if exists(select 1 from public.graves where author_name='Test guest') then raise exception 'Hidden grave visible'; end if;
  if exists(select 1 from public.flowers where note=repeat('🌷',400)) then raise exception 'Hidden notes visible'; end if;
  if not exists(select 1 from public.plots where sector_id='quiet-rain' and plot_row=0 and plot_column=1 and occupied) then raise exception 'Hidden place not reserved'; end if;
  insert into garden_checks values ('hidden grave and notes are both inaccessible');
  insert into garden_checks values ('hidden place remains reserved without exposing story');
end;
$$;
reset role;
select name as passed from garden_checks order by name;
rollback;
