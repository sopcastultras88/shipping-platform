-- Демонстрационный сквозной сценарий: рейс в работе с ногами, заходом, отчётом и топливом.
insert into core.module_install (tenant_id, module_id, version, state)
select '11111111-1111-1111-1111-111111111111', m.id, m.version, 'active'
from core.module m where m.id in ('voyage-ops','fuel-ops')
on conflict (tenant_id, module_id) do update set state = 'active';

insert into mod_voyage.voyage (id, tenant_id, vessel_id, number, status, planned_start, planned_end)
select '55555555-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', v.id, 'VOY-2026-100', 'in_progress', '2026-12-08', '2026-12-18'
from core.vessel v where v.imo = '9700005'
on conflict (tenant_id, number) do nothing;

insert into mod_voyage.voyage_leg (tenant_id, voyage_id, seq, from_port_id, to_port_id, distance_nm)
select '11111111-1111-1111-1111-111111111111', '55555555-0000-0000-0000-000000000001', 1, a.id, b.id, 320
from core.port a, core.port b where a.locode = 'AZBAK' and b.locode = 'KZAKT'
on conflict (voyage_id, seq) do nothing;

insert into mod_voyage.voyage_leg (tenant_id, voyage_id, seq, from_port_id, to_port_id, distance_nm)
select '11111111-1111-1111-1111-111111111111', '55555555-0000-0000-0000-000000000001', 2, a.id, b.id, 480
from core.port a, core.port b where a.locode = 'KZAKT' and b.locode = 'GEPTI'
on conflict (voyage_id, seq) do nothing;

insert into mod_voyage.port_call (tenant_id, voyage_id, seq, port_id, arrived_at, departed_at)
select '11111111-1111-1111-1111-111111111111', '55555555-0000-0000-0000-000000000001', 1, p.id, '2026-12-08T06:00:00Z', '2026-12-08T14:00:00Z'
from core.port p where p.locode = 'AZBAK'
on conflict (voyage_id, seq) do nothing;

insert into mod_voyage.noon_report (tenant_id, voyage_id, reported_at, position_lat, position_lon, speed_kn, distance_nm, rob_mt, consumption_mt, operation_id)
values ('11111111-1111-1111-1111-111111111111', '55555555-0000-0000-0000-000000000001', '2026-12-09T12:00:00Z', 41.2, 50.1, 11.4, 274, 342.5, 12.5, '66666666-0000-0000-0000-000000000001')
on conflict (operation_id) do nothing;

insert into mod_fuel.consumption (tenant_id, voyage_id, vessel_id, day, fuel_type, quantity_mt, operation_id)
select '11111111-1111-1111-1111-111111111111', '55555555-0000-0000-0000-000000000001', v.id, d.day::date, 'VLSFO', d.mt, d.op::uuid
from core.vessel v,
     (values ('2026-12-09', 12.5, '66666666-0000-0000-0000-000000000011'),
             ('2026-12-10', 13.5, '66666666-0000-0000-0000-000000000012')) as d(day, mt, op)
where v.imo = '9700005'
on conflict (voyage_id, day, fuel_type) do nothing;

insert into mod_fuel.bunker_plan (id, tenant_id, voyage_id, vessel_id, port_id, planned_mt, status)
select '77777777-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', '55555555-0000-0000-0000-000000000001', v.id, p.id, 300, 'received'
from core.vessel v, core.port p where v.imo = '9700005' and p.locode = 'AZBAK'
on conflict (id) do nothing;

insert into mod_fuel.bunker_receipt (tenant_id, plan_id, received_mt, density, sulphur_pct, received_at, operation_id)
values ('11111111-1111-1111-1111-111111111111', '77777777-0000-0000-0000-000000000001', 295.5, 0.991, 0.48, '2026-12-08T10:00:00Z', '66666666-0000-0000-0000-000000000021')
on conflict (operation_id) do nothing;