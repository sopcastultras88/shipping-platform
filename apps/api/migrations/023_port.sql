-- Модуль порта и терминала.
create schema if not exists mod_port;

create table if not exists mod_port.berth (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  port_id uuid not null references core.port(id),
  code text not null,
  name text not null,
  length_m numeric(8,2) not null check (length_m > 0),
  max_draft_m numeric(6,2) not null check (max_draft_m > 0),
  specialization text not null check (specialization in ('bulk','container','general','tanker')),
  status text not null default 'active' check (status in ('active','maintenance')),
  unique (tenant_id, port_id, code)
);

create table if not exists mod_port.vessel_call (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  berth_id uuid not null references mod_port.berth(id),
  vessel_id uuid not null references core.vessel(id),
  voyage_id uuid references mod_voyage.voyage(id) on delete set null,
  arrived_at timestamptz not null,
  departed_at timestamptz,
  status text not null default 'planned' check (status in ('planned','berthed','departed','cancelled')),
  created_at timestamptz not null default now()
);

create table if not exists mod_port.cargo_operation (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  vessel_call_id uuid not null references mod_port.vessel_call(id) on delete cascade,
  direction text not null check (direction in ('load','discharge')),
  cargo text not null,
  quantity numeric(14,3) not null check (quantity > 0),
  unit_code text not null references core.unit(code),
  started_at timestamptz not null,
  ended_at timestamptz,
  check (ended_at is null or ended_at > started_at)
);

grant usage on schema mod_port to shipping_app;
grant select, insert, update on all tables in schema mod_port to shipping_app;

alter table mod_port.berth enable row level security;
alter table mod_port.berth force row level security;
alter table mod_port.vessel_call enable row level security;
alter table mod_port.vessel_call force row level security;
alter table mod_port.cargo_operation enable row level security;
alter table mod_port.cargo_operation force row level security;

do $$ declare t text; begin
  foreach t in array array['berth','vessel_call','cargo_operation'] loop
    execute format('drop policy if exists tenant_isolation on mod_port.%I', t);
    execute format('create policy tenant_isolation on mod_port.%I using (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid) with check (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid)', t);
  end loop;
end $$;

insert into core.permission (code, description) values
  ('port.read', 'Чтение причалов и судозаходов'),
  ('port.write', 'Ведение судозаходов и грузовых операций'),
  ('port.approve', 'Утверждение судозаходов и закрытие периода')
on conflict (code) do nothing;

insert into core.role_permission (tenant_id, role_id, permission_code) values
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222201','port.read'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222201','port.write'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222201','port.approve'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222202','port.read'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222202','port.approve'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222203','port.read'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222203','port.write'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222204','port.read')
on conflict do nothing;

insert into mod_port.berth (tenant_id, port_id, code, name, length_m, max_draft_m, specialization)
select '11111111-1111-1111-1111-111111111111', p.id, v.code, v.name, v.len, v.draft, v.spec
from core.port p, (values
  ('B1','Причал 1', 220, 9.5, 'bulk'),
  ('B2','Причал 2', 260, 11.0, 'container'),
  ('B3','Причал 3', 180, 7.5, 'general')
) as v(code, name, len, draft, spec)
where p.locode = 'AZBAK'
on conflict do nothing;