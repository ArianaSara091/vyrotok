-- One owner. The earliest admin becomes owner if none exists yet.

update profiles set role = 'owner'
where user_id = (
  select user_id from profiles
  where role = 'admin'
  order by created_at asc
  limit 1
)
and not exists (select 1 from profiles where role = 'owner');
