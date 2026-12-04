-- ============================================================================
-- PEOPLE'S PHYSIO — NON-DESTRUCTIVE MIGRATION TO SUPABASE AUTH (UUID)
-- ============================================================================
-- Migrates authentication & RLS from Firebase JWT (text UID) to native
-- Supabase Auth (auth.users UUID) without deleting any existing records.
-- Run inside Supabase Dashboard -> SQL Editor.
-- ============================================================================

begin;

-- 1. Link staff_users to auth.users(id) via UUID & ensure username column
alter table public.staff_users
  add column if not exists auth_user_id uuid unique references auth.users(id) on delete cascade;

alter table public.staff_users
  add column if not exists username text unique;

do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'staff_users'
      and column_name = 'firebase_uid'
  ) then
    alter table public.staff_users alter column firebase_uid drop not null;
  end if;
end $$;

create index if not exists idx_staff_users_auth_user_id on public.staff_users(auth_user_id);

-- 2. Add native UUID recipient column to notifications
alter table public.notifications
  add column if not exists recipient_auth_id uuid references auth.users(id) on delete cascade;

create index if not exists idx_notifications_recipient_auth_id
  on public.notifications(recipient_auth_id, is_read);

-- 3. Update helper functions to use Supabase Auth auth.uid()
create or replace function public.current_firebase_uid()
returns text
language sql
stable
set search_path = public, pg_temp
as $$
  select auth.uid()::text;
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
  where auth_user_id = auth.uid()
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
    where auth_user_id = auth.uid()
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

-- 4. Secure one-time First Administrator bootstrap using Supabase Auth UUID
create or replace function public.register_first_admin_supabase(
  p_auth_user_id uuid,
  p_email text,
  p_name text default 'Admin'
)
returns uuid
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_email text;
  v_name text;
  v_id uuid;
begin
  v_email := lower(trim(coalesce(p_email, '')));
  v_name := trim(coalesce(p_name, ''));

  if p_auth_user_id is null then
    raise exception 'p_auth_user_id must not be null.';
  end if;

  if not exists (select 1 from auth.users where id = p_auth_user_id) then
    raise exception 'Auth user % does not exist in auth.users.', p_auth_user_id;
  end if;

  if v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'p_email must be a valid email address.';
  end if;

  if char_length(v_name) = 0 then
    raise exception 'p_name must not be empty.';
  end if;

  lock table public.staff_users in exclusive mode;

  if exists (select 1 from public.staff_users where role = 'Administrator') then
    raise exception 'An Administrator is already registered.';
  end if;

  insert into public.staff_users (auth_user_id, email, name, role, is_active)
  values (p_auth_user_id, v_email, v_name, 'Administrator', true)
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.register_first_admin_supabase(uuid, text, text) from public, anon, authenticated;

-- 5. Update ownership triggers to derive from auth.uid()::text
create or replace function public.enforce_created_by_uid()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    new.created_by_uid := auth.uid()::text;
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
  new.created_by_uid := auth.uid()::text;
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
  new.created_by_uid := auth.uid()::text;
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
  new.created_by_uid := auth.uid()::text;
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
    new.received_by_uid := auth.uid()::text;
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
  new.created_by_uid := auth.uid()::text;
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
    new.recorded_by_uid := auth.uid()::text;
  elsif tg_op = 'UPDATE' then
    new.recorded_by_uid := old.recorded_by_uid;
  end if;
  return new;
end;
$$;

create or replace function public.guard_notification_update()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if not public.is_admin() then
    if new.id is distinct from old.id
      or new.recipient_uid is distinct from old.recipient_uid
      or new.recipient_auth_id is distinct from old.recipient_auth_id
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

-- 6. Update staff_users & notifications RLS policies for Supabase Auth UUID
drop policy if exists "staff_users_select_self_or_admin" on public.staff_users;
create policy "staff_users_select_self_or_admin"
  on public.staff_users for select to authenticated
  using (auth_user_id = auth.uid() or public.is_admin());

drop policy if exists "notifications_staff_select" on public.notifications;
create policy "notifications_staff_select"
  on public.notifications for select to authenticated
  using (
    public.is_active_staff() and (
      recipient_auth_id = auth.uid()
      or recipient_role = 'All'
      or recipient_role = public.current_staff_role()
      or public.is_admin()
    )
  );

drop policy if exists "notifications_staff_mark_read" on public.notifications;
create policy "notifications_staff_mark_read"
  on public.notifications for update to authenticated
  using (
    public.is_active_staff() and (
      recipient_auth_id = auth.uid()
      or recipient_role = 'All'
      or recipient_role = public.current_staff_role()
      or public.is_admin()
    )
  )
  with check (
    public.is_active_staff() and (
      recipient_auth_id = auth.uid()
      or recipient_role = 'All'
      or recipient_role = public.current_staff_role()
      or public.is_admin()
    )
  );

commit;

-- ============================================================================
-- POST-MIGRATION: REGISTER YOUR FIRST ADMINISTRATOR
-- ============================================================================
-- 1. Create your Admin user in Supabase Dashboard -> Authentication -> Users
--    (Add user -> Create new user with email & password, or Invite user).
-- 2. Copy the user's UUID from Authentication -> Users, then run:
--
-- select public.register_first_admin_supabase(
--   'REPLACE_WITH_AUTH_USER_UUID'::uuid,
--   'admin@peoplesphysio.lk',
--   'Admin'
-- );
-- ============================================================================
