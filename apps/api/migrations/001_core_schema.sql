-- Ядро: аренда, пользователи, роли, права, аудит.
create schema if not exists core;

create table if not exists core.tenant (
  id uuid primary key,
  code text not null unique,
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists core.app_user (
  id uuid primary key,
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  email text not null,
  full_name text not null,
  status text not null default 'active' check (status in ('active','blocked')),
  created_at timestamptz not null default now()
);

create unique index if not exists app_user_email_idx on core.app_user (tenant_id, lower(email));

create table if not exists core.role (
  id uuid primary key,
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  code text not null,
  name text not null,
  unique (tenant_id, code)
);

create table if not exists core.permission (
  code text primary key,
  description text not null
);

create table if not exists core.role_permission (
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  role_id uuid not null references core.role(id) on delete cascade,
  permission_code text not null references core.permission(code),
  primary key (role_id, permission_code)
);

create table if not exists core.user_role (
  id uuid primary key,
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  user_id uuid not null references core.app_user(id) on delete cascade,
  role_id uuid not null references core.role(id) on delete cascade,
  scope_type text not null check (scope_type in ('tenant','fleet','vessel','department')),
  scope_id uuid null
);
create index if not exists user_role_user_idx on core.user_role(user_id);

create table if not exists core.audit_event (
  id bigserial primary key,
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  actor_email text not null,
  action text not null,
  entity_type text not null,
  entity_id text,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  prev_hash text,
  hash text not null
);
create index if not exists audit_event_tenant_idx on core.audit_event(tenant_id, id desc);