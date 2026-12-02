-- 005_inventory_persistence.down.sql: reverses 005_inventory_persistence.sql.
--
-- Drops the yearly_sales column and restores the original stock-movement reason
-- constraint. The seeded 'cholera' disease row and default medicine rows are
-- intentionally left in place: by the time this runs they may hold real stock
-- and stock_movements, so deleting them could destroy data. Remove them
-- manually only after confirming they are unused.

begin;

alter table stock_movements
    drop constraint stock_movements_reason_check;

alter table stock_movements
    add constraint stock_movements_reason_check
    check (reason in ('add', 'set', 'correction'));

alter table medicines
    drop column yearly_sales;

commit;
