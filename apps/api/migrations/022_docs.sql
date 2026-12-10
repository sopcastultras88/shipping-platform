-- Документы: карточка, версии, срок действия.
create schema if not exists mod_docs;

create table if not exists mod_docs.document (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  title text not null,
  kind text not null check (kind in ('certificate','contract','charter','manual','report','other')),
  entity_type text not null check (entity_type in ('vessel','voyage','seafarer','counterparty','other')),
  entity_id uuid,
  expires_on date,
  status text not null default 'active' check (status in ('active','archived')),
  created_by text not null,
  created_at timestamptz not null default now()
);

create table if not exists mod_docs.document_version (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  document_id uuid not null references mod_docs.document(id) on delete cascade,
  version int not null check (version > 0),
  filename text not null,
  content_type text not null,
  size_bytes int not null check (size_bytes > 0),
  sha256 char(64) not null,
  storage_key text not null,
  uploaded_by text not null,
  created_at timestamptz not null default now(),
  unique (document_id, version)
);

grant usage on schema mod_docs to shipping_app;
grant select, insert, update on all tables in schema mod_docs to shipping_app;

alter table mod_docs.document enable row level security;
alter table mod_docs.document force row level security;
alter table mod_docs.document_version enable row level security;
alter table mod_docs.document_version force row level security;

do $$ declare t text; begin
  foreach t in array array['document','document_version'] loop
    execute format('drop policy if exists tenant_isolation on mod_docs.%I', t);
    execute format('create policy tenant_isolation on mod_docs.%I using (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid) with check (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid)', t);
  end loop;
end $$;

insert into core.permission (code, description) values
  ('docs.read', 'Чтение документов и скачивание'),
  ('docs.write', 'Загрузка версий документов'),
  ('docs.approve', 'Архивирование и утверждение документов')
on conflict (code) do nothing;

insert into core.role_permission (tenant_id, role_id, permission_code) values
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222201','docs.read'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222201','docs.write'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222201','docs.approve'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222202','docs.read'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222203','docs.read'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222204','docs.read'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222205','docs.read'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222206','docs.read')
on conflict do nothing;