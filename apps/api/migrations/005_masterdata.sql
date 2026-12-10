-- Мастер-данные: суда, порты, контрагенты, валюты, единицы.
create table if not exists core.vessel (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  name text not null,
  imo char(7) not null,
  flag_country text not null,
  class_society text,
  vessel_type text not null check (vessel_type in ('bulk','tanker','container','general','river')),
  gross_tonnage numeric(10,2),
  deadweight numeric(10,2),
  year_built int check (year_built between 1950 and 2100),
  status text not null default 'active' check (status in ('active','laid_up','sold')),
  created_at timestamptz not null default now(),
  unique (tenant_id, imo)
);

create table if not exists core.port (
  id uuid primary key default gen_random_uuid(),
  locode char(5) not null unique,
  name text not null,
  country text not null,
  lat numeric(9,6) not null,
  lon numeric(9,6) not null
);

create table if not exists core.counterparty (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  name text not null,
  kind text not null check (kind in ('supplier','agent','client','inspector')),
  country text,
  tax_id text,
  created_at timestamptz not null default now(),
  unique (tenant_id, name)
);

create table if not exists core.currency (
  code char(3) primary key,
  name text not null,
  minor_units int not null default 2
);

create table if not exists core.unit (
  code text primary key,
  name text not null,
  dimension text not null check (dimension in ('mass','volume','length','time')),
  factor_to_base numeric(18,6) not null
);

grant select, insert, update on core.vessel, core.counterparty to shipping_app;
grant select on core.port, core.currency, core.unit to shipping_app;

alter table core.vessel enable row level security;
alter table core.vessel force row level security;
alter table core.counterparty enable row level security;
alter table core.counterparty force row level security;

drop policy if exists tenant_isolation on core.vessel;
create policy tenant_isolation on core.vessel
  using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  with check (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

drop policy if exists tenant_isolation on core.counterparty;
create policy tenant_isolation on core.counterparty
  using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  with check (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

insert into core.permission (code, description) values
  ('masterdata.read', 'Чтение справочников'),
  ('masterdata.write', 'Изменение справочников')
on conflict (code) do nothing;

insert into core.role_permission (tenant_id, role_id, permission_code) values
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222201','masterdata.read'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222201','masterdata.write'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222202','masterdata.read'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222203','masterdata.read')
on conflict do nothing;

insert into core.currency (code, name, minor_units) values
  ('AZN','Азербайджанский манат',2),
  ('USD','Доллар США',2),
  ('EUR','Евро',2),
  ('RUB','Российский рубль',2)
on conflict (code) do nothing;

insert into core.unit (code, name, dimension, factor_to_base) values
  ('KG','килограмм','mass',1),
  ('MT','метрическая тонна','mass',1000),
  ('L','литр','volume',1),
  ('M3','кубический метр','volume',1000),
  ('BBL','баррель','volume',158.987)
on conflict (code) do nothing;

insert into core.port (locode, name, country, lat, lon) values
  ('AZBAK','Баку','AZ',40.409264,49.867092),
  ('KZAKT','Актау','KZ',43.651070,51.166470),
  ('GEPTI','Поти','GE',42.146160,41.672500),
  ('RUNVS','Новороссийск','RU',44.723530,37.768610)
on conflict (locode) do nothing;

insert into core.vessel (tenant_id, name, imo, flag_country, class_society, vessel_type, gross_tonnage, deadweight, year_built) values
  ('11111111-1111-1111-1111-111111111111','Caspian Star','9700005','AZ','Bureau Veritas','bulk',32000,56000,2018),
  ('11111111-1111-1111-1111-111111111111','Absheron','9711119','AZ','ClassNK','tanker',28000,49000,2019),
  ('11111111-1111-1111-1111-111111111111','Khazar Wind','9722223','MT','Lloyd''s Register','container',21000,34000,2020),
  ('11111111-1111-1111-1111-111111111111','Baku Bay','9733337','AZ','Russian Maritime Register','general',12000,18000,2015),
  ('11111111-1111-1111-1111-111111111111','Kura River','9744441','AZ','Bureau Veritas','river',4500,7000,2021)
on conflict (tenant_id, imo) do nothing;

insert into core.counterparty (tenant_id, name, kind, country) values
  ('11111111-1111-1111-1111-111111111111','Caspian Marine Agency','agent','AZ'),
  ('11111111-1111-1111-1111-111111111111','Baku Shipyard','supplier','AZ'),
  ('11111111-1111-1111-1111-111111111111','SOCAR Marine','client','AZ'),
  ('11111111-1111-1111-1111-111111111111','ClassNK Baku','inspector','JP')
on conflict (tenant_id, name) do nothing;