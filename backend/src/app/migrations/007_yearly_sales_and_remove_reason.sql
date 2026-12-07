-- 007_yearly_sales_and_remove_reason.sql: reconcile databases that skipped 005.
--
-- Run after 001_init.sql through 006_supply_demand.sql. Some databases applied
-- 006 without the 005 changes that add medicines.yearly_sales and allow the
-- stock_movements reason 'remove'. This migration is idempotent so it is safe
-- whether or not 005 was already applied.
--
-- 1. Ensure medicines.yearly_sales exists and is non-negative.
-- 2. Ensure stock_movements.reason accepts 'remove'.

begin;

alter table medicines
    add column if not exists yearly_sales integer;

do $$
begin
    if not exists (
        select 1
        from pg_constraint
        where conname = 'medicines_yearly_sales_check'
          and conrelid = 'medicines'::regclass
    ) then
        alter table medicines
            add constraint medicines_yearly_sales_check
            check (yearly_sales >= 0);
    end if;
end
$$;

alter table stock_movements
    drop constraint if exists stock_movements_reason_check;

alter table stock_movements
    add constraint stock_movements_reason_check
    check (reason in ('add', 'remove', 'set', 'correction'));

commit;
