-- Роль финансиста для ведения затрат и счетов.
insert into core.role (id, tenant_id, code, name) values
  ('22222222-2222-2222-2222-222222222206','11111111-1111-1111-1111-111111111111','finance','Финансист')
on conflict (tenant_id, code) do nothing;

insert into core.app_user (id, tenant_id, email, full_name) values
  ('33333333-3333-3333-3333-333333333305','11111111-1111-1111-1111-111111111111','finance@demo.shipping','Финансист Демо')
on conflict do nothing;

insert into core.user_role (id, tenant_id, user_id, role_id, scope_type, scope_id) values
  ('44444444-4444-4444-4444-444444444405','11111111-1111-1111-1111-111111111111','33333333-3333-3333-3333-333333333305','22222222-2222-2222-2222-222222222206','tenant', null)
on conflict do nothing;

insert into core.role_permission (tenant_id, role_id, permission_code) values
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222206','finance.read'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222206','finance.write')
on conflict do nothing;