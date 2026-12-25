-- Staff self-registration and owner-only waiter approvals.
-- Run ONCE in the existing Steel/SLV project AFTER branch-migration.sql.
-- This migration never grants menu editing, alters existing users, or stores passwords.
begin;

create table if not exists public.cafe_waiter_owners (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.cafe_waiter_owners enable row level security;
revoke all on public.cafe_waiter_owners from public, anon, authenticated;

create table if not exists public.cafe_waiter_registrations (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (length(trim(display_name)) between 2 and 80),
  requested_branch text not null references public.cafe_branches(id),
  assigned_branch text references public.cafe_branches(id),
  status text not null default 'pending' check (status in ('pending','approved','rejected','disabled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  reviewed_by uuid references auth.users(id) on delete set null,
  constraint cafe_waiter_registration_branch_status check (
    (status='approved' and assigned_branch is not null)
    or (status<>'approved' and assigned_branch is null)
  )
);
alter table public.cafe_waiter_registrations enable row level security;
revoke all on public.cafe_waiter_registrations from public, anon, authenticated;

create or replace function public.cafe_waiter_is_owner()
returns boolean language sql stable security definer set search_path=''
as $$
  select exists (
    select 1 from public.cafe_waiter_owners o
    join auth.users u on u.id=o.user_id
    where o.user_id=auth.uid() and u.email_confirmed_at is not null
  );
$$;
revoke all on function public.cafe_waiter_is_owner() from public,anon,authenticated;
grant execute on function public.cafe_waiter_is_owner() to authenticated;

-- The public sign-up button is shown only after the owner has configured access.
create or replace function public.cafe_waiter_registration_enabled()
returns boolean language sql stable security definer set search_path=''
as $$
  select exists (
    select 1 from public.cafe_waiter_owners o
    join auth.users u on u.id=o.user_id where u.email_confirmed_at is not null
  ) and exists (select 1 from public.cafe_branches b where b.enabled);
$$;
revoke all on function public.cafe_waiter_registration_enabled() from public,anon,authenticated;
grant execute on function public.cafe_waiter_registration_enabled() to anon,authenticated;

create or replace function public.cafe_waiter_submit_registration(p_name text,p_branch text)
returns text language plpgsql security definer set search_path=''
as $$
declare v_user uuid := auth.uid(); v_status text;
begin
  if v_user is null or not exists(select 1 from auth.users u where u.id=v_user and u.email_confirmed_at is not null and u.email is not null) then
    raise exception 'Verified email is required' using errcode='42501';
  end if;
  if not public.cafe_waiter_registration_enabled() then
    raise exception 'Staff registration is not enabled';
  end if;
  if p_name is null or pg_catalog.length(pg_catalog.btrim(p_name)) not between 2 and 80 then
    raise exception 'Enter a staff name between 2 and 80 characters';
  end if;
  if p_branch is null or not exists(select 1 from public.cafe_branches b where b.id=p_branch and b.enabled) then
    raise exception 'Select an enabled branch';
  end if;
  -- Preserve existing staff memberships and roles. Only unassigned users request access.
  if exists(select 1 from public.cafe_branch_staff s where s.user_id=v_user) then
    raise exception 'This account already has waiter access';
  end if;
  insert into public.cafe_waiter_registrations(user_id,display_name,requested_branch)
  values(v_user,pg_catalog.btrim(p_name),p_branch)
  on conflict(user_id) do nothing;
  select r.status into v_status from public.cafe_waiter_registrations r where r.user_id=v_user;
  return v_status; -- Re-registering cannot reset a rejection or revocation.
end;
$$;
revoke all on function public.cafe_waiter_submit_registration(text,text) from public,anon,authenticated;
grant execute on function public.cafe_waiter_submit_registration(text,text) to authenticated;

create or replace function public.cafe_waiter_my_registration()
returns table(display_name text,requested_branch text,assigned_branch text,status text,created_at timestamptz)
language sql stable security definer set search_path=''
as $$
  select r.display_name,r.requested_branch,r.assigned_branch,r.status,r.created_at
  from public.cafe_waiter_registrations r where r.user_id=auth.uid();
$$;
revoke all on function public.cafe_waiter_my_registration() from public,anon,authenticated;
grant execute on function public.cafe_waiter_my_registration() to authenticated;

-- Only an explicitly bootstrapped owner may read the email/name register.
create or replace function public.cafe_waiter_owner_list()
returns table(user_id uuid,email text,display_name text,requested_branch text,assigned_branch text,status text,created_at timestamptz,updated_at timestamptz)
language plpgsql stable security definer set search_path=''
as $$
begin
  if not public.cafe_waiter_is_owner() then
    raise exception 'Owner access required' using errcode='42501';
  end if;
  return query select r.user_id,u.email::text,r.display_name,r.requested_branch,r.assigned_branch,r.status,r.created_at,r.updated_at
    from public.cafe_waiter_registrations r join auth.users u on u.id=r.user_id
    order by (r.status='pending') desc,r.created_at desc;
end;
$$;
revoke all on function public.cafe_waiter_owner_list() from public,anon,authenticated;
grant execute on function public.cafe_waiter_owner_list() to authenticated;

create or replace function public.cafe_waiter_owner_review(p_user_id uuid,p_action text,p_branch text default null)
returns text language plpgsql security definer set search_path=''
as $$
declare v_status text; v_new_status text;
begin
  if not public.cafe_waiter_is_owner() then
    raise exception 'Owner access required' using errcode='42501';
  end if;
  if p_user_id is null or exists(select 1 from public.cafe_waiter_owners o where o.user_id=p_user_id) then
    raise exception 'Owner accounts must be managed through Supabase';
  end if;
  select r.status into v_status from public.cafe_waiter_registrations r where r.user_id=p_user_id for update;
  if not found then raise exception 'Registration not found'; end if;
  if p_action='approve' then
    if p_branch is null or not exists(select 1 from public.cafe_branches b where b.id=p_branch and b.enabled) then
      raise exception 'Select an enabled branch';
    end if;
    if not exists(select 1 from auth.users u where u.id=p_user_id and u.email_confirmed_at is not null) then
      raise exception 'Staff email must be verified';
    end if;
    -- One selected branch for self-registered waiter accounts; no menu-admin grant.
    delete from public.cafe_branch_staff s where s.user_id=p_user_id;
    insert into public.cafe_branch_staff(user_id,branch_id) values(p_user_id,p_branch)
      on conflict(user_id,branch_id) do nothing;
    v_new_status:='approved';
  elsif p_action='reject' and v_status='pending' then
    delete from public.cafe_branch_staff s where s.user_id=p_user_id;
    v_new_status:='rejected';
  elsif p_action='disable' and v_status='approved' then
    delete from public.cafe_branch_staff s where s.user_id=p_user_id;
    v_new_status:='disabled';
  else
    raise exception 'Invalid action for current status';
  end if;
  update public.cafe_waiter_registrations r set status=v_new_status,
    assigned_branch=case when v_new_status='approved' then p_branch else null end,
    reviewed_by=auth.uid(),updated_at=now()
    where r.user_id=p_user_id;
  return v_new_status;
end;
$$;
revoke all on function public.cafe_waiter_owner_review(uuid,text,text) from public,anon,authenticated;
grant execute on function public.cafe_waiter_owner_review(uuid,text,text) to authenticated;

commit;

-- Expected: false until a verified owner account is explicitly assigned.
select public.cafe_waiter_registration_enabled() as registration_enabled;
