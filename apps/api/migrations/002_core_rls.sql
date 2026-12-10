-- Изоляция арендаторов: RLS на всех бизнес-таблицах ядра.
-- Приложение работает ролью shipping_app (без суперпользователя).
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'shipping_app') then
    create role shipping_app login password 'shipping_app';
  end if;
end $$;
grant usage on schema core to shipping_app;
grant select, insert, update on all tables in schema core to shipping_app;
grant usage, select on all sequences in schema core to shipping_app;

alter table core.app_user enable row level security;
alter table core.app_user force row level security;
alter table core.role enable row level security;
alter table core.role force row level security;
alter table core.role_permission enable row level security;
alter table core.role_permission force row level security;
alter table core.user_role enable row level security;
alter table core.user_role force row level security;
alter table core.audit_event enable row level security;
alter table core.audit_event force row level security;

drop policy if exists tenant_isolation on core.app_user;
create policy tenant_isolation on core.app_user
  using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  with check (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

drop policy if exists tenant_isolation on core.role;
create policy tenant_isolation on core.role
  using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  with check (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

drop policy if exists tenant_isolation on core.role_permission;
create policy tenant_isolation on core.role_permission
  using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  with check (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

drop policy if exists tenant_isolation on core.user_role;
create policy tenant_isolation on core.user_role
  using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  with check (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

drop policy if exists tenant_isolation on core.audit_event;
create policy tenant_isolation on core.audit_event
  using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  with check (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);