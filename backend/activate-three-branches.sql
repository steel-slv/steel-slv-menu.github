-- Replace OWNER_EMAIL with your exact existing user email; do not use any password here.
begin;
do $$
declare owner_id uuid;
begin
  select u.id into owner_id from auth.users u join public.cafe_staff s on s.user_id=u.id
  where lower(u.email)=lower('OWNER_EMAIL');
  if owner_id is null then raise exception 'Existing authorized staff account was not found'; end if;
  insert into public.cafe_branch_staff(user_id,branch_id)
  select owner_id,id from public.cafe_branches where id in ('sohar','qurum','soor')
  on conflict do nothing;
  update public.cafe_branches set enabled=true where id in ('sohar','qurum','soor');
end $$;
commit;
select id,name_en,steel_whatsapp,slv_whatsapp,enabled from public.cafe_branches order by sort_order,id;
