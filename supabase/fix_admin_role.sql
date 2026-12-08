begin;

update public.profiles p
set role = 'admin',
    name = coalesce(p.name, 'Administrator'),
    identifier = coalesce(nullif(p.identifier, ''), 'ADMIN'),
    active = true
from auth.users u
where p.user_id = u.id
  and lower(u.email) = 'admin@admin.com';

commit;

select
  u.email,
  p.role,
  p.name,
  p.identifier,
  p.active
from public.profiles p
join auth.users u on u.id = p.user_id
where lower(u.email) = 'admin@admin.com';
