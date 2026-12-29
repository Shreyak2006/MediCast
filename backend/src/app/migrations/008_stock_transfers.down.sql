-- 008_stock_transfers.down.sql: reverses 008_stock_transfers.sql.

begin;

drop trigger if exists stock_transfers_set_updated_at on stock_transfers;
drop table if exists stock_transfers;

alter table stock_movements
    drop constraint if exists stock_movements_reason_check;

alter table stock_movements
    add constraint stock_movements_reason_check
    check (reason in ('add', 'remove', 'set', 'correction'));

commit;
