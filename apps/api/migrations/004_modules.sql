-- Реестр модулей: каталог, установка на тенанта, лицензии.
create table if not exists core.module (
  id text primary key,
  name text not null,
  version text not null,
  core_api text not null,
  schema_name text not null,
  manifest jsonb not null,
  registered_at timestamptz not null default now()
);

create table if not exists core.module_install (
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  module_id text not null references core.module(id) on delete cascade,
  version text not null,
  state text not null check (state in ('installed','active','disabled')),
  installed_at timestamptz not null default now(),
  activated_at timestamptz,
  primary key (tenant_id, module_id)
);

create table if not exists core.module_entitlement (
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  module_id text not null references core.module(id) on delete cascade,
  valid_until date,
  primary key (tenant_id, module_id)
);

grant select, insert, update on core.module, core.module_install, core.module_entitlement to shipping_app;

alter table core.module_install enable row level security;
alter table core.module_install force row level security;
alter table core.module_entitlement enable row level security;
alter table core.module_entitlement force row level security;

drop policy if exists tenant_isolation on core.module_install;
create policy tenant_isolation on core.module_install
  using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  with check (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

drop policy if exists tenant_isolation on core.module_entitlement;
create policy tenant_isolation on core.module_entitlement
  using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  with check (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

insert into core.permission (code, description) values
  ('core.module.read', 'Просмотр реестра модулей'),
  ('core.module.write', 'Установка и активация модулей')
on conflict (code) do nothing;

insert into core.role_permission (tenant_id, role_id, permission_code) values
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222201','core.module.read'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222201','core.module.write')
on conflict do nothing;