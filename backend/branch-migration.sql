-- Steel & SLV multi-branch migration. Run once in the EXISTING Steel/SLV Supabase project.
-- Existing unlabelled calls and existing staff are assigned to Sohar (the legacy location).
-- Shared Steel and SLV menus, photos, and menu-admin permissions are unchanged.
begin;
create table if not exists public.cafe_branches (
  id text primary key check (id ~ '^[a-z0-9][a-z0-9-]{0,49}$'),
  name_en text not null check (length(trim(name_en)) between 1 and 100),
  name_ar text not null check (length(trim(name_ar)) between 1 and 100),
  steel_whatsapp text check (steel_whatsapp is null or steel_whatsapp ~ '^[1-9][0-9]{7,14}$'),
  slv_whatsapp text check (slv_whatsapp is null or slv_whatsapp ~ '^[1-9][0-9]{7,14}$'),
  enabled boolean not null default false,
  sort_order integer not null default 100,
  constraint cafe_branch_enabled_phone check (not enabled or steel_whatsapp is not null)
);
alter table public.cafe_branches drop constraint if exists cafe_branches_check;
alter table public.cafe_branches drop constraint if exists cafe_branch_enabled_phone;
alter table public.cafe_branches add constraint cafe_branch_enabled_phone check (not enabled or steel_whatsapp is not null);
alter table public.cafe_branches enable row level security;
revoke all on public.cafe_branches from public,anon,authenticated;
grant select on public.cafe_branches to anon,authenticated;
drop policy if exists cafe_public_enabled_branches on public.cafe_branches;
create policy cafe_public_enabled_branches on public.cafe_branches for select to anon,authenticated using (enabled);

-- Known phone numbers supplied by the owner. Qurum and Soor stay disabled until staff access is assigned.
-- NULL SLV phone means Steel-only branch. This is explicitly configurable in cafe_branches.
insert into public.cafe_branches(id,name_en,name_ar,steel_whatsapp,slv_whatsapp,enabled,sort_order)
values ('sohar','Sohar','صحار','96897522597',null,true,10),
       ('qurum','Qurum','القرم','96894950039','96894950039',false,20),
       ('soor','Soor','صور','96897254100','96897254100',false,30)
on conflict(id) do update set
  name_en=excluded.name_en,name_ar=excluded.name_ar,steel_whatsapp=excluded.steel_whatsapp,slv_whatsapp=excluded.slv_whatsapp,sort_order=excluded.sort_order;

create table if not exists public.cafe_branch_staff (
  user_id uuid not null references auth.users(id) on delete cascade,
  branch_id text not null references public.cafe_branches(id) on delete cascade,
  primary key(user_id,branch_id)
);
alter table public.cafe_branch_staff enable row level security;
revoke all on public.cafe_branch_staff from public,anon,authenticated;

-- Preserve access for existing staff on the original branch only.
-- Do not give newly created branch users menu-admin privileges unless intended.
-- The first migration backfills existing staff, and later reruns do not restore removed assignments.
do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='cafe_waiter_calls' and column_name='branch_id') then
    insert into public.cafe_branch_staff(user_id,branch_id)
      select s.user_id,'sohar' from public.cafe_staff s on conflict do nothing;
  end if;
end $$;

create or replace function public.cafe_is_branch_staff(p_branch text)
returns boolean language sql stable security definer set search_path=''
as $$
  select exists (
    select 1 from public.cafe_branch_staff s join public.cafe_branches b on b.id=s.branch_id
    where s.user_id=auth.uid() and s.branch_id=p_branch and b.enabled
  );
$$;
revoke all on function public.cafe_is_branch_staff(text) from public,anon,authenticated;
grant execute on function public.cafe_is_branch_staff(text) to authenticated;

create or replace function public.cafe_counter_branches()
returns table(id text,name_en text,name_ar text)
language sql stable security definer set search_path=''
as $$
  select b.id,b.name_en,b.name_ar
    from public.cafe_branches b join public.cafe_branch_staff s on s.branch_id=b.id
    where b.enabled and s.user_id=auth.uid()
    order by b.sort_order,b.id;
$$;
revoke all on function public.cafe_counter_branches() from public,anon,authenticated;
grant execute on function public.cafe_counter_branches() to authenticated;

alter table public.cafe_waiter_calls add column if not exists branch_id text;
update public.cafe_waiter_calls set branch_id='sohar' where branch_id is null;
alter table public.cafe_waiter_calls alter column branch_id set not null;
alter table public.cafe_waiter_calls alter column branch_id set default 'sohar';
do $$
begin
  if not exists (select 1 from pg_constraint where conrelid='public.cafe_waiter_calls'::regclass and conname='cafe_waiter_calls_branch_fk') then
    alter table public.cafe_waiter_calls add constraint cafe_waiter_calls_branch_fk
      foreign key (branch_id) references public.cafe_branches(id);
  end if;
end $$;

drop index if exists public.cafe_waiter_one_active;
drop index if exists public.cafe_waiter_latest;
create unique index if not exists cafe_waiter_one_active_branch
  on public.cafe_waiter_calls(branch_id,brand,table_number) where status in ('pending','accepted');
create index if not exists cafe_waiter_latest_branch
  on public.cafe_waiter_calls(branch_id,brand,table_number,created_at desc);
create index if not exists cafe_waiter_branch_status_created
  on public.cafe_waiter_calls(branch_id,status,created_at);

alter table public.cafe_waiter_calls enable row level security;
revoke all on public.cafe_waiter_calls from public,anon,authenticated;
grant select on public.cafe_waiter_calls to authenticated;
drop policy if exists cafe_staff_waiter_read on public.cafe_waiter_calls;
drop policy if exists cafe_branch_waiter_read on public.cafe_waiter_calls;
create policy cafe_branch_waiter_read on public.cafe_waiter_calls for select to authenticated
  using (public.cafe_is_branch_staff(branch_id));

-- Public guest calls must specify a known enabled branch; no direct table writes.
create or replace function public.cafe_call_waiter_at_branch(p_branch text,p_brand text,p_table integer)
returns text language plpgsql security definer set search_path=''
as $$
begin
  if p_branch is null or not exists(select 1 from public.cafe_branches b where b.id=p_branch and b.enabled and
      (case when p_brand='steel' then b.steel_whatsapp when p_brand='slv' then b.slv_whatsapp else null end) is not null)
    or p_brand is null or p_brand not in ('steel','slv')
    or p_table is null or p_table not between 1 and 100 then
    raise exception 'Invalid branch, brand or table';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(p_branch), p_table + case when p_brand='slv' then 100 else 0 end);
  if exists(select 1 from public.cafe_waiter_calls where branch_id=p_branch and brand=p_brand and table_number=p_table and status in ('pending','accepted')) then return 'already'; end if;
  if exists(select 1 from public.cafe_waiter_calls where branch_id=p_branch and brand=p_brand and table_number=p_table and created_at>now()-interval '30 seconds') then return 'cooldown'; end if;
  insert into public.cafe_waiter_calls(branch_id,brand,table_number) values (p_branch,p_brand,p_table);
  return 'sent';
end;
$$;
revoke all on function public.cafe_call_waiter_at_branch(text,text,integer) from public,anon,authenticated;
grant execute on function public.cafe_call_waiter_at_branch(text,text,integer) to anon,authenticated;

-- Only the selected branch's assigned staff may accept or complete a call.
create or replace function public.cafe_set_waiter_status_at_branch(p_branch text,p_id bigint,p_status text)
returns boolean language plpgsql security definer set search_path=''
as $$
begin
  if not public.cafe_is_branch_staff(p_branch) then raise exception 'Not authorized for this branch' using errcode='42501'; end if;
  if p_status is null or p_status not in ('accepted','completed') then raise exception 'Invalid status'; end if;
  update public.cafe_waiter_calls set status=p_status,updated_at=now()
    where id=p_id and branch_id=p_branch and ((status='pending' and p_status='accepted') or (status in ('pending','accepted') and p_status='completed'));
  return found;
end;
$$;
revoke all on function public.cafe_set_waiter_status_at_branch(text,bigint,text) from public,anon,authenticated;
grant execute on function public.cafe_set_waiter_status_at_branch(text,bigint,text) to authenticated;

-- Reject legacy branchless requests. The old single-branch page must be refreshed after deployment;
-- never infer a location for a branchless waiter call.
create or replace function public.cafe_call_waiter(p_brand text,p_table integer)
returns text language plpgsql security definer set search_path=''
as $$ begin raise exception 'Select a branch first. Refresh the menu page.'; end; $$;
revoke all on function public.cafe_call_waiter(text,integer) from public,anon,authenticated;
grant execute on function public.cafe_call_waiter(text,integer) to anon,authenticated;

-- Legacy counter status route is restricted to the original branch.
create or replace function public.cafe_set_waiter_status(p_id bigint,p_status text)
returns boolean language sql security definer set search_path=''
as $$ select public.cafe_set_waiter_status_at_branch('sohar',p_id,p_status); $$;
revoke all on function public.cafe_set_waiter_status(bigint,text) from public,anon,authenticated;
grant execute on function public.cafe_set_waiter_status(bigint,text) to authenticated;

do $$
begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime') and not exists (
    select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='cafe_waiter_calls'
  ) then alter publication supabase_realtime add table public.cafe_waiter_calls; end if;
end $$;
commit;

select id,name_en,steel_whatsapp,slv_whatsapp,enabled from public.cafe_branches order by sort_order,id;
