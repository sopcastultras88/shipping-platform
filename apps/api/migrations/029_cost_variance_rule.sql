-- Правило уведомления о превышении сметы по рейсу.
insert into mod_notify.rule (tenant_id, code, title, source, threshold_days, threshold_value) values
  ('11111111-1111-1111-1111-111111111111','finance.cost_variance','Затраты по рейсу выше сметы','mod_finance',0,10)
on conflict (tenant_id, code) do nothing;