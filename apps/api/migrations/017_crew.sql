-- Модуль экипажа. Данные синтетические, поля минимизированы.
create schema if not exists mod_crew;

create table if not exists mod_crew.seafarer (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  full_name text not null,
  rank text not null,
  nationality char(2),
  birth_year int check (birth_year between 1940 and 2010),
  status text not null default 'active' check (status in ('active','on_leave','inactive')),
  created_at timestamptz not null default now()
);

create table if not exists mod_crew.document (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  seafarer_id uuid not null references mod_crew.seafarer(id) on delete cascade,
  kind text not null check (kind in ('passport','medical','visa','stcw','certificate')),
  number text not null,
  issued_on date,
  expires_on date not null,
  issuer text,
  unique (tenant_id, seafarer_id, kind, number)
);

create table if not exists mod_crew.rotation (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  seafarer_id uuid not null references mod_crew.seafarer(id) on delete cascade,
  vessel_id uuid not null references core.vessel(id),
  position text,
  sign_on date not null,
  sign_off date not null,
  status text not null default 'planned' check (status in ('planned','active','completed','cancelled')),
  created_at timestamptz not null default now(),
  check (sign_off > sign_on)
);

grant usage on schema mod_crew to shipping_app;
grant select, insert, update on all tables in schema mod_crew to shipping_app;

alter table mod_crew.seafarer enable row level security;
alter table mod_crew.seafarer force row level security;
alter table mod_crew.document enable row level security;
alter table mod_crew.document force row level security;
alter table mod_crew.rotation enable row level security;
alter table mod_crew.rotation force row level security;

do $$ declare t text; begin
  foreach t in array array['seafarer','document','rotation'] loop
    execute format('drop policy if exists tenant_isolation on mod_crew.%I', t);
    execute format('create policy tenant_isolation on mod_crew.%I using (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid) with check (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid)', t);
  end loop;
end $$;

insert into core.permission (code, description) values
  ('crew.read', 'Чтение данных экипажа'),
  ('crew.write', 'Ведение экипажа, документов и ротаций'),
  ('crew.approve', 'Утверждение ротаций')
on conflict (code) do nothing;

insert into core.role (id, tenant_id, code, name) values
  ('22222222-2222-2222-2222-222222222205','11111111-1111-1111-1111-111111111111','crewing','Крюинг-офицер')
on conflict (tenant_id, code) do nothing;

insert into core.app_user (id, tenant_id, email, full_name) values
  ('33333333-3333-3333-3333-333333333304','11111111-1111-1111-1111-111111111111','crewing@demo.shipping','Крюинг-офицер Демо')
on conflict do nothing;

insert into core.user_role (id, tenant_id, user_id, role_id, scope_type, scope_id) values
  ('44444444-4444-4444-4444-444444444404','11111111-1111-1111-1111-111111111111','33333333-3333-3333-3333-333333333304','22222222-2222-2222-2222-222222222205','tenant', null)
on conflict do nothing;

insert into core.role_permission (tenant_id, role_id, permission_code) values
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222201','crew.read'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222201','crew.write'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222201','crew.approve'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222202','crew.read'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222203','crew.read'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222204','crew.read'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222205','crew.read'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222205','crew.write'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222205','crew.approve')
on conflict do nothing;

-- Синтетический экипаж для демонстрации.
insert into mod_crew.seafarer (id, tenant_id, full_name, rank, nationality, birth_year) values
  ('88888888-0000-0000-0000-000000000001','11111111-1111-1111-1111-111111111111','Иванов Пётр','капитан','AZ',1981),
  ('88888888-0000-0000-0000-000000000002','11111111-1111-1111-1111-111111111111','Мамедов Али','старший механик','AZ',1986),
  ('88888888-0000-0000-0000-000000000003','11111111-1111-1111-1111-111111111111','Кузнецов Андрей','второй помощник','RU',1992)
on conflict do nothing;

insert into mod_crew.document (tenant_id, seafarer_id, kind, number, issued_on, expires_on, issuer) values
  ('11111111-1111-1111-1111-111111111111','88888888-0000-0000-0000-000000000001','stcw','STCW-001','2021-03-01','2026-12-20','ClassNK'),
  ('11111111-1111-1111-1111-111111111111','88888888-0000-0000-0000-000000000002','medical','MED-002','2025-06-01','2026-11-15','Baku Med'),
  ('11111111-1111-1111-1111-111111111111','88888888-0000-0000-0000-000000000003','visa','VISA-003','2026-01-10','2027-06-10','Consulate')
on conflict do nothing;