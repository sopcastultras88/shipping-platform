-- Курс для пересчёта ставки чартер-партии в базовую валюту.
alter table mod_charter.charter_party add column if not exists fx_rate numeric(12,6) not null default 1;