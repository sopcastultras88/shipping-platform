-- Администратор тенанта получает все объявленные права.
insert into core.role_permission (tenant_id, role_id, permission_code)
select '11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222201', p.code
from core.permission p
on conflict do nothing;