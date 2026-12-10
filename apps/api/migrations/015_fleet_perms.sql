-- Капитан видит техэксплуатацию, но не ведёт её.
delete from core.role_permission
where tenant_id = '11111111-1111-1111-1111-111111111111'
  and role_id = '22222222-2222-2222-2222-222222222204'
  and permission_code = 'fleet.write';