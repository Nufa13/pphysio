import React, { useState, useEffect, useCallback } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { useApp } from '../../context/AppContext';
import { UserPlus, Shield, RefreshCw } from 'lucide-react';

const ROLES = ['Administrator', 'Physiotherapist', 'Receptionist'];

const StaffManagement = () => {
  const { user, isAdmin } = useAuth();
  const { showToast } = useApp();

  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', role: 'Physiotherapist' });

  const fetchStaff = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('staff_users')
        .select('id, auth_user_id, email, name, role, is_active, created_at')
        .order('created_at', { ascending: true });

      if (error) throw error;
      setStaff(data || []);
    } catch (err) {
      showToast(err.message || 'Failed to load staff users.', 'error');
    } finally {
      setLoading(false);
    }
  }, [isAdmin, showToast]);

  useEffect(() => {
    fetchStaff();
  }, [fetchStaff]);

  if (!isAdmin) return null;

  const handleInviteStaff = async (e) => {
    e.preventDefault();
    if (!form.name.trim() || !form.email.trim()) {
      showToast('Please enter both name and email.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const redirectTo = `${window.location.origin}${import.meta.env.BASE_URL}`;
      const { data, error } = await supabase.functions.invoke('create-staff', {
        body: {
          name: form.name.trim(),
          email: form.email.trim(),
          role: form.role,
          redirectTo,
        },
      });

      if (error) {
        throw new Error(error.message || 'Edge Function error.');
      }
      if (data?.error) {
        throw new Error(data.error);
      }

      showToast(data?.message || 'Staff invitation sent!');
      setForm({ name: '', email: '', role: 'Physiotherapist' });
      await fetchStaff();
    } catch (err) {
      showToast(err.message || 'Failed to add staff member.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const toggleActive = async (member) => {
    if (member.auth_user_id === user?.authUserId) {
      showToast('You cannot deactivate your own account.', 'error');
      return;
    }
    const { error } = await supabase
      .from('staff_users')
      .update({ is_active: !member.is_active })
      .eq('id', member.id);

    if (error) {
      showToast(error.message || 'Failed to update status.', 'error');
      return;
    }
    showToast(`${member.name} ${member.is_active ? 'deactivated' : 'activated'}.`);
    fetchStaff();
  };

  const updateRole = async (member, newRole) => {
    if (member.auth_user_id === user?.authUserId) {
      showToast('You cannot change your own role.', 'error');
      return;
    }
    const { error } = await supabase
      .from('staff_users')
      .update({ role: newRole })
      .eq('id', member.id);

    if (error) {
      showToast(error.message || 'Failed to update role.', 'error');
      return;
    }
    showToast(`Updated ${member.name}'s role to ${newRole}.`);
    fetchStaff();
  };

  return (
    <div className="card" style={{ marginTop: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <h3 style={{ color: 'var(--teal)', display: 'flex', alignItems: 'center', gap: 6, margin: 0 }}>
          <Shield size={16} /> Staff Management (Administrators Only)
        </h3>
        <button type="button" className="btn btn-outline btn-sm" onClick={fetchStaff} disabled={loading}>
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      <form onSubmit={handleInviteStaff} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 180px auto', gap: 10, alignItems: 'end', marginBottom: 18 }}>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label>Staff Name *</label>
          <input
            className="form-control"
            placeholder="e.g. Dr. Amali W."
            value={form.name}
            onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
            required
          />
        </div>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label>Email *</label>
          <input
            className="form-control"
            type="email"
            placeholder="staff@peoplesphysio.lk"
            value={form.email}
            onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
            required
          />
        </div>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label>Role</label>
          <select
            className="form-control"
            value={form.role}
            onChange={e => setForm(f => ({ ...f, role: e.target.value }))}
          >
            {ROLES.map(r => <option key={r} value={r}>{r}</option>)}
          </select>
        </div>
        <button type="submit" className="btn btn-primary" disabled={submitting}>
          <UserPlus size={15} /> {submitting ? 'Inviting...' : 'Invite Staff'}
        </button>
      </form>

      <div className="table-container">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>Role</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {staff.map(m => {
              const isSelf = m.auth_user_id === user?.authUserId;
              return (
                <tr key={m.id}>
                  <td>{m.name} {isSelf && <span style={{ fontSize: 11, color: 'var(--teal)' }}>(You)</span>}</td>
                  <td>{m.email}</td>
                  <td>
                    <select
                      className="form-control"
                      value={m.role}
                      disabled={isSelf}
                      onChange={e => updateRole(m, e.target.value)}
                      style={{ padding: '4px 8px', fontSize: 13 }}
                    >
                      {ROLES.map(r => <option key={r} value={r}>{r}</option>)}
                    </select>
                  </td>
                  <td>
                    <span className={`badge ${m.is_active ? 'badge-green' : 'badge-red'}`}>
                      {m.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      disabled={isSelf}
                      onClick={() => toggleActive(m)}
                    >
                      {m.is_active ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              );
            })}
            {!loading && staff.length === 0 && (
              <tr>
                <td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                  No staff records found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default StaffManagement;
