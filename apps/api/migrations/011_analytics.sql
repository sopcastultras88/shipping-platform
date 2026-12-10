-- Аналитика: представления модулей как публичный контракт чтения.
create or replace view mod_voyage.v_voyage_stats with (security_invoker = true) as
select tenant_id,
       count(*)::int as total,
       count(*) filter (where status = 'in_progress')::int as active,
       count(*) filter (where status = 'completed')::int as completed,
       count(distinct vessel_id) filter (where status = 'in_progress')::int as vessels_in_voyage
from mod_voyage.voyage
group by tenant_id;

create or replace view mod_voyage.v_leg_distance with (security_invoker = true) as
select l.tenant_id, l.voyage_id, sum(l.distance_nm)::numeric(12,2) as distance_nm
from mod_voyage.voyage_leg l
group by l.tenant_id, l.voyage_id;

create or replace view mod_fuel.v_fuel_totals with (security_invoker = true) as
select tenant_id, voyage_id, sum(quantity_mt)::numeric(12,3) as consumption_mt
from mod_fuel.consumption
group by tenant_id, voyage_id;

grant select on mod_voyage.v_voyage_stats, mod_voyage.v_leg_distance, mod_fuel.v_fuel_totals to shipping_app;

insert into core.permission (code, description) values
  ('analytics.read', 'Чтение аналитики'),
  ('core.integration.write', 'Запись в интеграционный шлюз')
on conflict (code) do nothing;

insert into core.role_permission (tenant_id, role_id, permission_code) values
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222201','analytics.read'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222201','core.integration.write'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222202','analytics.read'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222203','analytics.read')
on conflict do nothing;