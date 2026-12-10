-- Дефекты и синхронизация борта.
create table if not exists mod_voyage.defect (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  voyage_id uuid references mod_voyage.voyage(id) on delete set null,
  vessel_id uuid not null references core.vessel(id),
  description text not null,
  severity text not null check (severity in ('low','medium','high','critical')),
  status text not null default 'open' check (status in ('open','closed')),
  version int not null default 1,
  operation_id uuid unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists defect_updated_idx on mod_voyage.defect(tenant_id, updated_at);
create index if not exists noon_report_updated_idx on mod_voyage.noon_report(tenant_id, updated_at);

grant select, insert, update on mod_voyage.defect to shipping_app;
alter table mod_voyage.defect enable row level security;
alter table mod_voyage.defect force row level security;
drop policy if exists tenant_isolation on mod_voyage.defect;
create policy tenant_isolation on mod_voyage.defect
  using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  with check (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);