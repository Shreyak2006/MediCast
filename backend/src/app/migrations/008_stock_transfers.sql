-- 008_stock_transfers.sql: hospital-to-hospital stock transfers.
--
-- Run after 001_init.sql through 007_yearly_sales_and_remove_reason.sql.
-- Everything runs in a single transaction, so a failure leaves the database
-- unchanged.
--
-- 1. Creates stock_transfers tracking requested -> accepted -> dispatched ->
--    received, plus rejected (from requested) and cancelled (before dispatch).
-- 2. Expands stock_movements.reason to accept 'transfer_in' and 'transfer_out'.

begin;

create table stock_transfers (
    id integer generated always as identity primary key,
    from_hospital_id integer not null references hospitals (id) on delete restrict,
    to_hospital_id integer not null references hospitals (id) on delete restrict,
    from_medicine_id integer not null references medicines (id) on delete restrict,
    to_medicine_id integer not null references medicines (id) on delete restrict,
    quantity integer not null constraint stock_transfers_quantity_check check (quantity > 0),
    status text not null default 'requested' constraint stock_transfers_status_check check (
        status in ('requested', 'accepted', 'dispatched', 'received', 'rejected', 'cancelled')
    ),
    requested_by_user_id integer not null references users (id) on delete restrict,
    accepted_by_user_id integer references users (id) on delete restrict,
    dispatched_by_user_id integer references users (id) on delete restrict,
    received_by_user_id integer references users (id) on delete restrict,
    rejected_by_user_id integer references users (id) on delete restrict,
    cancelled_by_user_id integer references users (id) on delete restrict,
    accepted_at timestamptz,
    dispatched_at timestamptz,
    received_at timestamptz,
    rejected_at timestamptz,
    cancelled_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint stock_transfers_different_hospitals_check check (from_hospital_id <> to_hospital_id)
);

create index stock_transfers_from_hospital_status_idx
    on stock_transfers (from_hospital_id, status, created_at desc);

create index stock_transfers_to_hospital_status_idx
    on stock_transfers (to_hospital_id, status, created_at desc);

create index stock_transfers_accepted_from_medicine_idx
    on stock_transfers (from_medicine_id)
    where status = 'accepted';

create trigger stock_transfers_set_updated_at
    before update
    on stock_transfers
    for each row
    execute function set_updated_at();

alter table stock_movements
    drop constraint if exists stock_movements_reason_check;

alter table stock_movements
    add constraint stock_movements_reason_check
    check (reason in ('add', 'remove', 'set', 'correction', 'transfer_in', 'transfer_out'));

commit;
