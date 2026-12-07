-- 007_yearly_sales_and_remove_reason.down.sql: reverses the reconciliation.
--
-- Drops yearly_sales and restores the original stock-movement reason
-- constraint. Use only in development: the column and the 'remove' reason may
-- already hold real data by the time this runs.

begin;

alter table stock_movements
    drop constraint if exists stock_movements_reason_check;

alter table stock_movements
    add constraint stock_movements_reason_check
    check (reason in ('add', 'set', 'correction'));

alter table medicines
    drop column if exists yearly_sales;

commit;
