-- ============================================================================
-- PEOPLE'S PHYSIO — FINAL SUPABASE DATABASE SCHEMA & SECURITY SCRIPT
-- ============================================================================
-- Project         : Physio (Supabase PostgreSQL)
-- Frontend        : React + Vite (Nufa13/pphysio) | Hosting: Netlify
-- Authentication  : Firebase Authentication (Third-Party JWT Integration)
--
-- SAFETY & REPEATABILITY:
-- - Non-destructive: No DROP TABLE, TRUNCATE, or DELETE statements.
-- - Safe migrations: Includes ALTER TABLE ... ADD COLUMN IF NOT EXISTS.
-- - Repeatable policies: Safely drops each named policy before recreating it.
-- - Single transaction: Runs atomically inside BEGIN ... COMMIT.
-- - Zero passwords in PostgreSQL: Uses Firebase JWT (auth.jwt() ->> 'sub').
-- ============================================================================

begin;

-- ============================================================================
-- 1. EXTENSIONS
-- ============================================================================
create extension if not exists "pgcrypto";

-- ============================================================================
-- 2. SEQUENCES
-- ============================================================================
create sequence if not exists public.client_code_seq start with 1 increment by 1;
create sequence if not exists public.appointment_code_seq start with 1 increment by 1;
create sequence if not exists public.sale_code_seq start with 1 increment by 1;
create sequence if not exists public.payment_code_seq start with 1 increment by 1;
create sequence if not exists public.treatment_code_seq start with 1 increment by 1;

-- ============================================================================
-- 3. TABLES & SAFE ADDITIVE MIGRATIONS (11 TABLES)
-- ============================================================================

-- 3A. STAFF USERS
create table if not exists public.staff_users (
  id uuid primary key default gen_random_uuid(),
  firebase_uid text unique not null check (char_length(trim(firebase_uid)) > 0),
  email text unique not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  name text not null check (char_length(trim(name)) > 0),
  role text not null check (role in ('Administrator', 'Physiotherapist', 'Receptionist')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.staff_users add column if not exists firebase_uid text;
alter table public.staff_users add column if not exists email text;
alter table public.staff_users add column if not exists is_active boolean not null default true;
alter table public.staff_users add column if not exists updated_at timestamptz not null default now();

-- 3B. THERAPISTS
create table if not exists public.therapists (
  id uuid primary key default gen_random_uuid(),
  staff_user_id uuid references public.staff_users(id) on delete set null,
  name text unique not null check (char_length(trim(name)) > 0),
  specialization text not null default 'Physiotherapy',
  phone text,
  email text check (email is null or email = '' or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.therapists add column if not exists staff_user_id uuid references public.staff_users(id) on delete set null;
alter table public.therapists add column if not exists specialization text not null default 'Physiotherapy';
alter table public.therapists add column if not exists phone text;
alter table public.therapists add column if not exists email text;
alter table public.therapists add column if not exists is_active boolean not null default true;
alter table public.therapists add column if not exists updated_at timestamptz not null default now();

-- 3C. CLIENTS
create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  client_id text unique not null check (client_id ~ '^PP-[0-9]{3,}$'),
  first_name text not null check (char_length(trim(first_name)) > 0),
  last_name text not null check (char_length(trim(last_name)) > 0),
  nic text,
  dob date check (dob is null or dob <= current_date),
  gender text not null default 'Male' check (gender in ('Male', 'Female', 'Other')),
  phone text not null check (char_length(trim(phone)) >= 7),
  email text check (email is null or email = '' or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  address text,
  district text default 'Colombo',
  referred_by text,
  condition text,
  condition_history text,
  notes text,
  status text not null default 'Active' check (status in ('Active', 'Inactive')),
  created_by_uid text,
  created_at date not null default current_date,
  updated_at timestamptz not null default now()
);
alter table public.clients add column if not exists condition_history text;
alter table public.clients add column if not exists created_by_uid text;
alter table public.clients add column if not exists updated_at timestamptz not null default now();

-- 3D. APPOINTMENTS
create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  appointment_id text unique not null check (appointment_id ~ '^APT-[0-9]{3,}$'),
  client_id text not null references public.clients(client_id) on update cascade on delete cascade,
  client_name text not null check (char_length(trim(client_name)) > 0),
  therapist_id uuid references public.therapists(id) on update cascade on delete set null,
  therapist text not null check (char_length(trim(therapist)) > 0),
  date date not null,
  time text not null check (time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  duration integer not null default 60 check (duration in (15, 30, 45, 60, 90, 120)),
  type text not null check (
    type in (
      'Assessment',
      'Physiotherapy Session',
      'Follow-up',
      'Electrotherapy',
      'Manual Therapy',
      'Exercise Therapy',
      'Hydrotherapy',
      'Sports Rehabilitation'
    )
  ),
  status text not null default 'Confirmed' check (
    status in ('Pending', 'Confirmed', 'Completed', 'Cancelled', 'No-Show')
  ),
  fee numeric(10, 2) not null default 0 check (fee >= 0),
  paid boolean not null default false,
  notes text,
  created_by_uid text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.appointments add column if not exists therapist_id uuid references public.therapists(id) on update cascade on delete set null;
alter table public.appointments add column if not exists created_by_uid text;
alter table public.appointments add column if not exists updated_at timestamptz not null default now();

-- 3E. DAILY SCHEDULES
create table if not exists public.daily_schedules (
  id uuid primary key default gen_random_uuid(),
  schedule_date date not null,
  therapist_id uuid references public.therapists(id) on update cascade on delete cascade,
  therapist_name text not null check (char_length(trim(therapist_name)) > 0),
  start_time text not null default '08:00' check (start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  end_time text not null default '18:00' check (end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  is_available boolean not null default true,
  notes text,
  created_by_uid text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_daily_schedules_hours check (end_time > start_time),
  constraint uq_daily_schedules_date_therapist unique (schedule_date, therapist_name)
);
alter table public.daily_schedules add column if not exists created_by_uid text;
alter table public.daily_schedules add column if not exists updated_at timestamptz not null default now();

-- 3F. SALES
create table if not exists public.sales (
  id uuid primary key default gen_random_uuid(),
  sale_id text unique not null check (sale_id ~ '^SAL-[0-9]{3,}$'),
  client_id text references public.clients(client_id) on update cascade on delete set null,
  client_name text not null check (char_length(trim(client_name)) > 0),
  amount numeric(10, 2) not null check (amount >= 0),
  date date not null default current_date,
  session_type text check (
    session_type is null or session_type = '' or session_type in (
      'Assessment',
      'Physiotherapy Session',
      'Follow-up',
      'Electrotherapy',
      'Manual Therapy',
      'Exercise Therapy',
      'Hydrotherapy',
      'Sports Rehabilitation'
    )
  ),
  notes text,
  appointment_id text references public.appointments(appointment_id) on update cascade on delete set null,
  created_by_uid text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.sales add column if not exists created_by_uid text;
alter table public.sales add column if not exists updated_at timestamptz not null default now();

-- 3G. PAYMENTS
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  payment_id text unique not null check (payment_id ~ '^PAY-[0-9]{3,}$'),
  sale_id text references public.sales(sale_id) on update cascade on delete set null,
  appointment_id text references public.appointments(appointment_id) on update cascade on delete set null,
  client_id text references public.clients(client_id) on update cascade on delete set null,
  client_name text not null check (char_length(trim(client_name)) > 0),
  amount numeric(10, 2) not null check (amount >= 0),
  currency text not null default 'LKR' check (currency in ('LKR', 'USD')),
  payment_method text not null default 'Cash' check (
    payment_method in ('Cash', 'Card', 'Bank Transfer', 'Online', 'Insurance')
  ),
  payment_status text not null default 'Paid' check (
    payment_status in ('Paid', 'Pending', 'Partial', 'Refunded')
  ),
  reference_no text,
  paid_at timestamptz not null default now(),
  notes text,
  received_by_uid text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.payments add column if not exists received_by_uid text;
alter table public.payments add column if not exists updated_at timestamptz not null default now();

-- 3H. TREATMENT RECORDS
create table if not exists public.treatment_records (
  id uuid primary key default gen_random_uuid(),
  record_code text unique not null check (record_code ~ '^TRT-[0-9]{3,}$'),
  client_id text not null references public.clients(client_id) on update cascade on delete cascade,
  appointment_id text references public.appointments(appointment_id) on update cascade on delete set null,
  therapist_id uuid references public.therapists(id) on update cascade on delete set null,
  therapist_name text not null check (char_length(trim(therapist_name)) > 0),
  session_date date not null default current_date,
  session_type text not null check (
    session_type in (
      'Assessment',
      'Physiotherapy Session',
      'Follow-up',
      'Electrotherapy',
      'Manual Therapy',
      'Exercise Therapy',
      'Hydrotherapy',
      'Sports Rehabilitation'
    )
  ),
  chief_complaint text,
  treatment_given text not null check (char_length(trim(treatment_given)) > 0),
  exercises_prescribed text,
  pain_level_before integer check (pain_level_before is null or pain_level_before between 0 and 10),
  pain_level_after integer check (pain_level_after is null or pain_level_after between 0 and 10),
  progress_notes text,
  next_session_plan text,
  created_by_uid text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.treatment_records add column if not exists created_by_uid text;
alter table public.treatment_records add column if not exists updated_at timestamptz not null default now();

-- 3I. MEDICAL HISTORY
create table if not exists public.medical_history (
  id uuid primary key default gen_random_uuid(),
  client_id text not null references public.clients(client_id) on update cascade on delete cascade,
  recorded_date date not null default current_date,
  category text not null default 'Diagnosis' check (
    category in ('Diagnosis', 'Surgery', 'Injury', 'Allergy', 'Medication', 'Chronic Condition', 'Other')
  ),
  title text not null check (char_length(trim(title)) > 0),
  description text,
  severity text check (severity is null or severity in ('Mild', 'Moderate', 'Severe', 'Resolved')),
  is_active boolean not null default true,
  recorded_by_uid text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.medical_history add column if not exists recorded_by_uid text;
alter table public.medical_history add column if not exists updated_at timestamptz not null default now();

-- 3J. NOTIFICATIONS
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_uid text references public.staff_users(firebase_uid) on update cascade on delete cascade,
  recipient_role text not null default 'All' check (
    recipient_role in ('All', 'Administrator', 'Physiotherapist', 'Receptionist')
  ),
  title text not null check (char_length(trim(title)) > 0),
  message text not null check (char_length(trim(message)) > 0),
  type text not null default 'system' check (type in ('appointment', 'payment', 'system', 'reminder')),
  related_client_id text references public.clients(client_id) on update cascade on delete set null,
  related_appointment_id text references public.appointments(appointment_id) on update cascade on delete set null,
  is_read boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

-- 3K. CLINIC SETTINGS
create table if not exists public.clinic_settings (
  id integer primary key default 1 check (id = 1),
  name text not null default 'People''s Physio',
  tagline text default 'Your Health, Our Priority',
  reg_no text default 'PHY/SL/2020/001',
  phone text default '+94 77 123 4567',
  email text default 'info@peoplesphysio.lk' check (email is null or email = '' or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  address text default 'No. 25, Galle Road, Colombo 06, Sri Lanka',
  open_time text not null default '08:00' check (open_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  close_time text not null default '18:00' check (close_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  currency text not null default 'LKR' check (currency in ('LKR', 'USD')),
  date_format text not null default 'DD/MM/YYYY' check (date_format in ('DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD')),
  updated_at timestamptz not null default now(),
  constraint chk_clinic_settings_hours check (close_time > open_time)
);
alter table public.clinic_settings add column if not exists reg_no text default 'PHY/SL/2020/001';
alter table public.clinic_settings add column if not exists updated_at timestamptz not null default now();

-- ============================================================================
-- 4. INDEXES
-- ============================================================================
create index if not exists idx_staff_users_firebase_uid on public.staff_users(firebase_uid);
create index if not exists idx_staff_users_role_active on public.staff_users(role, is_active);

create index if not exists idx_clients_status on public.clients(status);
create index if not exists idx_clients_district on public.clients(district);
create index if not exists idx_clients_phone on public.clients(phone);
create index if not exists idx_clients_nic on public.clients(nic);
create index if not exists idx_clients_name on public.clients(first_name, last_name);

create index if not exists idx_appointments_date_time on public.appointments(date, time);
create index if not exists idx_appointments_client_id on public.appointments(client_id);
create index if not exists idx_appointments_therapist on public.appointments(therapist);
create index if not exists idx_appointments_status on public.appointments(status);
create index if not exists idx_appointments_paid on public.appointments(paid);

create index if not exists idx_daily_schedules_date on public.daily_schedules(schedule_date);
create index if not exists idx_daily_schedules_therapist on public.daily_schedules(therapist_id);

create index if not exists idx_sales_date on public.sales(date);
create index if not exists idx_sales_client_id on public.sales(client_id);
create index if not exists idx_sales_appointment_id on public.sales(appointment_id);

create index if not exists idx_payments_client_id on public.payments(client_id);
create index if not exists idx_payments_appointment_id on public.payments(appointment_id);
create index if not exists idx_payments_sale_id on public.payments(sale_id);
create index if not exists idx_payments_status on public.payments(payment_status);
create index if not exists idx_payments_paid_at on public.payments(paid_at);

create index if not exists idx_treatment_records_client_id on public.treatment_records(client_id);
create index if not exists idx_treatment_records_appointment_id on public.treatment_records(appointment_id);
create index if not exists idx_treatment_records_session_date on public.treatment_records(session_date);

create index if not exists idx_medical_history_client_id on public.medical_history(client_id);
create index if not exists idx_medical_history_active on public.medical_history(client_id, is_active);

create index if not exists idx_notifications_recipient_uid on public.notifications(recipient_uid, is_read);
create index if not exists idx_notifications_role on public.notifications(recipient_role, is_read);

-- ============================================================================
-- 5. FIREBASE JWT HELPER FUNCTIONS & SECURE ADMIN BOOTSTRAP
-- ============================================================================
create or replace function public.current_firebase_uid()
returns text
language sql
stable
set search_path = public, pg_temp
as $$
  select nullif(auth.jwt() ->> 'sub', '');
$$;

create or replace function public.current_staff_role()
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select role
  from public.staff_users
  where firebase_uid = public.current_firebase_uid()
    and is_active = true
  limit 1;
$$;

create or replace function public.is_active_staff()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.staff_users
    where firebase_uid = public.current_firebase_uid()
      and is_active = true
  );
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.current_staff_role() = 'Administrator';
$$;

revoke all on function public.current_firebase_uid() from public, anon;
grant execute on function public.current_firebase_uid() to authenticated;

revoke all on function public.current_staff_role() from public, anon;
grant execute on function public.current_staff_role() to authenticated;

revoke all on function public.is_active_staff() from public, anon;
grant execute on function public.is_active_staff() to authenticated;

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- Concurrency-safe, one-time first Administrator registration.
-- Uses EXCLUSIVE table lock + input validation + SQL Editor / service_role only.
create or replace function public.register_first_admin(
  p_firebase_uid text,
  p_email text,
  p_name text default 'Admin'
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid text;
  v_email text;
  v_name text;
  v_id uuid;
begin
  v_uid := trim(coalesce(p_firebase_uid, ''));
  v_email := lower(trim(coalesce(p_email, '')));
  v_name := trim(coalesce(p_name, ''));

  if char_length(v_uid) = 0 then
    raise exception 'p_firebase_uid must not be empty.';
  end if;

  if v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'p_email must be a valid email address.';
  end if;

  if char_length(v_name) = 0 then
    raise exception 'p_name must not be empty.';
  end if;

  -- Prevent concurrent race conditions when bootstrapping the first admin
  lock table public.staff_users in exclusive mode;

  if exists (select 1 from public.staff_users where role = 'Administrator') then
    raise exception 'An Administrator is already registered.';
  end if;

  insert into public.staff_users (firebase_uid, email, name, role, is_active)
  values (v_uid, v_email, v_name, 'Administrator', true)
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.register_first_admin(text, text, text) from public, anon, authenticated;

-- ============================================================================
-- 6. TRIGGERS (JWT-Derived Ownership, Auto Codes, Immutable Guards)
-- ============================================================================
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Always derive created_by_uid from verified Firebase JWT (never trust client input)
create or replace function public.enforce_created_by_uid()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    new.created_by_uid := public.current_firebase_uid();
  elsif tg_op = 'UPDATE' then
    new.created_by_uid := old.created_by_uid;
  end if;
  return new;
end;
$$;

create or replace function public.assign_client_code_and_uid()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.client_id is null or trim(new.client_id) = '' then
    new.client_id := 'PP-' || lpad(nextval('public.client_code_seq')::text, 3, '0');
  end if;
  new.created_by_uid := public.current_firebase_uid();
  return new;
end;
$$;

create or replace function public.assign_appointment_code_and_uid()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.appointment_id is null or trim(new.appointment_id) = '' then
    new.appointment_id := 'APT-' || lpad(nextval('public.appointment_code_seq')::text, 3, '0');
  end if;
  new.created_by_uid := public.current_firebase_uid();
  return new;
end;
$$;

create or replace function public.assign_sale_code_and_uid()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.sale_id is null or trim(new.sale_id) = '' then
    new.sale_id := 'SAL-' || lpad(nextval('public.sale_code_seq')::text, 3, '0');
  end if;
  new.created_by_uid := public.current_firebase_uid();
  return new;
end;
$$;

create or replace function public.assign_payment_code_and_uid()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.payment_id is null or trim(new.payment_id) = '' then
    new.payment_id := 'PAY-' || lpad(nextval('public.payment_code_seq')::text, 3, '0');
  end if;
  if tg_op = 'INSERT' then
    new.received_by_uid := public.current_firebase_uid();
  elsif tg_op = 'UPDATE' then
    new.received_by_uid := old.received_by_uid;
  end if;
  return new;
end;
$$;

create or replace function public.assign_treatment_code_and_uid()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.record_code is null or trim(new.record_code) = '' then
    new.record_code := 'TRT-' || lpad(nextval('public.treatment_code_seq')::text, 3, '0');
  end if;
  new.created_by_uid := public.current_firebase_uid();
  return new;
end;
$$;

create or replace function public.enforce_recorded_by_uid()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    new.recorded_by_uid := public.current_firebase_uid();
  elsif tg_op = 'UPDATE' then
    new.recorded_by_uid := old.recorded_by_uid;
  end if;
  return new;
end;
$$;

-- Prevent non-admin staff from modifying any notification column except is_read and read_at
create or replace function public.guard_notification_update()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if not public.is_admin() then
    if new.id is distinct from old.id
      or new.recipient_uid is distinct from old.recipient_uid
      or new.recipient_role is distinct from old.recipient_role
      or new.title is distinct from old.title
      or new.message is distinct from old.message
      or new.type is distinct from old.type
      or new.related_client_id is distinct from old.related_client_id
      or new.related_appointment_id is distinct from old.related_appointment_id
      or new.created_at is distinct from old.created_at
    then
      raise exception 'Only is_read and read_at may be updated on notifications.';
    end if;
  end if;

  if new.is_read = true and new.read_at is null then
    new.read_at := now();
  elsif new.is_read = false then
    new.read_at := null;
  end if;

  return new;
end;
$$;

-- Updated_at triggers
drop trigger if exists trg_staff_users_updated_at on public.staff_users;
create trigger trg_staff_users_updated_at before update on public.staff_users for each row execute function public.set_updated_at();

drop trigger if exists trg_therapists_updated_at on public.therapists;
create trigger trg_therapists_updated_at before update on public.therapists for each row execute function public.set_updated_at();

drop trigger if exists trg_clients_updated_at on public.clients;
create trigger trg_clients_updated_at before update on public.clients for each row execute function public.set_updated_at();

drop trigger if exists trg_appointments_updated_at on public.appointments;
create trigger trg_appointments_updated_at before update on public.appointments for each row execute function public.set_updated_at();

drop trigger if exists trg_daily_schedules_updated_at on public.daily_schedules;
create trigger trg_daily_schedules_updated_at before update on public.daily_schedules for each row execute function public.set_updated_at();

drop trigger if exists trg_sales_updated_at on public.sales;
create trigger trg_sales_updated_at before update on public.sales for each row execute function public.set_updated_at();

drop trigger if exists trg_payments_updated_at on public.payments;
create trigger trg_payments_updated_at before update on public.payments for each row execute function public.set_updated_at();

drop trigger if exists trg_treatment_records_updated_at on public.treatment_records;
create trigger trg_treatment_records_updated_at before update on public.treatment_records for each row execute function public.set_updated_at();

drop trigger if exists trg_medical_history_updated_at on public.medical_history;
create trigger trg_medical_history_updated_at before update on public.medical_history for each row execute function public.set_updated_at();

drop trigger if exists trg_clinic_settings_updated_at on public.clinic_settings;
create trigger trg_clinic_settings_updated_at before update on public.clinic_settings for each row execute function public.set_updated_at();

-- Code & JWT ownership triggers
drop trigger if exists trg_clients_before_insert on public.clients;
create trigger trg_clients_before_insert before insert on public.clients for each row execute function public.assign_client_code_and_uid();

drop trigger if exists trg_clients_preserve_uid on public.clients;
create trigger trg_clients_preserve_uid before update on public.clients for each row execute function public.enforce_created_by_uid();

drop trigger if exists trg_appointments_before_insert on public.appointments;
create trigger trg_appointments_before_insert before insert on public.appointments for each row execute function public.assign_appointment_code_and_uid();

drop trigger if exists trg_appointments_preserve_uid on public.appointments;
create trigger trg_appointments_preserve_uid before update on public.appointments for each row execute function public.enforce_created_by_uid();

drop trigger if exists trg_daily_schedules_uid on public.daily_schedules;
create trigger trg_daily_schedules_uid before insert or update on public.daily_schedules for each row execute function public.enforce_created_by_uid();

drop trigger if exists trg_sales_before_insert on public.sales;
create trigger trg_sales_before_insert before insert on public.sales for each row execute function public.assign_sale_code_and_uid();

drop trigger if exists trg_sales_preserve_uid on public.sales;
create trigger trg_sales_preserve_uid before update on public.sales for each row execute function public.enforce_created_by_uid();

drop trigger if exists trg_payments_before_write on public.payments;
create trigger trg_payments_before_write before insert or update on public.payments for each row execute function public.assign_payment_code_and_uid();

drop trigger if exists trg_treatment_records_before_insert on public.treatment_records;
create trigger trg_treatment_records_before_insert before insert on public.treatment_records for each row execute function public.assign_treatment_code_and_uid();

drop trigger if exists trg_treatment_records_preserve_uid on public.treatment_records;
create trigger trg_treatment_records_preserve_uid before update on public.treatment_records for each row execute function public.enforce_created_by_uid();

drop trigger if exists trg_medical_history_uid on public.medical_history;
create trigger trg_medical_history_uid before insert or update on public.medical_history for each row execute function public.enforce_recorded_by_uid();

drop trigger if exists trg_notifications_guard_update on public.notifications;
create trigger trg_notifications_guard_update before update on public.notifications for each row execute function public.guard_notification_update();

-- ============================================================================
-- 7. VIEWS
-- ============================================================================
create or replace view public.v_daily_schedule
with (security_invoker = true) as
select
  a.id,
  a.appointment_id,
  a.client_id,
  a.client_name,
  a.therapist,
  a.date,
  a.time,
  a.duration,
  a.type,
  a.status,
  a.fee,
  a.paid,
  a.notes
from public.appointments a
where a.status <> 'Cancelled'
order by a.date asc, a.time asc;

create or replace view public.v_billing_summary
with (security_invoker = true) as
select
  coalesce(sum(fee) filter (where paid = true), 0) as collected_revenue,
  coalesce(sum(fee) filter (where paid = false and status <> 'Cancelled'), 0) as outstanding_revenue,
  coalesce(sum(fee) filter (where status <> 'Cancelled'), 0) as total_invoiced,
  count(*) filter (where paid = true) as paid_count,
  count(*) filter (where paid = false and status <> 'Cancelled') as unpaid_count
from public.appointments;

create or replace view public.v_dashboard_stats
with (security_invoker = true) as
select
  (select count(*) from public.clients) as total_clients,
  (select count(*) from public.clients where status = 'Active') as active_clients,
  (select count(*) from public.appointments) as total_appointments,
  (select count(*) from public.appointments where date = current_date) as today_appointments,
  (select count(*) from public.appointments where status = 'Confirmed') as confirmed_appointments,
  (select count(*) from public.appointments where status = 'Completed') as completed_sessions,
  (select count(*) from public.appointments where status = 'Pending') as pending_appointments,
  (select count(*) from public.appointments where status = 'Cancelled') as cancelled_appointments,
  (select coalesce(sum(amount), 0) from public.sales) as total_revenue,
  (select coalesce(sum(fee), 0) from public.appointments where paid = false and status <> 'Cancelled') as pending_revenue,
  (select count(*) from public.sales) as total_sales;

-- ============================================================================
-- 8. LEAST-PRIVILEGE GRANTS & FORCE ROW LEVEL SECURITY
-- ============================================================================
revoke all on schema public from anon;
grant usage on schema public to authenticated;

revoke all on all tables in schema public from anon, public;
revoke all on all sequences in schema public from anon, public;

grant select, insert, update, delete on public.staff_users to authenticated;
grant select, insert, update, delete on public.therapists to authenticated;
grant select, insert, update, delete on public.clients to authenticated;
grant select, insert, update, delete on public.appointments to authenticated;
grant select, insert, update, delete on public.daily_schedules to authenticated;
grant select, insert, update, delete on public.sales to authenticated;
grant select, insert, update, delete on public.payments to authenticated;
grant select, insert, update, delete on public.treatment_records to authenticated;
grant select, insert, update, delete on public.medical_history to authenticated;
grant select, insert, update, delete on public.notifications to authenticated;
grant select, update on public.clinic_settings to authenticated;

grant select on public.v_daily_schedule to authenticated;
grant select on public.v_billing_summary to authenticated;
grant select on public.v_dashboard_stats to authenticated;

grant usage, select on sequence public.client_code_seq to authenticated;
grant usage, select on sequence public.appointment_code_seq to authenticated;
grant usage, select on sequence public.sale_code_seq to authenticated;
grant usage, select on sequence public.payment_code_seq to authenticated;
grant usage, select on sequence public.treatment_code_seq to authenticated;

alter table public.staff_users enable row level security;
alter table public.staff_users force row level security;

alter table public.therapists enable row level security;
alter table public.therapists force row level security;

alter table public.clients enable row level security;
alter table public.clients force row level security;

alter table public.appointments enable row level security;
alter table public.appointments force row level security;

alter table public.daily_schedules enable row level security;
alter table public.daily_schedules force row level security;

alter table public.sales enable row level security;
alter table public.sales force row level security;

alter table public.payments enable row level security;
alter table public.payments force row level security;

alter table public.treatment_records enable row level security;
alter table public.treatment_records force row level security;

alter table public.medical_history enable row level security;
alter table public.medical_history force row level security;

alter table public.notifications enable row level security;
alter table public.notifications force row level security;

alter table public.clinic_settings enable row level security;
alter table public.clinic_settings force row level security;

-- ============================================================================
-- 9. REPEATABLE RLS POLICIES (DROP IF EXISTS BEFORE EVERY CREATE POLICY)
-- ============================================================================

-- Legacy insecure policy cleanup
drop policy if exists "Allow all on staff_users" on public.staff_users;
drop policy if exists "Allow all on therapists" on public.therapists;
drop policy if exists "Allow all on clients" on public.clients;
drop policy if exists "Allow all on appointments" on public.appointments;
drop policy if exists "Allow all on sales" on public.sales;
drop policy if exists "Allow all on clinic_settings" on public.clinic_settings;

-- STAFF_USERS
drop policy if exists "staff_users_select_self_or_admin" on public.staff_users;
create policy "staff_users_select_self_or_admin"
  on public.staff_users for select to authenticated
  using (firebase_uid = public.current_firebase_uid() or public.is_admin());

drop policy if exists "staff_users_admin_insert" on public.staff_users;
create policy "staff_users_admin_insert"
  on public.staff_users for insert to authenticated
  with check (public.is_admin());

drop policy if exists "staff_users_admin_update" on public.staff_users;
create policy "staff_users_admin_update"
  on public.staff_users for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "staff_users_admin_delete" on public.staff_users;
create policy "staff_users_admin_delete"
  on public.staff_users for delete to authenticated
  using (public.is_admin());

-- THERAPISTS
drop policy if exists "therapists_staff_select" on public.therapists;
create policy "therapists_staff_select"
  on public.therapists for select to authenticated
  using (public.is_active_staff());

drop policy if exists "therapists_admin_insert" on public.therapists;
create policy "therapists_admin_insert"
  on public.therapists for insert to authenticated
  with check (public.is_admin());

drop policy if exists "therapists_admin_update" on public.therapists;
create policy "therapists_admin_update"
  on public.therapists for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "therapists_admin_delete" on public.therapists;
create policy "therapists_admin_delete"
  on public.therapists for delete to authenticated
  using (public.is_admin());

-- CLIENTS
drop policy if exists "clients_staff_select" on public.clients;
create policy "clients_staff_select"
  on public.clients for select to authenticated
  using (public.is_active_staff());

drop policy if exists "clients_staff_insert" on public.clients;
create policy "clients_staff_insert"
  on public.clients for insert to authenticated
  with check (public.is_active_staff());

drop policy if exists "clients_staff_update" on public.clients;
create policy "clients_staff_update"
  on public.clients for update to authenticated
  using (public.is_active_staff()) with check (public.is_active_staff());

drop policy if exists "clients_admin_delete" on public.clients;
create policy "clients_admin_delete"
  on public.clients for delete to authenticated
  using (public.is_admin());

-- APPOINTMENTS
drop policy if exists "appointments_staff_select" on public.appointments;
create policy "appointments_staff_select"
  on public.appointments for select to authenticated
  using (public.is_active_staff());

drop policy if exists "appointments_staff_insert" on public.appointments;
create policy "appointments_staff_insert"
  on public.appointments for insert to authenticated
  with check (public.is_active_staff());

drop policy if exists "appointments_staff_update" on public.appointments;
create policy "appointments_staff_update"
  on public.appointments for update to authenticated
  using (public.is_active_staff()) with check (public.is_active_staff());

drop policy if exists "appointments_admin_delete" on public.appointments;
create policy "appointments_admin_delete"
  on public.appointments for delete to authenticated
  using (public.is_admin());

-- DAILY SCHEDULES
drop policy if exists "daily_schedules_staff_select" on public.daily_schedules;
create policy "daily_schedules_staff_select"
  on public.daily_schedules for select to authenticated
  using (public.is_active_staff());

drop policy if exists "daily_schedules_admin_or_physio_write" on public.daily_schedules;
create policy "daily_schedules_admin_or_physio_write"
  on public.daily_schedules for insert to authenticated
  with check (public.current_staff_role() in ('Administrator', 'Physiotherapist'));

drop policy if exists "daily_schedules_admin_or_physio_update" on public.daily_schedules;
create policy "daily_schedules_admin_or_physio_update"
  on public.daily_schedules for update to authenticated
  using (public.current_staff_role() in ('Administrator', 'Physiotherapist'))
  with check (public.current_staff_role() in ('Administrator', 'Physiotherapist'));

drop policy if exists "daily_schedules_admin_delete" on public.daily_schedules;
create policy "daily_schedules_admin_delete"
  on public.daily_schedules for delete to authenticated
  using (public.is_admin());

-- SALES
drop policy if exists "sales_staff_select" on public.sales;
create policy "sales_staff_select"
  on public.sales for select to authenticated
  using (public.is_active_staff());

drop policy if exists "sales_staff_insert" on public.sales;
create policy "sales_staff_insert"
  on public.sales for insert to authenticated
  with check (public.is_active_staff());

drop policy if exists "sales_admin_update" on public.sales;
create policy "sales_admin_update"
  on public.sales for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "sales_admin_delete" on public.sales;
create policy "sales_admin_delete"
  on public.sales for delete to authenticated
  using (public.is_admin());

-- PAYMENTS
drop policy if exists "payments_staff_select" on public.payments;
create policy "payments_staff_select"
  on public.payments for select to authenticated
  using (public.is_active_staff());

drop policy if exists "payments_staff_insert" on public.payments;
create policy "payments_staff_insert"
  on public.payments for insert to authenticated
  with check (public.is_active_staff());

drop policy if exists "payments_admin_update" on public.payments;
create policy "payments_admin_update"
  on public.payments for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "payments_admin_delete" on public.payments;
create policy "payments_admin_delete"
  on public.payments for delete to authenticated
  using (public.is_admin());

-- TREATMENT RECORDS
drop policy if exists "treatment_records_clinical_select" on public.treatment_records;
create policy "treatment_records_clinical_select"
  on public.treatment_records for select to authenticated
  using (public.current_staff_role() in ('Administrator', 'Physiotherapist'));

drop policy if exists "treatment_records_clinical_insert" on public.treatment_records;
create policy "treatment_records_clinical_insert"
  on public.treatment_records for insert to authenticated
  with check (public.current_staff_role() in ('Administrator', 'Physiotherapist'));

drop policy if exists "treatment_records_clinical_update" on public.treatment_records;
create policy "treatment_records_clinical_update"
  on public.treatment_records for update to authenticated
  using (public.current_staff_role() in ('Administrator', 'Physiotherapist'))
  with check (public.current_staff_role() in ('Administrator', 'Physiotherapist'));

drop policy if exists "treatment_records_admin_delete" on public.treatment_records;
create policy "treatment_records_admin_delete"
  on public.treatment_records for delete to authenticated
  using (public.is_admin());

-- MEDICAL HISTORY
drop policy if exists "medical_history_clinical_select" on public.medical_history;
create policy "medical_history_clinical_select"
  on public.medical_history for select to authenticated
  using (public.current_staff_role() in ('Administrator', 'Physiotherapist'));

drop policy if exists "medical_history_clinical_insert" on public.medical_history;
create policy "medical_history_clinical_insert"
  on public.medical_history for insert to authenticated
  with check (public.current_staff_role() in ('Administrator', 'Physiotherapist'));

drop policy if exists "medical_history_clinical_update" on public.medical_history;
create policy "medical_history_clinical_update"
  on public.medical_history for update to authenticated
  using (public.current_staff_role() in ('Administrator', 'Physiotherapist'))
  with check (public.current_staff_role() in ('Administrator', 'Physiotherapist'));

drop policy if exists "medical_history_admin_delete" on public.medical_history;
create policy "medical_history_admin_delete"
  on public.medical_history for delete to authenticated
  using (public.is_admin());

-- NOTIFICATIONS
drop policy if exists "notifications_staff_select" on public.notifications;
create policy "notifications_staff_select"
  on public.notifications for select to authenticated
  using (
    public.is_active_staff() and (
      recipient_uid = public.current_firebase_uid()
      or recipient_role = 'All'
      or recipient_role = public.current_staff_role()
      or public.is_admin()
    )
  );

drop policy if exists "notifications_admin_insert" on public.notifications;
create policy "notifications_admin_insert"
  on public.notifications for insert to authenticated
  with check (public.is_admin());

drop policy if exists "notifications_staff_mark_read" on public.notifications;
create policy "notifications_staff_mark_read"
  on public.notifications for update to authenticated
  using (
    public.is_active_staff() and (
      recipient_uid = public.current_firebase_uid()
      or recipient_role = 'All'
      or recipient_role = public.current_staff_role()
      or public.is_admin()
    )
  )
  with check (
    public.is_active_staff() and (
      recipient_uid = public.current_firebase_uid()
      or recipient_role = 'All'
      or recipient_role = public.current_staff_role()
      or public.is_admin()
    )
  );

drop policy if exists "notifications_admin_delete" on public.notifications;
create policy "notifications_admin_delete"
  on public.notifications for delete to authenticated
  using (public.is_admin());

-- CLINIC SETTINGS
drop policy if exists "clinic_settings_staff_select" on public.clinic_settings;
create policy "clinic_settings_staff_select"
  on public.clinic_settings for select to authenticated
  using (public.is_active_staff());

drop policy if exists "clinic_settings_admin_update" on public.clinic_settings;
create policy "clinic_settings_admin_update"
  on public.clinic_settings for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ============================================================================
-- 10. INITIAL SAFE SEED (Therapists & Clinic Settings Only)
-- ============================================================================
insert into public.therapists (name) values
  ('Dr. Amali Weerasinghe'),
  ('Dr. Kasun Rathnayake'),
  ('Dr. Sachini Bandara'),
  ('Dr. Nuwan Perera')
on conflict (name) do nothing;

insert into public.clinic_settings (id) values (1)
on conflict (id) do nothing;

commit;
