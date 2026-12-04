import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    'Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in environment variables.'
  );
}

if (supabaseAnonKey.startsWith('sb_secret_')) {
  throw new Error(
    'Refusing to initialize Supabase in browser with a secret key. Use the publishable/anon key.'
  );
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

export const checkSupabaseConnection = async () => {
  const { error } = await supabase.from('clinic_settings').select('id').limit(1);
  if (error) {
    return { ok: false, error: error.message, code: error.code };
  }
  return { ok: true, error: null, code: null };
};
