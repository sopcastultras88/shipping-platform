-- Модуль топлива.
create schema if not exists mod_fuel;

create table if not exists mod_fuel.bunker_plan (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  voyage_id uuid not null references mod_voyage.voyage(id) on delete cascade,
  vessel_id uuid not null references core.vessel(id),
  port_id uuid references core.port(id),
  planned_mt numeric(12,3) not null check (planned_mt > 0),
  status text not null default 'planned' check (status in ('planned','ordered','received','cancelled')),
  created_at timestamptz not null default now()
);

create table if not exists mod_fuel.bunker_receipt (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  plan_id uuid not null references mod_fuel.bunker_plan(id) on delete cascade,
  received_mt numeric(12,3) not null check (received_mt > 0),
  density numeric(8,4),
  sulphur_pct numeric(5,3),
  received_at timestamptz not null default now(),
  operation_id uuid unique
);

create table if not exists mod_fuel.rob_reading (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  vessel_id uuid not null references core.vessel(id),
  tank text not null,
  fuel_type text not null check (fuel_type in ('HFO','VLSFO','MGO','LSMGO')),
  quantity_mt numeric(12,3) not null check (quantity_mt >= 0),
  reading_at timestamptz not null default now(),
  operation_id uuid unique
);

create table if not exists mod_fuel.consumption (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  voyage_id uuid not null references mod_voyage.voyage(id) on delete cascade,
  vessel_id uuid not null references core.vessel(id),
  day date not null,
  fuel_type text not null check (fuel_type in ('HFO','VLSFO','MGO','LSMGO')),
  quantity_mt numeric(12,3) not null check (quantity_mt >= 0),
  operation_id uuid unique,
  unique (voyage_id, day, fuel_type)
);

grant usage on schema mod_fuel to shipping_app;
grant select, insert, update on all tables in schema mod_fuel to shipping_app;

alter table mod_fuel.bunker_plan enable row level security;
alter table mod_fuel.bunker_plan force row level security;
alter table mod_fuel.bunker_receipt enable row level security;
alter table mod_fuel.bunker_receipt force row level security;
alter table mod_fuel.rob_reading enable row level security;
alter table mod_fuel.rob_reading force row level security;
alter table mod_fuel.consumption enable row level security;
alter table mod_fuel.consumption force row level security;

drop policy if exists tenant_isolation on mod_fuel.bunker_plan;
create policy tenant_isolation on mod_fuel.bunker_plan
  using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  with check (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

drop policy if exists tenant_isolation on mod_fuel.bunker_receipt;
create policy tenant_isolation on mod_fuel.bunker_receipt
  using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  with check (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

drop policy if exists tenant_isolation on mod_fuel.rob_reading;
create policy tenant_isolation on mod_fuel.rob_reading
  using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  with check (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

drop policy if exists tenant_isolation on mod_fuel.consumption;
create policy tenant_isolation on mod_fuel.consumption
  using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  with check (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

insert into core.role_permission (tenant_id, role_id, permission_code)
select '11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222201', p.code
from core.permission p where p.code in ('fuel.read','fuel.write')
on conflict do nothing;