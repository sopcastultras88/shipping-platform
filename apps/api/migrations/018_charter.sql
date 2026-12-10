-- Модуль чартеринга: партии и расчёты сталийного времени.
create schema if not exists mod_charter;

create table if not exists mod_charter.charter_party (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  vessel_id uuid not null references core.vessel(id),
  counterparty_id uuid not null references core.counterparty(id),
  fixture_no text not null,
  kind text not null check (kind in ('voyage','time')),
  rate numeric(14,2) not null,
  currency char(3) not null references core.currency(code),
  laytime_hours numeric(10,2) not null check (laytime_hours > 0),
  demurrage_per_day numeric(14,2) not null check (demurrage_per_day >= 0),
  despatch_per_day numeric(14,2) not null default 0,
  status text not null default 'draft' check (status in ('draft','active','completed','cancelled')),
  created_at timestamptz not null default now(),
  unique (tenant_id, fixture_no)
);

create table if not exists mod_charter.statement (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  charter_party_id uuid not null references mod_charter.charter_party(id) on delete cascade,
  commenced_at timestamptz not null,
  completed_at timestamptz not null,
  exceptions jsonb not null default '[]'::jsonb,
  used_hours numeric(10,2) not null,
  demurrage_hours numeric(10,2) not null,
  amount numeric(14,2) not null,
  direction text not null check (direction in ('demurrage','despatch','none')),
  status text not null default 'draft' check (status in ('draft','approved')),
  created_by text not null default 'unknown',
  approved_by text,
  created_at timestamptz not null default now()
);

grant usage on schema mod_charter to shipping_app;
grant select, insert, update on all tables in schema mod_charter to shipping_app;

alter table mod_charter.charter_party enable row level security;
alter table mod_charter.charter_party force row level security;
alter table mod_charter.statement enable row level security;
alter table mod_charter.statement force row level security;

do $$ declare t text; begin
  foreach t in array array['charter_party','statement'] loop
    execute format('drop policy if exists tenant_isolation on mod_charter.%I', t);
    execute format('create policy tenant_isolation on mod_charter.%I using (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid) with check (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid)', t);
  end loop;
end $$;

insert into core.permission (code, description) values
  ('charter.read', 'Чтение чартер-партий'),
  ('charter.write', 'Ведение чартер-партий и расчётов'),
  ('charter.approve', 'Утверждение расчётов сталийного времени')
on conflict (code) do nothing;

insert into core.role_permission (tenant_id, role_id, permission_code) values
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222201','charter.read'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222201','charter.write'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222201','charter.approve'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222202','charter.read'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222202','charter.approve'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222203','charter.read'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222203','charter.write')
on conflict do nothing;