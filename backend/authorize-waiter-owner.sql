-- Run in the Supabase SQL Editor AFTER waiter-registration.sql.
-- Use an EXISTING CONFIRMED Auth account which belongs to the actual owner.
-- Replace the placeholder locally in Supabase; do not commit personal emails or passwords.
do $$
declare v_email text := 'REPLACE_WITH_OWNER_EMAIL'; v_id uuid;
begin
  if v_email='REPLACE_WITH_OWNER_EMAIL' then raise exception 'Replace with the confirmed owner email first'; end if;
  select u.id into strict v_id from auth.users u where lower(u.email)=lower(trim(v_email)) and u.email_confirmed_at is not null;
  insert into public.cafe_waiter_owners(user_id) values(v_id) on conflict(user_id) do nothing;
end $$;
select u.email,o.created_at from public.cafe_waiter_owners o join auth.users u on u.id=o.user_id;
select public.cafe_waiter_registration_enabled() as registration_enabled;
