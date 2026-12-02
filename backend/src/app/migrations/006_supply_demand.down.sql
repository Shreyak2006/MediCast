-- 006_supply_demand.down.sql: reverses 006_supply_demand.sql.
--
-- Drops the demand-rate table and restores medicines.disease_id. The canonical
-- medicine rows and any stock entered against them are intentionally left in
-- place: by the time this runs they may hold real stock and stock_movements.
-- Remove them manually only after confirming they are unused.

begin;

drop table medicine_demand_rates;

alter table medicines
    add column disease_id integer references diseases (id) on delete restrict;

update medicines
set disease_id = (select id from diseases where lower(name) = 'dengue')
where lower(btrim(name)) = 'dengue medicines';

update medicines
set disease_id = (select id from diseases where lower(name) = 'cholera')
where lower(btrim(name)) = 'cholera medicines';

create index medicines_disease_id_idx on medicines (disease_id);

alter table medicines
    alter column unit drop default,
    alter column unit drop not null;

alter table medicines
    drop column is_active;

commit;
