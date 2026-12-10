-- Модуль технической эксплуатации флота.
create schema if not exists mod_fleet;

create table if not exists mod_fleet.maintenance_plan (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  vessel_id uuid not null references core.vessel(id),
  title text not null,
  interval_days int not null check (interval_days > 0),
  last_done date,
  next_due date,
  created_at timestamptz not null default now()
);

create table if not exists mod_fleet.work_order (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  vessel_id uuid not null references core.vessel(id),
  plan_id uuid references mod_fleet.maintenance_plan(id) on delete set null,
  defect_id uuid,
  title text not null,
  status text not null default 'open' check (status in ('open','in_progress','done','cancelled')),
  assigned_to text,
  due_date date,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists mod_fleet.certificate (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  vessel_id uuid not null references core.vessel(id),
  kind text not null,
  number text not null,
  issued_on date,
  expires_on date not null,
  authority text,
  unique (tenant_id, vessel_id, kind, number)
);

create table if not exists mod_fleet.drydock (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  vessel_id uuid not null references core.vessel(id),
  yard text not null,
  planned_start date,
  planned_end date,
  status text not null default 'planned' check (status in ('planned','in_progress','done','cancelled'))
);

create or replace view mod_fleet.v_defects with (security_invoker = true) as
select tenant_id, id, vessel_id, description, severity, status, created_at from mod_voyage.defect;

grant usage on schema mod_fleet to shipping_app;
grant select, insert, update on all tables in schema mod_fleet to shipping_app;
grant select on mod_fleet.v_defects to shipping_app;

alter table mod_fleet.maintenance_plan enable row level security;
alter table mod_fleet.maintenance_plan force row level security;
alter table mod_fleet.work_order enable row level security;
alter table mod_fleet.work_order force row level security;
alter table mod_fleet.certificate enable row level security;
alter table mod_fleet.certificate force row level security;
alter table mod_fleet.drydock enable row level security;
alter table mod_fleet.drydock force row level security;

do $$ declare t text; begin
  foreach t in array array['maintenance_plan','work_order','certificate','drydock'] loop
    execute format('drop policy if exists tenant_isolation on mod_fleet.%I', t);
    execute format('create policy tenant_isolation on mod_fleet.%I using (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid) with check (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid)', t);
  end loop;
end $$;

insert into core.permission (code, description) values
  ('fleet.read', 'Чтение техэксплуатации'),
  ('fleet.write', 'Ведение ТО, нарядов и сертификатов'),
  ('fleet.approve', 'Утверждение нарядов и докований')
on conflict (code) do nothing;

insert into core.role_permission (tenant_id, role_id, permission_code) values
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222201','fleet.read'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222201','fleet.write'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222201','fleet.approve'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222202','fleet.read'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222202','fleet.approve'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222203','fleet.read'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222204','fleet.read'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222204','fleet.write')
on conflict do nothing;