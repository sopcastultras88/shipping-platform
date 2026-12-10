-- Модуль снабжения.
create schema if not exists mod_proc;

create table if not exists mod_proc.requisition (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  vessel_id uuid not null references core.vessel(id),
  number text not null,
  status text not null default 'draft' check (status in ('draft','submitted','approved','rejected','ordered','received','cancelled')),
  requested_by text not null,
  approved_by text,
  reject_reason text,
  operation_id uuid unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, number)
);

create table if not exists mod_proc.requisition_line (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  requisition_id uuid not null references mod_proc.requisition(id) on delete cascade,
  description text not null,
  quantity numeric(12,3) not null check (quantity > 0),
  unit_code text not null references core.unit(code),
  est_price numeric(14,2)
);

create table if not exists mod_proc.purchase_order (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  requisition_id uuid not null references mod_proc.requisition(id),
  supplier_id uuid not null references core.counterparty(id),
  number text not null,
  status text not null default 'ordered' check (status in ('ordered','received','cancelled')),
  created_at timestamptz not null default now(),
  unique (tenant_id, number)
);

create table if not exists mod_proc.goods_receipt (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  purchase_order_id uuid not null references mod_proc.purchase_order(id) on delete cascade,
  received_at timestamptz not null default now(),
  note text,
  operation_id uuid unique
);

create table if not exists mod_proc.stock_item (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  vessel_id uuid not null references core.vessel(id),
  description text not null,
  unit_code text not null,
  quantity numeric(14,3) not null default 0,
  unique (tenant_id, vessel_id, description, unit_code)
);

create table if not exists mod_proc.stock_move (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  stock_item_id uuid not null references mod_proc.stock_item(id) on delete cascade,
  delta numeric(14,3) not null,
  reason text not null,
  receipt_id uuid references mod_proc.goods_receipt(id),
  created_at timestamptz not null default now()
);

grant usage on schema mod_proc to shipping_app;
grant select, insert, update on all tables in schema mod_proc to shipping_app;

alter table mod_proc.requisition enable row level security;
alter table mod_proc.requisition force row level security;
alter table mod_proc.requisition_line enable row level security;
alter table mod_proc.requisition_line force row level security;
alter table mod_proc.purchase_order enable row level security;
alter table mod_proc.purchase_order force row level security;
alter table mod_proc.goods_receipt enable row level security;
alter table mod_proc.goods_receipt force row level security;
alter table mod_proc.stock_item enable row level security;
alter table mod_proc.stock_item force row level security;
alter table mod_proc.stock_move enable row level security;
alter table mod_proc.stock_move force row level security;

do $$ declare t text; begin
  foreach t in array array['requisition','requisition_line','purchase_order','goods_receipt','stock_item','stock_move'] loop
    execute format('drop policy if exists tenant_isolation on mod_proc.%I', t);
    execute format('create policy tenant_isolation on mod_proc.%I using (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid) with check (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid)', t);
  end loop;
end $$;

insert into core.permission (code, description) values
  ('proc.read', 'Чтение заявок и склада'),
  ('proc.write', 'Создание заявок'),
  ('proc.approve', 'Согласование заявок')
on conflict (code) do nothing;

insert into core.role_permission (tenant_id, role_id, permission_code) values
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222201','proc.read'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222201','proc.write'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222201','proc.approve'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222202','proc.read'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222202','proc.approve'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222203','proc.read'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222203','proc.write'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222204','proc.read'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222204','proc.write')
on conflict do nothing;