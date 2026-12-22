-- Fill all placeholders before running. For a Steel-only branch replace the SLV phone string with SQL NULL. The phone format is country code + number, digits only.
-- Create the staff user in Supabase Authentication > Users first. Do not reuse another branch's email unless intended.
begin;
insert into public.cafe_branches(id,name_en,name_ar,steel_whatsapp,slv_whatsapp,enabled,sort_order)
values ('YOUR-BRANCH-ID','YOUR BRANCH NAME','YOUR ARABIC BRANCH NAME','YOUR_STEEL_WHATSAPP','YOUR_SLV_WHATSAPP',false,20);
-- Replace exact staff email and the branch ID twice below.
insert into public.cafe_branch_staff(user_id,branch_id)
select id,'YOUR-BRANCH-ID' from auth.users where lower(email)=lower('YOUR_STAFF_EMAIL')
on conflict do nothing;
-- Enable only if there is an assigned account.
update public.cafe_branches set enabled=true where id='YOUR-BRANCH-ID'
and exists(select 1 from public.cafe_branch_staff s where s.branch_id='YOUR-BRANCH-ID');
commit;
select id,name_en,enabled from public.cafe_branches order by sort_order,id;
