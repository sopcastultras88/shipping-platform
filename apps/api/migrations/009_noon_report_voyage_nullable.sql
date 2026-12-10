-- Отчёт с борта может прийти до привязки к рейсу: voyage_id допускает null.
alter table mod_voyage.noon_report alter column voyage_id drop not null;