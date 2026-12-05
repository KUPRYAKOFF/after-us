-- Apply after schema.sql. Public occupancy reveals no hidden names or stories.
create table public.plots (
  sector_id text not null references public.sectors(id),
  plot_row smallint not null check (plot_row between 0 and 4),
  plot_column smallint not null check (plot_column between 1 and 5),
  occupied boolean not null default false,
  primary key(sector_id,plot_row,plot_column)
);
insert into public.plots(sector_id,plot_row,plot_column,occupied)
select s.id,r,c,exists(select 1 from public.graves g where g.sector_id=s.id and g.plot_row=r and g.plot_column=c)
from public.sectors s cross join generate_series(0,4) r cross join generate_series(1,5) c;
alter table public.plots enable row level security;
revoke all on public.plots from anon,authenticated;
grant select on public.plots to anon,authenticated;
create policy plots_read on public.plots for select to anon,authenticated using(true);
create function private.sync_plot_occupancy() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_op='DELETE' then
    update public.plots set occupied=false where sector_id=old.sector_id and plot_row=old.plot_row and plot_column=old.plot_column;
    return old;
  end if;
  if tg_op='UPDATE' then
    update public.plots set occupied=false where sector_id=old.sector_id and plot_row=old.plot_row and plot_column=old.plot_column;
  end if;
  update public.plots set occupied=true where sector_id=new.sector_id and plot_row=new.plot_row and plot_column=new.plot_column;
  return new;
end;
$$;
revoke all on function private.sync_plot_occupancy() from public,anon,authenticated;
create trigger graves_plot_insert after insert on public.graves for each row execute function private.sync_plot_occupancy();
create trigger graves_plot_delete after delete on public.graves for each row execute function private.sync_plot_occupancy();
create trigger graves_plot_move after update of sector_id,plot_row,plot_column on public.graves for each row execute function private.sync_plot_occupancy();
