-- Оператор рейса вносит суточный расход топлива; утверждение денег остаётся у финансиста.
insert into core.role_permission (tenant_id, role_id, permission_code) values
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222203','fuel.write')
on conflict do nothing;

insert into core.role_permission (tenant_id, role_id, permission_code) values
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222204','fuel.write')
on conflict do nothing;