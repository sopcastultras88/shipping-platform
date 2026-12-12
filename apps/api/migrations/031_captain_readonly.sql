-- Капитан остаётся только на чтении: расход топлива вносит оператор рейса.
delete from core.role_permission
 where role_id = '22222222-2222-2222-2222-222222222204'
   and permission_code = 'fuel.write';