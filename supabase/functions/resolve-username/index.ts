import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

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
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ error: 'Server configuration error.' }, 500);
    }

    const payload = await req.json();
    const username = String(payload?.username ?? '').trim().toLowerCase();

    if (!username || !/^[a-z0-9._-]{2,50}$/.test(username)) {
      return jsonResponse({ error: 'Invalid username or password.' }, 400);
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: staff, error } = await adminClient
      .from('staff_users')
      .select('email, is_active')
      .ilike('username', username)
      .maybeSingle();

    if (error || !staff?.email) {
      return jsonResponse({ error: 'Invalid username or password.' }, 404);
    }

    if (!staff.is_active) {
      return jsonResponse(
        { error: 'Account is inactive. Contact an Administrator.' },
        403
      );
    }

    return jsonResponse({ email: staff.email }, 200);
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Unexpected server error.' },
      500
    );
  }
});
