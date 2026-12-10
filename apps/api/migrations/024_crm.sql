-- Модуль CRM: контакты, договоры, предложения.
create schema if not exists mod_crm;

create table if not exists mod_crm.contact (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  counterparty_id uuid not null references core.counterparty(id) on delete cascade,
  full_name text not null,
  role text,
  email text,
  phone text,
  created_at timestamptz not null default now()
);

create table if not exists mod_crm.contract (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  counterparty_id uuid not null references core.counterparty(id),
  number text not null,
  kind text not null check (kind in ('freight','hire','service','agency')),
  valid_from date not null,
  valid_to date,
  currency char(3) not null references core.currency(code),
  rate numeric(14,2),
  status text not null default 'active' check (status in ('draft','active','terminated')),
  created_at timestamptz not null default now(),
  unique (tenant_id, number)
);

create table if not exists mod_crm.quote (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  counterparty_id uuid not null references core.counterparty(id),
  description text not null,
  amount numeric(14,2) not null check (amount > 0),
  currency char(3) not null references core.currency(code),
  valid_until date,
  status text not null default 'draft' check (status in ('draft','sent','accepted','rejected','expired')),
  created_at timestamptz not null default now()
);

grant usage on schema mod_crm to shipping_app;
grant select, insert, update on all tables in schema mod_crm to shipping_app;

alter table mod_crm.contact enable row level security;
alter table mod_crm.contact force row level security;
alter table mod_crm.contract enable row level security;
alter table mod_crm.contract force row level security;
alter table mod_crm.quote enable row level security;
alter table mod_crm.quote force row level security;

do $$ declare t text; begin
  foreach t in array array['contact','contract','quote'] loop
    execute format('drop policy if exists tenant_isolation on mod_crm.%I', t);
    execute format('create policy tenant_isolation on mod_crm.%I using (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid) with check (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid)', t);
  end loop;
end $$;

insert into core.permission (code, description) values
  ('crm.read', 'Чтение клиентов, договоров и предложений'),
  ('crm.write', 'Ведение договоров и предложений'),
  ('crm.approve', 'Утверждение предложений и расторжение договоров')
on conflict (code) do nothing;

insert into core.role_permission (tenant_id, role_id, permission_code) values
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222201','crm.read'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222201','crm.write'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222201','crm.approve'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222202','crm.read'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222202','crm.approve'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222203','crm.read'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222203','crm.write')
on conflict do nothing;