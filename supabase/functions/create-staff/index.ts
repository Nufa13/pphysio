import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const VALID_ROLES = new Set(['Administrator', 'Physiotherapist', 'Receptionist']);

const jsonResponse = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

    if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
      return jsonResponse({ error: 'Server configuration error.' }, 500);
    }

    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return jsonResponse({ error: 'Missing Authorization header.' }, 401);
    }

    // 1. Verify caller identity using their JWT
    const callerClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: userData, error: userErr } = await callerClient.auth.getUser();
    if (userErr || !userData?.user) {
      return jsonResponse({ error: 'Unauthorized: invalid session.' }, 401);
    }

    // 2. Verify caller is an active Administrator in public.staff_users
    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: callerProfile, error: profileErr } = await adminClient
      .from('staff_users')
      .select('role, is_active')
      .eq('auth_user_id', userData.user.id)
      .maybeSingle();

    if (profileErr || !callerProfile || !callerProfile.is_active || callerProfile.role !== 'Administrator') {
      return jsonResponse({ error: 'Forbidden: only active Administrators can add staff.' }, 403);
    }

    // 3. Validate request body
    const payload = await req.json();
    const email = String(payload?.email ?? '').trim().toLowerCase();
    const name = String(payload?.name ?? '').trim();
    const role = String(payload?.role ?? '').trim();
    const redirectTo = payload?.redirectTo ? String(payload.redirectTo).trim() : undefined;

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return jsonResponse({ error: 'Valid email address is required.' }, 400);
    }
    if (!name) {
      return jsonResponse({ error: 'Staff name is required.' }, 400);
    }
    if (!VALID_ROLES.has(role)) {
      return jsonResponse({ error: 'Role must be Administrator, Physiotherapist, or Receptionist.' }, 400);
    }

    // 4. Invite user via Supabase Auth (sends password setup invitation email)
    const { data: inviteData, error: inviteErr } = await adminClient.auth.admin.inviteUserByEmail(
      email,
      {
        data: { name, role },
        ...(redirectTo ? { redirectTo } : {}),
      }
    );

    if (inviteErr || !inviteData?.user) {
      return jsonResponse(
        { error: inviteErr?.message || 'Failed to invite staff user.' },
        400
      );
    }

    // 5. Create linked staff_users profile
    const { data: staffRow, error: insertErr } = await adminClient
      .from('staff_users')
      .insert({
        auth_user_id: inviteData.user.id,
        email,
        name,
        role,
        is_active: true,
      })
      .select('id, auth_user_id, email, name, role, is_active, created_at')
      .single();

    if (insertErr) {
      // Roll back auth user to avoid orphaned accounts
      await adminClient.auth.admin.deleteUser(inviteData.user.id);
      return jsonResponse({ error: insertErr.message }, 400);
    }

    // 6. If Physiotherapist, ensure therapist entry exists
    if (role === 'Physiotherapist') {
      await adminClient
        .from('therapists')
        .upsert(
          { name, email, staff_user_id: staffRow.id, is_active: true },
          { onConflict: 'name' }
        );
    }

    return jsonResponse({
      message: `Invitation sent to ${email}. They can set their password using the email link.`,
      staff: staffRow,
    }, 201);
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Unexpected server error.' },
      500
    );
  }
});
