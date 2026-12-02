-- 005_inventory_persistence.sql: make inventory durable and hospital-scoped.
--
-- Run after 001_init.sql through 004_update_logs.sql. Everything runs in a
-- single transaction, so a failure leaves the database unchanged. Plain
-- statements are used (no IF NOT EXISTS), so re-running against a migrated
-- database fails loudly.
--
-- 1. medicines.yearly_sales stores the manually entered annual usage used by
--    the cover calculation. It is nullable because a new medicine starts
--    without an estimate.
-- 2. stock_movements.reason accepts 'remove' so stock removals can be audited
--    without mislabelling them as corrections.
-- 3. The diseases table gains 'cholera' so the seeded Cholera medicines row can
--    reference it.
-- 4. Every existing hospital gets the two default tracked medicine rows at
--    quantity 0. No demo stock is seeded.

begin;

alter table medicines
    add column yearly_sales integer
    constraint medicines_yearly_sales_check check (yearly_sales >= 0);

alter table stock_movements
    drop constraint stock_movements_reason_check;

alter table stock_movements
    add constraint stock_movements_reason_check
    check (reason in ('add', 'remove', 'set', 'correction'));

insert into diseases (name)
select 'cholera'
where not exists (
    select 1 from diseases where lower(name) = 'cholera'
);

insert into medicines (hospital_id, name, disease_id, quantity)
select h.id, 'Dengue medicines', d.id, 0
from hospitals h
join diseases d on lower(d.name) = 'dengue'
where not exists (
    select 1
    from medicines m
    where m.hospital_id = h.id
      and lower(btrim(m.name)) = lower('Dengue medicines')
);

insert into medicines (hospital_id, name, disease_id, quantity)
select h.id, 'Cholera medicines', d.id, 0
from hospitals h
join diseases d on lower(d.name) = 'cholera'
where not exists (
    select 1
    from medicines m
    where m.hospital_id = h.id
      and lower(btrim(m.name)) = lower('Cholera medicines')
);

commit;
