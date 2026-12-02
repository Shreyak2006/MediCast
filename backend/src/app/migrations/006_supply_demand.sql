-- 006_supply_demand.sql: model many medicines per disease.
--
-- Run after 001_init.sql through 005_inventory_persistence.sql. Everything runs
-- in a single transaction, so a failure leaves the database unchanged.
--
-- 1. medicines gains a required unit and an is_active flag. disease_id is
--    removed because a medicine can serve more than one disease.
-- 2. medicine_demand_rates stores one provisional rate per medicine per
--    disease. per_case = NULL means "set locally".
-- 3. Every hospital receives the canonical medicine catalog and its seeded
--    rates. Existing stock is never changed.
-- 4. The old aggregate rows "Dengue medicines" and "Cholera medicines" are
--    marked inactive instead of deleted, so any stock or movement history on
--    them is preserved for manual transfer.

begin;

alter table medicines
    add column is_active boolean not null default true;

update medicines set unit = 'units' where unit is null;

alter table medicines
    alter column unit set default 'units',
    alter column unit set not null;

drop index if exists medicines_disease_id_idx;

alter table medicines
    drop column disease_id;

-- 005 normally inserts cholera, but an older production database may have
-- applied an earlier 005. Keep 006 self-contained so the rate seed below always
-- finds both diseases.
insert into diseases (name)
values ('dengue'), ('cholera')
on conflict do nothing;

create table medicine_demand_rates (
    id integer generated always as identity primary key,
    medicine_id integer not null references medicines (id) on delete cascade,
    disease_id integer not null references diseases (id) on delete restrict,
    per_case numeric(12, 2)
        constraint medicine_demand_rates_per_case_check
        check (per_case is null or per_case >= 0),
    applies_to text not null default 'all'
        constraint medicine_demand_rates_applies_to_check
        check (applies_to in ('all', 'severe', 'antibiotic', 'under5', 'group_a', 'group_bc')),
    applies_to_share numeric(5, 4) not null default 1.0
        constraint medicine_demand_rates_share_check
        check (applies_to_share >= 0 and applies_to_share <= 1),
    note text,
    is_active boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create unique index medicine_demand_rates_medicine_disease_unique_idx
    on medicine_demand_rates (medicine_id, disease_id);
create index medicine_demand_rates_disease_id_idx
    on medicine_demand_rates (disease_id);

create trigger medicine_demand_rates_set_updated_at
    before update
    on medicine_demand_rates
    for each row
    execute function set_updated_at();

insert into medicines (hospital_id, name, unit, quantity, is_active)
select h.id, catalog.name, catalog.unit, 0, true
from hospitals h
cross join (
    values
        ('Paracetamol 500 mg tablets', 'tablets'),
        ('ORS', 'litres'),
        ('Ringer''s lactate', 'litres'),
        ('IV isotonic crystalloid (Ringer''s lactate or normal saline)', 'litres'),
        ('IV infusion set', 'sets'),
        ('IV cannula', 'units'),
        ('Antibiotic course', 'courses'),
        ('Zinc blister (10 tablets)', 'blisters')
) as catalog(name, unit)
where not exists (
    select 1
    from medicines m
    where m.hospital_id = h.id
      and lower(btrim(m.name)) = lower(catalog.name)
);

insert into medicine_demand_rates
    (medicine_id, disease_id, per_case, applies_to, applies_to_share, note)
select m.id, d.id, catalog.per_case, catalog.applies_to,
       catalog.applies_to_share, catalog.note
from (
    values
        (
            'Paracetamol 500 mg tablets', 'dengue', 12::numeric, 'all', 1.0::numeric,
            'Provisional planning value. Assumption: about 3 doses/day for about 4 days; adult dose, 6-8 h apart. Never stock aspirin or NSAIDs for dengue. Verify against hospital protocol / national guidelines.'
        ),
        (
            'ORS', 'cholera', 10::numeric, 'all', 1.0::numeric,
            'Provisional planning value. Assumes 1 L sachets; verify against hospital protocol / national guidelines.'
        ),
        (
            'ORS', 'dengue', null::numeric, 'all', 1.0::numeric,
            'Set locally. ORS is not sourced for dengue in this provisional profile; verify against hospital protocol / national guidelines.'
        ),
        (
            'Ringer''s lactate', 'cholera', 10::numeric, 'severe', 0.20::numeric,
            'Provisional planning value; verify against hospital protocol / national guidelines.'
        ),
        (
            'IV isotonic crystalloid (Ringer''s lactate or normal saline)', 'dengue', null::numeric, 'group_bc', 0.20::numeric,
            'Set locally: depends on weight and clinical response. Verify against hospital protocol / national guidelines.'
        ),
        (
            'IV infusion set', 'cholera', 5::numeric, 'severe', 0.20::numeric,
            'Provisional planning value; 1 set per 2 L RL. Verify against hospital protocol / national guidelines.'
        ),
        (
            'IV infusion set', 'dengue', null::numeric, 'group_bc', 0.20::numeric,
            'Set locally: depends on clinical response. Verify against hospital protocol / national guidelines.'
        ),
        (
            'IV cannula', 'cholera', 3::numeric, 'severe', 0.20::numeric,
            'Provisional planning value; verify against hospital protocol / national guidelines.'
        ),
        (
            'IV cannula', 'dengue', null::numeric, 'group_bc', 0.20::numeric,
            'Set locally: depends on clinical response. Verify against hospital protocol / national guidelines.'
        ),
        (
            'Antibiotic course', 'cholera', 1::numeric, 'antibiotic', 0.60::numeric,
            'Provisional planning value. Doxycycline 300 mg adult single dose, or azithromycin 1 g / 20 mg/kg for children and pregnancy. Verify against hospital protocol / national guidelines.'
        ),
        (
            'Zinc blister (10 tablets)', 'cholera', 1::numeric, 'under5', 0.20::numeric,
            'Provisional planning value; verify against hospital protocol / national guidelines.'
        )
) as catalog(medicine_name, disease_name, per_case, applies_to, applies_to_share, note)
join diseases d on lower(d.name) = catalog.disease_name
join medicines m on lower(btrim(m.name)) = lower(catalog.medicine_name)
on conflict (medicine_id, disease_id) do nothing;

update medicines
set is_active = false
where lower(btrim(name)) in ('dengue medicines', 'cholera medicines');

commit;
