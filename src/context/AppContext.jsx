import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from './AuthContext';
import { generateId } from '../utils/format';

const AppContext = createContext(null);

// ── Row <-> UI shape helpers ──────────────────────────────────────────────
const emptyToNull = (value) => {
  if (value === undefined || value === null) return null;
  const trimmed = String(value).trim();
  return trimmed === '' ? null : trimmed;
};

const toClient = (row) => ({
  id: row.id,
  clientId: row.client_id,
  firstName: row.first_name ?? '',
  lastName: row.last_name ?? '',
  nic: row.nic ?? '',
  dob: row.dob ?? '',
  gender: row.gender ?? 'Male',
  phone: row.phone ?? '',
  email: row.email ?? '',
  address: row.address ?? '',
  district: row.district ?? 'Colombo',
  referredBy: row.referred_by ?? '',
  condition: row.condition ?? '',
  conditionHistory: row.condition_history ?? '',
  notes: row.notes ?? '',
  status: row.status ?? 'Active',
  createdAt: row.created_at ?? '',
});

const clientPayload = (data) => ({
  first_name: String(data.firstName ?? '').trim(),
  last_name: String(data.lastName ?? '').trim(),
  nic: emptyToNull(data.nic),
  dob: emptyToNull(data.dob),
  gender: data.gender || 'Male',
  phone: String(data.phone ?? '').trim(),
  email: emptyToNull(data.email),
  address: emptyToNull(data.address),
  district: data.district || 'Colombo',
  referred_by: emptyToNull(data.referredBy),
  condition: emptyToNull(data.condition),
  condition_history: emptyToNull(data.conditionHistory),
  notes: emptyToNull(data.notes),
  status: data.status || 'Active',
});

const toAppointment = (row) => ({
  id: row.id,
  appointmentId: row.appointment_id,
  clientId: row.client_id,
  clientName: row.client_name ?? '',
  therapist: row.therapist ?? '',
  date: row.date ?? '',
  time: row.time ?? '',
  duration: Number(row.duration) || 60,
  type: row.type ?? '',
  status: row.status ?? 'Confirmed',
  fee: Number(row.fee) || 0,
  paid: Boolean(row.paid),
  notes: row.notes ?? '',
});

const appointmentPayload = (data) => ({
  client_id: data.clientId,
  client_name: String(data.clientName ?? '').trim(),
  therapist: String(data.therapist ?? '').trim(),
  date: data.date,
  time: data.time || '09:00',
  duration: Number(data.duration) || 60,
  type: data.type,
  status: data.status || 'Confirmed',
  fee: Number(data.fee) || 0,
  paid: Boolean(data.paid),
  notes: emptyToNull(data.notes),
});

const toSale = (row) => ({
  id: row.id,
  saleId: row.sale_id,
  clientId: row.client_id ?? '',
  clientName: row.client_name ?? '',
  amount: Number(row.amount) || 0,
  date: row.date ?? '',
  sessionType: row.session_type ?? '',
  notes: row.notes ?? '',
});

const salePayload = (data) => ({
  client_id: emptyToNull(data.clientId),
  client_name: String(data.clientName ?? '').trim(),
  amount: Number(data.amount) || 0,
  date: data.date,
  session_type: emptyToNull(data.sessionType),
  notes: emptyToNull(data.notes),
});

const describeError = (error) => {
  if (!error) return 'Unknown database error.';
  if (error.code === '42501') {
    return 'Permission denied. Your account may not have access to this action.';
  }
  if (error.code === '23505') {
    return 'A record with the same unique value already exists.';
  }
  return error.message || 'Unknown database error.';
};

export const AppProvider = ({ children }) => {
  const { user } = useAuth();

  const [clients, setClients] = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [sales, setSales] = useState([]);
  const [toasts, setToasts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [databaseError, setDatabaseError] = useState('');

  // ── Toast ─────────────────────────────────────────────────────────────
  const showToast = useCallback((msg, type = 'success') => {
    const id = generateId();
    setToasts(t => [...t, { id, msg, type }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 3500);
  }, []);

  const reportError = useCallback((context, error) => {
    const message = describeError(error);
    setDatabaseError(message);
    showToast(`${context}: ${message}`, 'error');
    return message;
  }, [showToast]);

  // ── Load data from Supabase when a user is signed in ──────────────────
  useEffect(() => {
    let active = true;

    const load = async () => {
      if (!user) {
        setClients([]);
        setAppointments([]);
        setSales([]);
        setDatabaseError('');
        setLoading(false);
        return;
      }

      setLoading(true);
      setDatabaseError('');

      try {
        const [clientsRes, appointmentsRes, salesRes] = await Promise.all([
          supabase.from('clients').select('*').order('created_at', { ascending: false }),
          supabase.from('appointments').select('*').order('date', { ascending: false }).order('time', { ascending: false }),
          supabase.from('sales').select('*').order('date', { ascending: false }),
        ]);

        const firstError = clientsRes.error || appointmentsRes.error || salesRes.error;
        if (firstError) throw firstError;
        if (!active) return;

        setClients((clientsRes.data || []).map(toClient));
        setAppointments((appointmentsRes.data || []).map(toAppointment));
        setSales((salesRes.data || []).map(toSale));
      } catch (error) {
        if (!active) return;
        setDatabaseError(describeError(error));
        showToast(`Could not load data: ${describeError(error)}`, 'error');
      } finally {
        if (active) setLoading(false);
      }
    };

    load();

    return () => {
      active = false;
    };
  }, [user, showToast]);

  // ── CLIENTS ───────────────────────────────────────────────────────────
  const addClient = async (data) => {
    const { data: row, error } = await supabase
      .from('clients')
      .insert(clientPayload(data))
      .select()
      .single();

    if (error) {
      reportError('Could not save client', error);
      throw error;
    }

    const mapped = toClient(row);
    setClients(prev => [mapped, ...prev]);
    setDatabaseError('');
    showToast('Client registered successfully!');
    return mapped;
  };

  const updateClient = async (id, data) => {
    const { data: row, error } = await supabase
      .from('clients')
      .update(clientPayload(data))
      .eq('id', id)
      .select()
      .single();

    if (error) {
      reportError('Could not update client', error);
      throw error;
    }

    const mapped = toClient(row);
    setClients(prev => prev.map(c => (c.id === id ? mapped : c)));
    setDatabaseError('');
    showToast('Client updated!');
    return mapped;
  };

  const deleteClient = async (id) => {
    const target = clients.find(c => c.id === id);

    const { error } = await supabase.from('clients').delete().eq('id', id);

    if (error) {
      reportError('Could not delete client', error);
      throw error;
    }

    setClients(prev => prev.filter(c => c.id !== id));
    if (target?.clientId) {
      // Appointments cascade in the database; sales keep their history.
      setAppointments(prev => prev.filter(a => a.clientId !== target.clientId));
      setSales(prev => prev.map(s => (s.clientId === target.clientId ? { ...s, clientId: '' } : s)));
    }
    setDatabaseError('');
    showToast('Client deleted.', 'error');
  };

  const getClient = (id) => clients.find(c => c.id === id);
  const getClientByClientId = (cid) => clients.find(c => c.clientId === cid);

  // ── APPOINTMENTS ──────────────────────────────────────────────────────
  const addAppointment = async (data) => {
    const { data: row, error } = await supabase
      .from('appointments')
      .insert(appointmentPayload(data))
      .select()
      .single();

    if (error) {
      reportError('Could not save appointment', error);
      throw error;
    }

    const mapped = toAppointment(row);
    setAppointments(prev => [mapped, ...prev]);
    setDatabaseError('');
    showToast('Appointment booked!');
    return mapped;
  };

  const updateAppointment = async (id, data) => {
    const { data: row, error } = await supabase
      .from('appointments')
      .update(appointmentPayload(data))
      .eq('id', id)
      .select()
      .single();

    if (error) {
      reportError('Could not update appointment', error);
      throw error;
    }

    const mapped = toAppointment(row);
    setAppointments(prev => prev.map(a => (a.id === id ? mapped : a)));
    setDatabaseError('');
    showToast('Appointment updated!');
    return mapped;
  };

  const deleteAppointment = async (id) => {
    const { error } = await supabase.from('appointments').delete().eq('id', id);

    if (error) {
      reportError('Could not delete appointment', error);
      throw error;
    }

    setAppointments(prev => prev.filter(a => a.id !== id));
    setDatabaseError('');
    showToast('Appointment removed.', 'error');
  };

  // ── SALES ─────────────────────────────────────────────────────────────
  const addSale = async (data) => {
    const { data: row, error } = await supabase
      .from('sales')
      .insert(salePayload(data))
      .select()
      .single();

    if (error) {
      reportError('Could not record payment', error);
      throw error;
    }

    const mapped = toSale(row);
    setSales(prev => [mapped, ...prev]);
    setDatabaseError('');
    showToast(`Payment of LKR ${mapped.amount.toLocaleString()} recorded!`);
    return mapped;
  };

  const updateSale = async (id, data) => {
    const { data: row, error } = await supabase
      .from('sales')
      .update(salePayload(data))
      .eq('id', id)
      .select()
      .single();

    if (error) {
      reportError('Could not update payment', error);
      throw error;
    }

    const mapped = toSale(row);
    setSales(prev => prev.map(s => (s.id === id ? mapped : s)));
    setDatabaseError('');
    showToast('Sale record updated!');
    return mapped;
  };

  const deleteSale = async (id) => {
    const { error } = await supabase.from('sales').delete().eq('id', id);

    if (error) {
      reportError('Could not delete payment', error);
      throw error;
    }

    setSales(prev => prev.filter(s => s.id !== id));
    setDatabaseError('');
    showToast('Sale record deleted.', 'error');
  };

  // ── Revenue helpers ───────────────────────────────────────────────────
  const getRevenue = (filter = 'all', customStart = '', customEnd = '') => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return sales.filter(s => {
      const d = new Date(s.date);
      d.setHours(0, 0, 0, 0);
      if (filter === 'today') return d.getTime() === today.getTime();
      if (filter === 'week') {
        const weekStart = new Date(today);
        weekStart.setDate(today.getDate() - today.getDay());
        return d >= weekStart && d <= today;
      }
      if (filter === 'month') {
        return d.getMonth() === today.getMonth() && d.getFullYear() === today.getFullYear();
      }
      if (filter === 'custom' && customStart && customEnd) {
        const s = new Date(customStart); s.setHours(0, 0, 0, 0);
        const e = new Date(customEnd); e.setHours(23, 59, 59, 999);
        return d >= s && d <= e;
      }
      return true; // 'all'
    }).reduce((sum, s) => sum + Number(s.amount), 0);
  };

  // ── Computed stats ────────────────────────────────────────────────────
  const todayStr = new Date().toISOString().split('T')[0];
  const stats = {
    totalClients: clients.length,
    activeClients: clients.filter(c => c.status === 'Active').length,
    totalAppointments: appointments.length,
    todayAppointments: appointments.filter(a => a.date === todayStr).length,
    confirmedAppointments: appointments.filter(a => a.status === 'Confirmed').length,
    completedSessions: appointments.filter(a => a.status === 'Completed').length,
    pendingAppointments: appointments.filter(a => a.status === 'Pending').length,
    cancelledAppointments: appointments.filter(a => a.status === 'Cancelled').length,
    totalRevenue: sales.reduce((s, x) => s + Number(x.amount), 0),
    pendingRevenue: appointments
      .filter(a => !a.paid && a.status !== 'Cancelled')
      .reduce((s, a) => s + (a.fee || 0), 0),
    totalSales: sales.length,
  };

  return (
    <AppContext.Provider value={{
      clients, appointments, sales, stats, toasts,
      addClient, updateClient, deleteClient, getClient, getClientByClientId,
      addAppointment, updateAppointment, deleteAppointment,
      addSale, updateSale, deleteSale, getRevenue,
      showToast, loading, databaseError,
    }}>
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => useContext(AppContext);
