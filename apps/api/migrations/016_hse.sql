-- Модуль HSE / ISM.
create schema if not exists mod_hse;

create table if not exists mod_hse.incident (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  vessel_id uuid not null references core.vessel(id),
  kind text not null check (kind in ('injury','equipment','environment','near_miss','security')),
  severity text not null check (severity in ('low','medium','high','critical')),
  description text not null,
  occurred_at timestamptz not null,
  status text not null default 'reported' check (status in ('reported','investigating','capa','closed')),
  reported_by text not null,
  root_cause text,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists mod_hse.capa (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  incident_id uuid not null references mod_hse.incident(id) on delete cascade,
  description text not null,
  owner text,
  due_date date,
  status text not null default 'open' check (status in ('open','done','cancelled')),
  created_at timestamptz not null default now(),
  closed_at timestamptz
);

create table if not exists mod_hse.audit_record (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  vessel_id uuid references core.vessel(id),
  kind text not null check (kind in ('ism','psc','internal','external')),
  title text not null,
  scheduled_on date,
  completed_on date,
  findings int not null default 0,
  status text not null default 'planned' check (status in ('planned','done','cancelled'))
);

grant usage on schema mod_hse to shipping_app;
grant select, insert, update on all tables in schema mod_hse to shipping_app;

alter table mod_hse.incident enable row level security;
alter table mod_hse.incident force row level security;
alter table mod_hse.capa enable row level security;
alter table mod_hse.capa force row level security;
alter table mod_hse.audit_record enable row level security;
alter table mod_hse.audit_record force row level security;

do $$ declare t text; begin
  foreach t in array array['incident','capa','audit_record'] loop
    execute format('drop policy if exists tenant_isolation on mod_hse.%I', t);
    execute format('create policy tenant_isolation on mod_hse.%I using (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid) with check (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid)', t);
  end loop;
end $$;

insert into core.permission (code, description) values
  ('hse.read', 'Чтение инцидентов и аудитов'),
  ('hse.write', 'Регистрация и расследование инцидентов'),
  ('hse.approve', 'Закрытие инцидентов и утверждение CAPA')
on conflict (code) do nothing;

insert into core.role_permission (tenant_id, role_id, permission_code) values
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222201','hse.read'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222201','hse.write'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222201','hse.approve'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222202','hse.read'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222202','hse.approve'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222203','hse.read'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222204','hse.read'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222204','hse.write')
on conflict do nothing;