-- Модуль уведомлений: правила, лента оповещений, разбор.
create schema if not exists mod_notify;

create table if not exists mod_notify.rule (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  code text not null,
  title text not null,
  source text not null,
  threshold_days int not null default 30 check (threshold_days >= 0),
  enabled boolean not null default true,
  unique (tenant_id, code)
);

create table if not exists mod_notify.alert (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.tenant(id) on delete cascade,
  rule_code text not null,
  dedupe_key text not null,
  entity_type text not null,
  entity_id uuid,
  title text not null,
  body text,
  severity text not null check (severity in ('info','warning','critical')),
  due_on date,
  status text not null default 'open' check (status in ('open','ack','closed')),
  handled_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, dedupe_key)
);

create index if not exists alert_open_idx on mod_notify.alert (tenant_id, status, severity);

grant usage on schema mod_notify to shipping_app;
grant select, insert, update on all tables in schema mod_notify to shipping_app;

alter table mod_notify.rule enable row level security;
alter table mod_notify.rule force row level security;
alter table mod_notify.alert enable row level security;
alter table mod_notify.alert force row level security;

do $$ declare t text; begin
  foreach t in array array['rule','alert'] loop
    execute format('drop policy if exists tenant_isolation on mod_notify.%I', t);
    execute format('create policy tenant_isolation on mod_notify.%I using (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid) with check (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid)', t);
  end loop;
end $$;

insert into core.permission (code, description) values
  ('notify.read', 'Чтение ленты уведомлений'),
  ('notify.write', 'Разбор уведомлений и настройка правил'),
  ('notify.approve', 'Закрытие уведомлений и порогов')
on conflict (code) do nothing;

insert into core.role_permission (tenant_id, role_id, permission_code) values
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222201','notify.read'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222201','notify.write'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222201','notify.approve'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222202','notify.read'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222202','notify.write'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222202','notify.approve'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222203','notify.read'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222203','notify.write'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222204','notify.read'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222205','notify.read'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222206','notify.read')
on conflict do nothing;

insert into mod_notify.rule (tenant_id, code, title, source, threshold_days) values
  ('11111111-1111-1111-1111-111111111111','docs.expiring','Истекает срок документа','mod_docs',30),
  ('11111111-1111-1111-1111-111111111111','crm.contract_expiring','Истекает договор','mod_crm',30),
  ('11111111-1111-1111-1111-111111111111','finance.invoice_due','Счёт к оплате или получению','mod_finance',0),
  ('11111111-1111-1111-1111-111111111111','crew.document_expiring','Истекает документ моряка','mod_crew',45),
  ('11111111-1111-1111-1111-111111111111','charter.statement_draft','Расчёт сталийного времени не утверждён','mod_charter',0)
on conflict (tenant_id, code) do nothing;