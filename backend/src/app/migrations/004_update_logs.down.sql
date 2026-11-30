-- 004_update_logs.down.sql: reverses 004_update_logs.sql.
-- Drops only the update_logs indexes and table.

begin;

drop index update_logs_section_idx;
drop index update_logs_hospital_created_idx;
drop index update_logs_actor_created_idx;
drop table update_logs;

commit;
