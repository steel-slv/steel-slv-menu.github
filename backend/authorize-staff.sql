-- Replace the email in this query with the exact Supabase Auth user email.
-- First create this person in Authentication > Users, then run this query.
-- Staff access is not granted to arbitrary signed-in accounts.
insert into public.cafe_staff(user_id)
select id from auth.users where lower(email)=lower('REPLACE_WITH_STAFF_EMAIL')
on conflict(user_id) do nothing;
-- Verify the authorized staff accounts; SQL Editor only.
select u.email from public.cafe_staff s join auth.users u on u.id=s.user_id;
