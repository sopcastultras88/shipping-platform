-- Коммерческие условия рейса и плановые затраты.
create table if not exists mod_voyage.voyage_terms (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  voyage_id uuid not null references mod_voyage.voyage(id) on delete cascade,
  charterer_id uuid references core.counterparty(id),
  contract_id uuid references mod_crm.contract(id),
  cargo_name text,
  cargo_type text check (cargo_type in ('bulk','container','general','liquid')),
  quantity numeric(14,3) check (quantity is null or quantity > 0),
  unit_code text references core.unit(code),
  freight_basis text not null default 'per_unit' check (freight_basis in ('per_unit','lumpsum')),
  freight_rate numeric(14,2) not null default 0 check (freight_rate >= 0),
  currency char(3) not null references core.currency(code),
  fx_rate numeric(12,6) not null default 1 check (fx_rate > 0),
  commission_pct numeric(5,2) not null default 0 check (commission_pct >= 0 and commission_pct <= 100),
  remarks text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (voyage_id)
);

grant select, insert, update on mod_voyage.voyage_terms to shipping_app;
alter table mod_voyage.voyage_terms enable row level security;
alter table mod_voyage.voyage_terms force row level security;
drop policy if exists tenant_isolation on mod_voyage.voyage_terms;
create policy tenant_isolation on mod_voyage.voyage_terms
  using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  with check (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

alter table mod_finance.voyage_cost add column if not exists is_planned boolean not null default false;
alter table mod_finance.voyage_cost add column if not exists port_call_id uuid;
alter table mod_finance.voyage_cost add column if not exists source text not null default 'manual';
create index if not exists voyage_cost_plan_idx on mod_finance.voyage_cost (voyage_id, is_planned);