-- ============================================================================
-- PEOPLE'S PHYSIO — HOSPITALS, SESSION HISTORY & SPLIT PAYMENTS
-- One-shot, non-destructive migration.
-- Run ONCE in Supabase Dashboard -> SQL Editor.
--
-- Safe to run on the existing database:
--   * no table is dropped or recreated
--   * existing clients / appointments / sales are preserved
--   * new columns are nullable so old rows keep working
-- ============================================================================

begin;

-- ============================================================================
-- 1. HOSPITALS
-- ============================================================================
create table if not exists public.hospitals (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(trim(name)) > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.hospitals (name)
values ('JMH Hospital'), ('Lifeline Hospital')
on conflict (name) do nothing;

-- ============================================================================
-- 2. CLIENTS: registration (default) hospital
-- ============================================================================
alter table public.clients
  add column if not exists registration_hospital_id uuid
  references public.hospitals(id) on update cascade on delete set null;

create index if not exists idx_clients_registration_hospital
  on public.clients(registration_hospital_id);

-- ============================================================================
-- 3. APPOINTMENTS: per-visit hospital, session number, base session amount
-- ============================================================================
alter table public.appointments
  add column if not exists hospital_id uuid
  references public.hospitals(id) on update cascade on delete set null;

alter table public.appointments
  add column if not exists session_number integer;

alter table public.appointments
  add column if not exists session_amount numeric(10, 2);

create index if not exists idx_appointments_hospital
  on public.appointments(hospital_id);

-- One session number per patient; cancelled / pending rows stay NULL.
create unique index if not exists uq_appointments_client_session
  on public.appointments(client_id, session_number)
  where session_number is not null;

-- ============================================================================
-- 4. HOSPITAL PAYMENT SETTINGS (percentage split, configurable per hospital)
-- ============================================================================
create table if not exists public.hospital_payment_settings (
  hospital_id uuid primary key
    references public.hospitals(id) on update cascade on delete cascade,
  hospital_percentage numeric(5, 2) not null default 30
    check (hospital_percentage >= 0 and hospital_percentage <= 100),
  personal_percentage numeric(5, 2) not null default 70
    check (personal_percentage >= 0 and personal_percentage <= 100),
  updated_by_uid text,
  updated_at timestamptz not null default now(),
  constraint chk_hospital_payment_split
    check (hospital_percentage + personal_percentage = 100)
);

insert into public.hospital_payment_settings (hospital_id)
select id from public.hospitals
on conflict (hospital_id) do nothing;

-- ============================================================================
-- 5. PER-SESSION SPLIT PAYMENTS
--    Two rows per session: payment_kind = 'hospital' and 'personal'.
--    Hospital charges and personal income are never mixed in one row.
-- ============================================================================
create table if not exists public.session_payments (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid not null
    references public.appointments(id) on update cascade on delete cascade,
  client_id text not null
    references public.clients(client_id) on update cascade on delete cascade,
  hospital_id uuid
    references public.hospitals(id) on update cascade on delete set null,
  payment_kind text not null check (payment_kind in ('hospital', 'personal')),
  amount numeric(10, 2) not null default 0 check (amount >= 0),
  percentage numeric(5, 2)
    check (percentage is null or (percentage >= 0 and percentage <= 100)),
  status text not null default 'Pending'
    check (status in ('Paid', 'Pending', 'Partial')),
  payment_date date,
  payment_method text
    check (payment_method is null or payment_method in
      ('Cash', 'Card', 'Bank Transfer', 'Online', 'Insurance')),
  notes text,
  is_manual boolean not null default false,
  created_by_uid text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uq_session_payment_kind unique (appointment_id, payment_kind)
);

create index if not exists idx_session_payments_client
  on public.session_payments(client_id);
create index if not exists idx_session_payments_hospital
  on public.session_payments(hospital_id);
create index if not exists idx_session_payments_date
  on public.session_payments(payment_date);
create index if not exists idx_session_payments_status
  on public.session_payments(status);

-- ============================================================================
-- 5B. TREATMENT RECORDS: free-text prescription / condition notes per session
-- ============================================================================
alter table public.treatment_records
  add column if not exists prescription text;

-- ============================================================================
-- 6. UPDATED_AT TRIGGERS
-- ============================================================================
drop trigger if exists trg_hospitals_updated_at on public.hospitals;
create trigger trg_hospitals_updated_at
  before update on public.hospitals
  for each row execute function public.set_updated_at();

drop trigger if exists trg_hospital_payment_settings_updated_at
  on public.hospital_payment_settings;
create trigger trg_hospital_payment_settings_updated_at
  before update on public.hospital_payment_settings
  for each row execute function public.set_updated_at();

drop trigger if exists trg_session_payments_updated_at on public.session_payments;
create trigger trg_session_payments_updated_at
  before update on public.session_payments
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 7. SESSION NUMBER ASSIGNMENT
--    Only Completed sessions get a number.
--    Numbers are assigned once and never renumbered on later edits.
-- ============================================================================
create or replace function public.assign_session_number()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.status = 'Completed' and new.session_number is null then
    -- Serialise numbering per patient to avoid duplicates on concurrent writes.
    perform pg_advisory_xact_lock(hashtext(new.client_id));

    select coalesce(max(session_number), 0) + 1
      into new.session_number
      from public.appointments
     where client_id = new.client_id
       and session_number is not null;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_appointments_session_number on public.appointments;
create trigger trg_appointments_session_number
  before insert or update of status on public.appointments
  for each row execute function public.assign_session_number();

-- ============================================================================
-- 8. APPOINTMENT DEFAULTS
--    Keep the per-session amount in sync with the existing fee column and
--    default the hospital from the patient's registration hospital when the
--    UI does not send one. Every visit can still override the hospital.
-- ============================================================================
create or replace function public.set_appointment_defaults()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.hospital_id is null then
    select c.registration_hospital_id
      into new.hospital_id
      from public.clients c
     where c.client_id = new.client_id;
  end if;

  if new.session_amount is null then
    new.session_amount := coalesce(new.fee, 0);
  end if;

  return new;
end;
$$;

drop trigger if exists trg_appointments_defaults on public.appointments;
create trigger trg_appointments_defaults
  before insert on public.appointments
  for each row execute function public.set_appointment_defaults();

-- ============================================================================
-- 9. BACKFILL EXISTING DATA (non-destructive)
-- ============================================================================
-- Session numbers for existing completed appointments, per patient.
with numbered as (
  select id,
         client_id,
         row_number() over (
           partition by client_id
           order by date asc, time asc, created_at asc
         ) as rn
    from public.appointments
   where status = 'Completed'
)
update public.appointments a
   set session_number = n.rn
  from numbered n
 where a.id = n.id
   and a.session_number is null
   and not exists (
     select 1
       from public.appointments x
      where x.client_id = a.client_id
        and x.session_number is not null
   );

-- Keep the new base amount in sync with the existing fee column.
update public.appointments
   set session_amount = fee
 where session_amount is null
   and fee is not null;

-- ============================================================================
-- 10. GRANTS (least privilege; anon stays blocked)
-- ============================================================================
-- RLS still restricts writes to administrators; grants only make the tables
-- reachable for the authenticated role.
grant select, insert, update, delete on public.hospitals to authenticated;
grant select, insert, update, delete on public.hospital_payment_settings to authenticated;
grant select, insert, update, delete on public.session_payments to authenticated;

-- ============================================================================
-- 11. ROW LEVEL SECURITY
-- ============================================================================
alter table public.hospitals enable row level security;
alter table public.hospitals force row level security;

alter table public.hospital_payment_settings enable row level security;
alter table public.hospital_payment_settings force row level security;

alter table public.session_payments enable row level security;
alter table public.session_payments force row level security;

-- HOSPITALS: active staff can read; only administrators can modify.
drop policy if exists "hospitals_staff_select" on public.hospitals;
create policy "hospitals_staff_select"
  on public.hospitals for select to authenticated
  using (public.is_active_staff());

drop policy if exists "hospitals_admin_insert" on public.hospitals;
create policy "hospitals_admin_insert"
  on public.hospitals for insert to authenticated
  with check (public.is_admin());

drop policy if exists "hospitals_admin_update" on public.hospitals;
create policy "hospitals_admin_update"
  on public.hospitals for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "hospitals_admin_delete" on public.hospitals;
create policy "hospitals_admin_delete"
  on public.hospitals for delete to authenticated
  using (public.is_admin());

-- PAYMENT SETTINGS: active staff can read; only administrators can change.
drop policy if exists "hospital_payment_settings_staff_select"
  on public.hospital_payment_settings;
create policy "hospital_payment_settings_staff_select"
  on public.hospital_payment_settings for select to authenticated
  using (public.is_active_staff());

drop policy if exists "hospital_payment_settings_admin_insert"
  on public.hospital_payment_settings;
create policy "hospital_payment_settings_admin_insert"
  on public.hospital_payment_settings for insert to authenticated
  with check (public.is_admin());

drop policy if exists "hospital_payment_settings_admin_update"
  on public.hospital_payment_settings;
create policy "hospital_payment_settings_admin_update"
  on public.hospital_payment_settings for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "hospital_payment_settings_admin_delete"
  on public.hospital_payment_settings;
create policy "hospital_payment_settings_admin_delete"
  on public.hospital_payment_settings for delete to authenticated
  using (public.is_admin());

-- SESSION PAYMENTS: active staff read/write; only administrators delete.
drop policy if exists "session_payments_staff_select" on public.session_payments;
create policy "session_payments_staff_select"
  on public.session_payments for select to authenticated
  using (public.is_active_staff());

drop policy if exists "session_payments_staff_insert" on public.session_payments;
create policy "session_payments_staff_insert"
  on public.session_payments for insert to authenticated
  with check (public.is_active_staff());

drop policy if exists "session_payments_staff_update" on public.session_payments;
create policy "session_payments_staff_update"
  on public.session_payments for update to authenticated
  using (public.is_active_staff()) with check (public.is_active_staff());

drop policy if exists "session_payments_admin_delete" on public.session_payments;
create policy "session_payments_admin_delete"
  on public.session_payments for delete to authenticated
  using (public.is_admin());

commit;

-- Make the new tables/columns visible to the Supabase API immediately.
notify pgrst, 'reload schema';

-- ============================================================================
-- DONE.
-- Default split is 30% hospital / 70% personal for both hospitals.
-- Change it later from the app: Settings -> Hospital Payment Settings
-- (Administrators only).
-- ============================================================================
