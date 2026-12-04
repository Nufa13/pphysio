-- ============================================================================
-- PEOPLE'S PHYSIO — DATABASE & RLS VERIFICATION SCRIPT
-- ============================================================================
-- Run this AFTER running peoples_physio_final_database.sql and registering
-- your first Administrator via register_first_admin(...).
-- ============================================================================

-- 1. Verify all 11 tables exist with RLS enabled & forced
select
  c.relname as table_name,
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as rls_forced
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relkind = 'r'
order by c.relname;

-- 2. Verify all views exist with security_invoker = true
select
  table_name as view_name
from information_schema.views
where table_schema = 'public'
order by table_name;

-- 3. Verify all triggers exist
select
  event_object_table as table_name,
  trigger_name,
  action_timing,
  event_manipulation
from information_schema.triggers
where trigger_schema = 'public'
order by event_object_table, trigger_name;

-- 4. Verify all RLS policies (ensure zero public/anon policies exist)
select
  tablename,
  policyname,
  roles,
  cmd
from pg_policies
where schemaname = 'public'
order by tablename, policyname;

-- 5. Verify SECURITY DEFINER functions & search_path
select
  p.proname as function_name,
  p.prosecdef as is_security_definer,
  p.proconfig as config_settings
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'current_firebase_uid',
    'current_staff_role',
    'is_active_staff',
    'is_admin',
    'register_first_admin'
  )
order by p.proname;

-- 6. Verify anon has NO table privileges
select
  table_name,
  privilege_type
from information_schema.role_table_grants
where grantee in ('anon', 'PUBLIC')
  and table_schema = 'public';

-- 7. Verify initial seed & registered Administrator
select id, name, currency, date_format, open_time, close_time from public.clinic_settings;
select name, specialization, is_active from public.therapists order by name;
select id, firebase_uid, email, name, role, is_active from public.staff_users order by created_at;

-- ============================================================================
-- 8. SIMULATED JWT & RLS ACCESS TEST (NON-DESTRUCTIVE ROLLBACK)
-- ============================================================================
-- Replace 'REPLACE_WITH_ADMIN_FIREBASE_UID' with your real Admin Firebase UID
-- from public.staff_users before running this block.
/*
begin;
  -- A) Test unauthenticated (anon) cannot read clients
  set local role anon;
  -- Expect: permission denied for schema public / clients
  -- select count(*) from public.clients;

  reset role;

  -- B) Test authenticated unknown user (not in staff_users) sees 0 clients
  set local role authenticated;
  select set_config('request.jwt.claims', '{"sub":"unknown_firebase_uid_123"}', true);
  select count(*) as unknown_user_visible_clients from public.clients; -- Expect 0

  -- C) Test registered Admin UID can read clinic_settings and clients
  select set_config('request.jwt.claims', '{"sub":"REPLACE_WITH_ADMIN_FIREBASE_UID"}', true);
  select public.current_firebase_uid() as jwt_sub,
         public.current_staff_role() as resolved_role,
         public.is_admin() as is_admin_flag;
  select count(*) as admin_visible_settings from public.clinic_settings; -- Expect 1
rollback;
*/
