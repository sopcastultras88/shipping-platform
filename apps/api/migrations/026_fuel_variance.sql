-- План расхода топлива по рейсу и порог расхождения в правилах уведомлений.
create table if not exists mod_fuel.voyage_plan (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  voyage_id uuid not null references mod_voyage.voyage(id) on delete cascade,
  fuel_type text not null check (fuel_type in ('HFO','VLSFO','MGO','LSMGO')),
  planned_mt numeric(12,3) not null check (planned_mt > 0),
  created_at timestamptz not null default now(),
  unique (voyage_id, fuel_type)
);

grant select, insert, update on mod_fuel.voyage_plan to shipping_app;
alter table mod_fuel.voyage_plan enable row level security;
alter table mod_fuel.voyage_plan force row level security;
drop policy if exists tenant_isolation on mod_fuel.voyage_plan;
create policy tenant_isolation on mod_fuel.voyage_plan
  using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  with check (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

insert into mod_fuel.voyage_plan (tenant_id, voyage_id, fuel_type, planned_mt) values
  ('11111111-1111-1111-1111-111111111111','55555555-0000-0000-0000-000000000001','VLSFO',22)
on conflict (voyage_id, fuel_type) do nothing;

alter table mod_notify.rule add column if not exists threshold_value numeric(10,2) not null default 0;

insert into mod_notify.rule (tenant_id, code, title, source, threshold_days, threshold_value) values
  ('11111111-1111-1111-1111-111111111111','fuel.variance','Расход топлива выше плана','mod_fuel',0,10)
on conflict (tenant_id, code) do nothing;