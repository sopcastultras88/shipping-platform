-- Финансовый мост: затраты, счета, платежи, P&L рейса.
alter table mod_charter.charter_party add column if not exists voyage_id uuid references mod_voyage.voyage(id);

create schema if not exists mod_finance;

create table if not exists mod_finance.voyage_cost (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  voyage_id uuid not null references mod_voyage.voyage(id) on delete cascade,
  category text not null check (category in ('fuel','port','agency','charter','crew','other')),
  amount numeric(14,2) not null check (amount >= 0),
  currency char(3) not null references core.currency(code),
  fx_rate numeric(12,6) not null default 1,
  note text,
  external_id text,
  status text not null default 'draft' check (status in ('draft','approved')),
  created_at timestamptz not null default now()
);

create table if not exists mod_finance.invoice (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  voyage_id uuid references mod_voyage.voyage(id) on delete set null,
  counterparty_id uuid references core.counterparty(id),
  direction text not null check (direction in ('AP','AR')),
  number text not null,
  amount numeric(14,2) not null check (amount > 0),
  currency char(3) not null references core.currency(code),
  fx_rate numeric(12,6) not null default 1,
  issued_on date,
  due_date date,
  status text not null default 'draft' check (status in ('draft','issued','paid','void')),
  external_id text,
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  unique (tenant_id, number)
);

create table if not exists mod_finance.payment (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  invoice_id uuid not null references mod_finance.invoice(id) on delete cascade,
  amount numeric(14,2) not null check (amount > 0),
  paid_at timestamptz not null default now(),
  reference text
);

grant usage on schema mod_finance to shipping_app;
grant select, insert, update on all tables in schema mod_finance to shipping_app;

alter table mod_finance.voyage_cost enable row level security;
alter table mod_finance.voyage_cost force row level security;
alter table mod_finance.invoice enable row level security;
alter table mod_finance.invoice force row level security;
alter table mod_finance.payment enable row level security;
alter table mod_finance.payment force row level security;

do $$ declare t text; begin
  foreach t in array array['voyage_cost','invoice','payment'] loop
    execute format('drop policy if exists tenant_isolation on mod_finance.%I', t);
    execute format('create policy tenant_isolation on mod_finance.%I using (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid) with check (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid)', t);
  end loop;
end $$;

insert into core.permission (code, description) values
  ('finance.read', 'Чтение затрат и счетов'),
  ('finance.write', 'Ведение затрат и счетов'),
  ('finance.approve', 'Утверждение затрат и закрытие периода')
on conflict (code) do nothing;

insert into core.role_permission (tenant_id, role_id, permission_code) values
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222201','finance.read'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222201','finance.write'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222201','finance.approve'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222202','finance.read'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222202','finance.approve'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222203','finance.read')
on conflict do nothing;