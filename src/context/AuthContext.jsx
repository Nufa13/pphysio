import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabase';

const AuthContext = createContext(null);

const ALLOWED_ROLES = new Set(['Administrator', 'Physiotherapist', 'Receptionist']);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [passwordRecovery, setPasswordRecovery] = useState(false);
  const [error, setError] = useState('');

  const loadStaffProfile = useCallback(async (session) => {
    if (!session?.user) {
      setUser(null);
      return null;
    }

    const { data: profile, error: profileErr } = await supabase
      .from('staff_users')
      .select('id, auth_user_id, username, email, name, role, is_active')
      .eq('auth_user_id', session.user.id)
      .maybeSingle();

    if (profileErr || !profile || !profile.is_active || !ALLOWED_ROLES.has(profile.role)) {
      await supabase.auth.signOut();
      setUser(null);
      setError('Account is inactive or not authorized. Contact an Administrator.');
      return null;
    }

    const staffUser = {
      id: profile.id,
      authUserId: session.user.id,
      username: profile.username,
      email: profile.email,
      name: profile.name,
      role: profile.role,
      isActive: profile.is_active,
    };

    setUser(staffUser);
    setError('');
    return staffUser;
  }, []);

  useEffect(() => {
    let active = true;

    const initAuth = async () => {
      try {
        const { data: { session }, error: sessErr } = await supabase.auth.getSession();
        if (sessErr) {
          console.error('Session restore error:', sessErr);
        }
        if (active && session) {
          await loadStaffProfile(session);
        }
      } finally {
        if (active) setAuthLoading(false);
      }
    };

    initAuth();

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        if (!active) return;

        if (event === 'PASSWORD_RECOVERY') {
          setPasswordRecovery(true);
        }

        if (event === 'SIGNED_OUT' || !session) {
          setUser(null);
          setAuthLoading(false);
          return;
        }

        if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
          await loadStaffProfile(session);
          setAuthLoading(false);
        }
      }
    );

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [loadStaffProfile]);

  const normalizeEmail = (email) => {
    const clean = String(email ?? '').trim().toLowerCase();
    if (!clean) {
      throw new Error('Please enter your email address.');
    }
    return clean;
  };

  const login = async (email, password) => {
    setError('');
    try {
      const resolvedEmail = normalizeEmail(email);

      const { data, error: signInErr } = await supabase.auth.signInWithPassword({
        email: resolvedEmail,
        password,
      });

      if (signInErr) {
        setError('Invalid email or password.');
        return false;
      }

      const profile = await loadStaffProfile(data.session);
      return Boolean(profile);
    } catch (err) {
      setError(err.message || 'Invalid email or password.');
      return false;
    }
  };

  const logout = async () => {
    setPasswordRecovery(false);
    await supabase.auth.signOut();
    setUser(null);
    setError('');
  };

  const requestPasswordReset = async (email) => {
    setError('');
    try {
      const resolvedEmail = normalizeEmail(email);
      const redirectTo = `${window.location.origin}${import.meta.env.BASE_URL}`;
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(
        resolvedEmail,
        { redirectTo }
      );
      if (resetErr) {
        setError(resetErr.message || 'Unable to send reset email.');
        return false;
      }
      return true;
    } catch (err) {
      setError(err.message || 'Unable to send reset email.');
      return false;
    }
  };

  const updatePassword = async (newPassword) => {
    setError('');
    const { error: updateErr } = await supabase.auth.updateUser({
      password: newPassword,
    });
    if (updateErr) {
      setError(updateErr.message || 'Unable to update password.');
      return false;
    }
    setPasswordRecovery(false);
    return true;
  };

  const isAdmin = user?.role === 'Administrator';

  return (
    <AuthContext.Provider
      value={{
        user,
        authLoading,
        isAdmin,
        passwordRecovery,
        setPasswordRecovery,
        login,
        logout,
        requestPasswordReset,
        updatePassword,
        error,
        setError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
