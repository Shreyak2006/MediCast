-- 004_update_logs.sql: records user-facing update events for Profiles,
-- Organizations, Members, Join requests, and password changes.
--
-- Run after 003_auth_join_requests.sql. Everything runs in a single
-- transaction, so a failure leaves the database unchanged. Plain CREATE TABLE
-- is used (no IF NOT EXISTS), so re-running against a migrated database fails
-- loudly.

begin;

create table update_logs (
    id integer generated always as identity primary key,

    hospital_id integer references hospitals (id) on delete cascade,
    actor_user_id integer not null references users (id) on delete restrict,
    actor_name text not null,

    section text not null constraint update_logs_section_check check (
        section in ('profile', 'organization', 'members', 'join_requests', 'security')
    ),
    action text not null constraint update_logs_action_check check (
        action in ('update', 'create', 'remove', 'accept', 'reject', 'leave')
    ),

    subject_label text,
    summary text not null,

    changed_fields jsonb not null default '[]'::jsonb,
    changed_field_count integer not null
        constraint update_logs_changed_field_count_check check (changed_field_count >= 0),

    created_at timestamptz not null default now()
);

create index update_logs_actor_created_idx
    on update_logs (actor_user_id, created_at desc, id desc);

create index update_logs_hospital_created_idx
    on update_logs (hospital_id, created_at desc, id desc);

create index update_logs_section_idx on update_logs (section);

commit;
