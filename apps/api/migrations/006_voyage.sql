-- Модуль рейсов: собственная схема, RLS по арендатору.
create schema if not exists mod_voyage;

create table if not exists mod_voyage.voyage (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  vessel_id uuid not null references core.vessel(id),
  number text not null,
  status text not null default 'planned' check (status in ('planned','in_progress','completed','cancelled')),
  planned_start date,
  planned_end date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, number)
);

create table if not exists mod_voyage.voyage_leg (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  voyage_id uuid not null references mod_voyage.voyage(id) on delete cascade,
  seq int not null,
  from_port_id uuid not null references core.port(id),
  to_port_id uuid not null references core.port(id),
  distance_nm numeric(10,2),
  eta timestamptz,
  etd timestamptz,
  unique (voyage_id, seq)
);

create table if not exists mod_voyage.port_call (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  voyage_id uuid not null references mod_voyage.voyage(id) on delete cascade,
  port_id uuid not null references core.port(id),
  seq int not null,
  arrived_at timestamptz,
  departed_at timestamptz,
  sof jsonb not null default '[]'::jsonb,
  unique (voyage_id, seq)
);

create table if not exists mod_voyage.noon_report (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  voyage_id uuid not null references mod_voyage.voyage(id) on delete cascade,
  reported_at timestamptz not null,
  position_lat numeric(9,6),
  position_lon numeric(9,6),
  speed_kn numeric(6,2),
  distance_nm numeric(10,2),
  rob_mt numeric(12,3),
  consumption_mt numeric(12,3),
  weather text,
  version int not null default 1,
  operation_id uuid unique,
  updated_at timestamptz not null default now()
);
create index if not exists noon_report_voyage_idx on mod_voyage.noon_report(voyage_id, reported_at desc);

grant usage on schema mod_voyage to shipping_app;
grant select, insert, update on all tables in schema mod_voyage to shipping_app;

alter table mod_voyage.voyage enable row level security;
alter table mod_voyage.voyage force row level security;
alter table mod_voyage.voyage_leg enable row level security;
alter table mod_voyage.voyage_leg force row level security;
alter table mod_voyage.port_call enable row level security;
alter table mod_voyage.port_call force row level security;
alter table mod_voyage.noon_report enable row level security;
alter table mod_voyage.noon_report force row level security;

drop policy if exists tenant_isolation on mod_voyage.voyage;
create policy tenant_isolation on mod_voyage.voyage
  using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  with check (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

drop policy if exists tenant_isolation on mod_voyage.voyage_leg;
create policy tenant_isolation on mod_voyage.voyage_leg
  using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  with check (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

drop policy if exists tenant_isolation on mod_voyage.port_call;
create policy tenant_isolation on mod_voyage.port_call
  using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  with check (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

drop policy if exists tenant_isolation on mod_voyage.noon_report;
create policy tenant_isolation on mod_voyage.noon_report
  using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  with check (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);