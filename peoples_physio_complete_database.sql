-- ============================================================================
-- PEOPLE'S PHYSIO — COMPLETE SUPABASE POSTGRESQL SCHEMA & SECURITY SCRIPT
-- ============================================================================
-- Target Platform : Supabase PostgreSQL (Third-Party Auth: Firebase JWT)
-- Frontend        : React + Vite (Nufa13/pphysio)
-- Auth Provider   : Firebase Authentication (NO passwords stored in PostgreSQL)
--
-- IMPORTANT SETUP NOTES:
-- 1. In Supabase Dashboard -> Authentication -> Third-Party Auth, add Firebase
--    and enter your Firebase Project ID.
-- 2. In your React app, pass the Firebase ID token to Supabase via:
--    createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
--      accessToken: async () => firebaseAuth.currentUser?.getIdToken() ?? null
--    })
-- 3. Firebase UIDs are strings (not UUIDs), so this script uses
--    (auth.jwt() ->> 'sub') instead of auth.uid().
-- 4. After running this script, insert your first Administrator's Firebase UID
--    into public.staff_users from the Supabase SQL Editor (see bottom of file).
-- ============================================================================

begin;

-- ============================================================================
-- 1. EXTENSIONS
-- ============================================================================
create extension if not exists "pgcrypto";

-- ============================================================================
-- 2. SEQUENCES FOR HUMAN-READABLE IDs (PP-001, APT-001, SAL-001)
-- ============================================================================
create sequence if not exists public.client_code_seq start with 1 increment by 1;
create sequence if not exists public.appointment_code_seq start with 1 increment by 1;
create sequence if not exists public.sale_code_seq start with 1 increment by 1;

-- ============================================================================
-- 3. TABLES (Matched 1:1 with React App Models & Forms)
-- ============================================================================

-- 3A. STAFF USERS (Maps Firebase UID -> Application Role; NO password column)
create table if not exists public.staff_users (
  id uuid primary key default gen_random_uuid(),
  firebase_uid text unique not null,
  email text unique not null,
  name text not null,
  role text not null check (role in ('Administrator', 'Physiotherapist', 'Receptionist')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3B. THERAPISTS (Used in Appointments, Schedule, Settings)
create table if not exists public.therapists (
  id uuid primary key default gen_random_uuid(),
  staff_user_id uuid references public.staff_users(id) on delete set null,
  name text unique not null,
  specialization text not null default 'Physiotherapy',
  phone text,
  email text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3C. CLIENTS (Matched to Clients.jsx form including condition_history)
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

-- 3D. APPOINTMENTS (Matched to Appointments.jsx, Schedule.jsx, Billing.jsx)
create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  appointment_id text unique not null check (appointment_id ~ '^APT-[0-9]{3,}$'),
  client_id text not null references public.clients(client_id) on update cascade on delete cascade,
  client_name text not null,
  therapist_id uuid references public.therapists(id) on update cascade on delete set null,
  therapist text not null,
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

-- 3E. SALES (Matched to Sales.jsx & AppContext.jsx)
create table if not exists public.sales (
  id uuid primary key default gen_random_uuid(),
  sale_id text unique not null check (sale_id ~ '^SAL-[0-9]{3,}$'),
  client_id text references public.clients(client_id) on update cascade on delete set null,
  client_name text not null check (char_length(trim(client_name)) > 0),
  amount numeric(10, 2) not null check (amount >= 0),
  date date not null default current_date,
  session_type text,
  notes text,
  appointment_id text references public.appointments(appointment_id) on update cascade on delete set null,
  created_by_uid text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3F. CLINIC SETTINGS (Single-row configuration matching Settings.jsx)
create table if not exists public.clinic_settings (
  id integer primary key default 1 check (id = 1),
  name text not null default 'People''s Physio',
  tagline text default 'Your Health, Our Priority',
  phone text default '+94 77 123 4567',
  email text default 'info@peoplesphysio.lk',
  address text default 'No. 25, Galle Road, Colombo 06, Sri Lanka',
  reg_no text default 'PHY/SL/2020/001',
  open_time text not null default '08:00' check (open_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  close_time text not null default '18:00' check (close_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  currency text not null default 'LKR',
  date_format text not null default 'DD/MM/YYYY',
  updated_at timestamptz not null default now()
);

-- ============================================================================
-- 4. INDEXES (Search, Filtering, Schedule & Reporting Performance)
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

create index if not exists idx_sales_date on public.sales(date);
create index if not exists idx_sales_client_id on public.sales(client_id);
create index if not exists idx_sales_appointment_id on public.sales(appointment_id);
create index if not exists idx_sales_session_type on public.sales(session_type);

-- ============================================================================
-- 5. TRIGGERS (Auto IDs, Timestamps & Creator Tracking)
-- ============================================================================
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.assign_client_code()
returns trigger
language plpgsql
as $$
begin
  if new.client_id is null or trim(new.client_id) = '' then
    new.client_id := 'PP-' || lpad(nextval('public.client_code_seq')::text, 3, '0');
  end if;
  if new.created_by_uid is null then
    new.created_by_uid := nullif(auth.jwt() ->> 'sub', '');
  end if;
  return new;
end;
$$;

create or replace function public.assign_appointment_code()
returns trigger
language plpgsql
as $$
begin
  if new.appointment_id is null or trim(new.appointment_id) = '' then
    new.appointment_id := 'APT-' || lpad(nextval('public.appointment_code_seq')::text, 3, '0');
  end if;
  if new.created_by_uid is null then
    new.created_by_uid := nullif(auth.jwt() ->> 'sub', '');
  end if;
  return new;
end;
$$;

create or replace function public.assign_sale_code()
returns trigger
language plpgsql
as $$
begin
  if new.sale_id is null or trim(new.sale_id) = '' then
    new.sale_id := 'SAL-' || lpad(nextval('public.sale_code_seq')::text, 3, '0');
  end if;
  if new.created_by_uid is null then
    new.created_by_uid := nullif(auth.jwt() ->> 'sub', '');
  end if;
  return new;
end;
$$;

drop trigger if exists trg_staff_users_updated_at on public.staff_users;
create trigger trg_staff_users_updated_at
  before update on public.staff_users
  for each row execute function public.set_updated_at();

drop trigger if exists trg_therapists_updated_at on public.therapists;
create trigger trg_therapists_updated_at
  before update on public.therapists
  for each row execute function public.set_updated_at();

drop trigger if exists trg_clients_before_insert on public.clients;
create trigger trg_clients_before_insert
  before insert on public.clients
  for each row execute function public.assign_client_code();

drop trigger if exists trg_clients_updated_at on public.clients;
create trigger trg_clients_updated_at
  before update on public.clients
  for each row execute function public.set_updated_at();

drop trigger if exists trg_appointments_before_insert on public.appointments;
create trigger trg_appointments_before_insert
  before insert on public.appointments
  for each row execute function public.assign_appointment_code();

drop trigger if exists trg_appointments_updated_at on public.appointments;
create trigger trg_appointments_updated_at
  before update on public.appointments
  for each row execute function public.set_updated_at();

drop trigger if exists trg_sales_before_insert on public.sales;
create trigger trg_sales_before_insert
  before insert on public.sales
  for each row execute function public.assign_sale_code();

drop trigger if exists trg_sales_updated_at on public.sales;
create trigger trg_sales_updated_at
  before update on public.sales
  for each row execute function public.set_updated_at();

drop trigger if exists trg_clinic_settings_updated_at on public.clinic_settings;
create trigger trg_clinic_settings_updated_at
  before update on public.clinic_settings
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 6. VIEWS (Dashboard, Schedule, Billing & Reports — Zero Table Duplication)
-- ============================================================================
create or replace view public.v_daily_schedule
with (security_invoker = true) as
select
  id,
  appointment_id,
  client_id,
  client_name,
  therapist,
  date,
  time,
  duration,
  type,
  status,
  fee,
  paid,
  notes
from public.appointments
where status <> 'Cancelled'
order by date asc, time asc;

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
-- 7. FIREBASE JWT HELPER FUNCTIONS FOR RBAC & RLS
-- ============================================================================
create or replace function public.current_firebase_uid()
returns text
language sql
stable
as $$
  select nullif(auth.jwt() ->> 'sub', '');
$$;

create or replace function public.current_staff_role()
returns text
language sql
stable
security definer
set search_path = public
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
set search_path = public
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
set search_path = public
as $$
  select public.current_staff_role() = 'Administrator';
$$;

-- ============================================================================
-- 8. LEAST-PRIVILEGE GRANTS & ROW LEVEL SECURITY (RLS)
-- ============================================================================
revoke all on schema public from anon;
grant usage on schema public to authenticated;

revoke all on all tables in schema public from anon, public;
revoke all on all sequences in schema public from anon, public;

grant select, insert, update, delete on public.staff_users to authenticated;
grant select, insert, update, delete on public.therapists to authenticated;
grant select, insert, update, delete on public.clients to authenticated;
grant select, insert, update, delete on public.appointments to authenticated;
grant select, insert, update, delete on public.sales to authenticated;
grant select, update on public.clinic_settings to authenticated;

grant select on public.v_daily_schedule to authenticated;
grant select on public.v_billing_summary to authenticated;
grant select on public.v_dashboard_stats to authenticated;

grant usage, select on sequence public.client_code_seq to authenticated;
grant usage, select on sequence public.appointment_code_seq to authenticated;
grant usage, select on sequence public.sale_code_seq to authenticated;

-- Enable & force RLS on all tables
alter table public.staff_users enable row level security;
alter table public.staff_users force row level security;

alter table public.therapists enable row level security;
alter table public.therapists force row level security;

alter table public.clients enable row level security;
alter table public.clients force row level security;

alter table public.appointments enable row level security;
alter table public.appointments force row level security;

alter table public.sales enable row level security;
alter table public.sales force row level security;

alter table public.clinic_settings enable row level security;
alter table public.clinic_settings force row level security;

-- Drop any legacy/conflicting policies if re-running
drop policy if exists "Allow all on staff_users" on public.staff_users;
drop policy if exists "Allow all on therapists" on public.therapists;
drop policy if exists "Allow all on clients" on public.clients;
drop policy if exists "Allow all on appointments" on public.appointments;
drop policy if exists "Allow all on sales" on public.sales;
drop policy if exists "Allow all on clinic_settings" on public.clinic_settings;

-- STAFF_USERS policies
create policy "staff_users_select_self_or_admin"
  on public.staff_users for select
  to authenticated
  using (firebase_uid = public.current_firebase_uid() or public.is_admin());

create policy "staff_users_admin_insert"
  on public.staff_users for insert
  to authenticated
  with check (public.is_admin());

create policy "staff_users_admin_update"
  on public.staff_users for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "staff_users_admin_delete"
  on public.staff_users for delete
  to authenticated
  using (public.is_admin());

-- THERAPISTS policies
create policy "therapists_staff_select"
  on public.therapists for select
  to authenticated
  using (public.is_active_staff());

create policy "therapists_admin_insert"
  on public.therapists for insert
  to authenticated
  with check (public.is_admin());

create policy "therapists_admin_update"
  on public.therapists for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "therapists_admin_delete"
  on public.therapists for delete
  to authenticated
  using (public.is_admin());

-- CLIENTS policies (Sensitive medical/patient data: active staff only; delete = Admin only)
create policy "clients_staff_select"
  on public.clients for select
  to authenticated
  using (public.is_active_staff());

create policy "clients_staff_insert"
  on public.clients for insert
  to authenticated
  with check (public.is_active_staff());

create policy "clients_staff_update"
  on public.clients for update
  to authenticated
  using (public.is_active_staff())
  with check (public.is_active_staff());

create policy "clients_admin_delete"
  on public.clients for delete
  to authenticated
  using (public.is_admin());

-- APPOINTMENTS policies (Active staff read/book/update; delete = Admin only)
create policy "appointments_staff_select"
  on public.appointments for select
  to authenticated
  using (public.is_active_staff());

create policy "appointments_staff_insert"
  on public.appointments for insert
  to authenticated
  with check (public.is_active_staff());

create policy "appointments_staff_update"
  on public.appointments for update
  to authenticated
  using (public.is_active_staff())
  with check (public.is_active_staff());

create policy "appointments_admin_delete"
  on public.appointments for delete
  to authenticated
  using (public.is_admin());

-- SALES policies (Active staff can view/record; only Admin can edit/delete financial records)
create policy "sales_staff_select"
  on public.sales for select
  to authenticated
  using (public.is_active_staff());

create policy "sales_staff_insert"
  on public.sales for insert
  to authenticated
  with check (public.is_active_staff());

create policy "sales_admin_update"
  on public.sales for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "sales_admin_delete"
  on public.sales for delete
  to authenticated
  using (public.is_admin());

-- CLINIC_SETTINGS policies (Active staff read; Admin update only)
create policy "clinic_settings_staff_select"
  on public.clinic_settings for select
  to authenticated
  using (public.is_active_staff());

create policy "clinic_settings_admin_update"
  on public.clinic_settings for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ============================================================================
-- 9. INITIAL CONFIGURATION SEED (Therapists & Clinic Settings)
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

-- ============================================================================
-- POST-RUN STEP (RUN SEPARATELY WITH YOUR REAL FIREBASE ADMIN UID):
-- Find your Firebase User UID in Firebase Console -> Authentication -> Users,
-- then run this in Supabase SQL Editor to grant yourself Administrator access:
--
-- insert into public.staff_users (firebase_uid, email, name, role)
-- values ('YOUR_FIREBASE_UID_HERE', 'admin@peoplesphysio.lk', 'Admin', 'Administrator');
-- ============================================================================
