import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from './AuthContext';
import { generateId } from '../utils/format';

const AppContext = createContext(null);

const DEFAULT_HOSPITAL_PCT = 30;
const DEFAULT_PERSONAL_PCT = 70;

const round2 = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const todayISO = () => new Date().toISOString().split('T')[0];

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
  registrationHospitalId: row.registration_hospital_id ?? '',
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
  registration_hospital_id: emptyToNull(data.registrationHospitalId),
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
  fee: Number(row.session_amount ?? row.fee) || 0,
  paid: Boolean(row.paid),
  notes: row.notes ?? '',
  hospitalId: row.hospital_id ?? '',
  sessionNumber: row.session_number ?? null,
  sessionAmount: Number(row.session_amount ?? row.fee) || 0,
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
  hospital_id: emptyToNull(data.hospitalId),
  session_amount: Number(data.fee) || 0,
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

const toHospital = (row) => ({
  id: row.id,
  name: row.name,
  isActive: row.is_active !== false,
});

const toPaymentSettings = (row) => ({
  hospitalId: row.hospital_id,
  hospitalPercentage: Number(row.hospital_percentage) || 0,
  personalPercentage: Number(row.personal_percentage) || 0,
  updatedAt: row.updated_at ?? '',
});

const toSessionPayment = (row) => ({
  id: row.id,
  appointmentId: row.appointment_id,
  clientId: row.client_id,
  hospitalId: row.hospital_id ?? '',
  kind: row.payment_kind,
  amount: Number(row.amount) || 0,
  percentage: row.percentage === null || row.percentage === undefined ? null : Number(row.percentage),
  status: row.status ?? 'Pending',
  paymentDate: row.payment_date ?? '',
  paymentMethod: row.payment_method ?? '',
  notes: row.notes ?? '',
  isManual: Boolean(row.is_manual),
});

const toTreatmentRecord = (row) => ({
  id: row.id,
  recordCode: row.record_code,
  clientId: row.client_id,
  appointmentId: row.appointment_id ?? '',
  therapistName: row.therapist_name ?? '',
  sessionDate: row.session_date ?? '',
  sessionType: row.session_type ?? '',
  chiefComplaint: row.chief_complaint ?? '',
  treatmentGiven: row.treatment_given ?? '',
  exercisesPrescribed: row.exercises_prescribed ?? '',
  painLevelBefore: row.pain_level_before,
  painLevelAfter: row.pain_level_after,
  progressNotes: row.progress_notes ?? '',
  nextSessionPlan: row.next_session_plan ?? '',
  prescription: row.prescription ?? '',
});

const describeError = (error) => {
  if (!error) return 'Unknown database error.';
  if (error.code === '42501') {
    return 'Permission denied. Your account may not have access to this action.';
  }
  if (error.code === '23505') {
    return 'A record with the same unique value already exists.';
  }
  if (error.code === 'PGRST205' || error.code === '42P01') {
    return 'Database tables for hospitals/payments are missing. Run the migration SQL.';
  }
  return error.message || 'Unknown database error.';
};

export const AppProvider = ({ children }) => {
  const { user } = useAuth();

  const [clients, setClients] = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [sales, setSales] = useState([]);
  const [hospitals, setHospitals] = useState([]);
  const [paymentSettings, setPaymentSettings] = useState([]);
  const [sessionPayments, setSessionPayments] = useState([]);
  const [treatmentRecords, setTreatmentRecords] = useState([]);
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

  // ── Lookups ───────────────────────────────────────────────────────────
  const getHospital = useCallback(
    (id) => hospitals.find(h => h.id === id) || null,
    [hospitals]
  );

  const getHospitalName = useCallback(
    (id) => hospitals.find(h => h.id === id)?.name || '—',
    [hospitals]
  );

  const getSettingsForHospital = useCallback((hospitalId) => {
    const found = paymentSettings.find(s => s.hospitalId === hospitalId);
    if (found) return found;
    return {
      hospitalId,
      hospitalPercentage: DEFAULT_HOSPITAL_PCT,
      personalPercentage: DEFAULT_PERSONAL_PCT,
    };
  }, [paymentSettings]);

  const getPaymentsForAppointment = useCallback((appointmentId) => {
    const rows = sessionPayments.filter(p => p.appointmentId === appointmentId);
    const hospital = rows.find(p => p.kind === 'hospital') || null;
    const personal = rows.find(p => p.kind === 'personal') || null;
    return {
      hospital,
      personal,
      isManual: Boolean(hospital?.isManual || personal?.isManual),
    };
  }, [sessionPayments]);

  // ── Load data from Supabase when a user is signed in ──────────────────
  useEffect(() => {
    let active = true;

    const load = async () => {
      if (!user) {
        setClients([]);
        setAppointments([]);
        setSales([]);
        setHospitals([]);
        setPaymentSettings([]);
        setSessionPayments([]);
        setTreatmentRecords([]);
        setDatabaseError('');
        setLoading(false);
        return;
      }

      setLoading(true);
      setDatabaseError('');

      try {
        const [clientsRes, appointmentsRes, salesRes, hospitalsRes, settingsRes, paymentsRes, treatmentsRes] =
          await Promise.all([
            supabase.from('clients').select('*').order('created_at', { ascending: false }),
            supabase.from('appointments').select('*').order('date', { ascending: false }).order('time', { ascending: false }),
            supabase.from('sales').select('*').order('date', { ascending: false }),
            supabase.from('hospitals').select('*').order('name', { ascending: true }),
            supabase.from('hospital_payment_settings').select('*'),
            supabase.from('session_payments').select('*'),
            supabase.from('treatment_records').select('*'),
          ]);

        const coreError = clientsRes.error || appointmentsRes.error || salesRes.error;
        if (coreError) throw coreError;
        if (!active) return;

        setClients((clientsRes.data || []).map(toClient));
        setAppointments((appointmentsRes.data || []).map(toAppointment));
        setSales((salesRes.data || []).map(toSale));

        // Optional tables: tolerate missing migration / restricted roles.
        setHospitals(hospitalsRes.error ? [] : (hospitalsRes.data || []).map(toHospital));
        setPaymentSettings(settingsRes.error ? [] : (settingsRes.data || []).map(toPaymentSettings));
        setSessionPayments(paymentsRes.error ? [] : (paymentsRes.data || []).map(toSessionPayment));
        setTreatmentRecords(treatmentsRes.error ? [] : (treatmentsRes.data || []).map(toTreatmentRecord));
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
      setAppointments(prev => prev.filter(a => a.clientId !== target.clientId));
      setSales(prev => prev.map(s => (s.clientId === target.clientId ? { ...s, clientId: '' } : s)));
      setSessionPayments(prev => prev.filter(p => p.clientId !== target.clientId));
      setTreatmentRecords(prev => prev.filter(t => t.clientId !== target.clientId));
    }
    setDatabaseError('');
    showToast('Client deleted.', 'error');
  };

  const getClient = (id) => clients.find(c => c.id === id);
  const getClientByClientId = (cid) => clients.find(c => c.clientId === cid);

  // ── SESSION PAYMENT HELPERS ───────────────────────────────────────────
  const splitAmount = (base, hospitalId) => {
    const settings = getSettingsForHospital(hospitalId);
    const hPct = Number(settings.hospitalPercentage) || 0;
    const pPct = Number(settings.personalPercentage) || 0;
    const hospitalAmount = round2((Number(base) || 0) * hPct / 100);
    const personalAmount = round2((Number(base) || 0) - hospitalAmount);
    return { hPct, pPct, hospitalAmount, personalAmount };
  };

  const createPaymentsForAppointment = async (apt, paid = false) => {
    const base = Number(apt.sessionAmount ?? apt.fee) || 0;
    if (base <= 0) return [];

    const { hPct, pPct, hospitalAmount, personalAmount } = splitAmount(base, apt.hospitalId);
    const date = paid ? todayISO() : null;

    const rows = [
      {
        appointment_id: apt.id,
        client_id: apt.clientId,
        hospital_id: emptyToNull(apt.hospitalId),
        payment_kind: 'hospital',
        amount: hospitalAmount,
        percentage: hPct,
        status: paid ? 'Paid' : 'Pending',
        payment_date: date,
        payment_method: paid ? 'Cash' : null,
        is_manual: false,
      },
      {
        appointment_id: apt.id,
        client_id: apt.clientId,
        hospital_id: emptyToNull(apt.hospitalId),
        payment_kind: 'personal',
        amount: personalAmount,
        percentage: pPct,
        status: paid ? 'Paid' : 'Pending',
        payment_date: date,
        payment_method: paid ? 'Cash' : null,
        is_manual: false,
      },
    ];

    const { data, error } = await supabase
      .from('session_payments')
      .upsert(rows, { onConflict: 'appointment_id,payment_kind' })
      .select();

    if (error) {
      reportError('Could not save session payments', error);
      return [];
    }

    const mapped = (data || []).map(toSessionPayment);
    setSessionPayments(prev => [
      ...prev.filter(p => p.appointmentId !== apt.id),
      ...mapped,
    ]);
    return mapped;
  };

  const recalcPaymentsForAppointment = async (apt) => {
    const existing = sessionPayments.filter(p => p.appointmentId === apt.id);

    if (existing.length === 0) {
      if (apt.status === 'Cancelled' || apt.status === 'No-Show') return [];
      return createPaymentsForAppointment(apt, apt.paid);
    }

    if (existing.some(p => p.isManual)) {
      // Respect manual amounts; only keep the hospital reference in sync.
      const { error } = await supabase
        .from('session_payments')
        .update({ hospital_id: emptyToNull(apt.hospitalId) })
        .eq('appointment_id', apt.id);
      if (!error) {
        setSessionPayments(prev => prev.map(p => (
          p.appointmentId === apt.id ? { ...p, hospitalId: apt.hospitalId || '' } : p
        )));
      }
      return existing;
    }

    const base = Number(apt.sessionAmount ?? apt.fee) || 0;
    if (base <= 0) return existing;

    const { hPct, pPct, hospitalAmount, personalAmount } = splitAmount(base, apt.hospitalId);

    await Promise.all(existing.map(p => supabase
      .from('session_payments')
      .update({
        hospital_id: emptyToNull(apt.hospitalId),
        amount: p.kind === 'hospital' ? hospitalAmount : personalAmount,
        percentage: p.kind === 'hospital' ? hPct : pPct,
      })
      .eq('id', p.id)));

    setSessionPayments(prev => prev.map(p => {
      if (p.appointmentId !== apt.id) return p;
      return {
        ...p,
        hospitalId: apt.hospitalId || '',
        amount: p.kind === 'hospital' ? hospitalAmount : personalAmount,
        percentage: p.kind === 'hospital' ? hPct : pPct,
      };
    }));

    return existing;
  };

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

    if (mapped.fee > 0 && mapped.status !== 'Cancelled' && mapped.status !== 'No-Show') {
      await createPaymentsForAppointment(mapped, Boolean(data.paid));
    }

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

    await recalcPaymentsForAppointment(mapped);

    return mapped;
  };

  const deleteAppointment = async (id) => {
    const { error } = await supabase.from('appointments').delete().eq('id', id);

    if (error) {
      reportError('Could not delete appointment', error);
      throw error;
    }

    setAppointments(prev => prev.filter(a => a.id !== id));
    setSessionPayments(prev => prev.filter(p => p.appointmentId !== id));
    setDatabaseError('');
    showToast('Appointment removed.', 'error');
  };

  // ── SESSION DETAILS (treatment + split payments) ──────────────────────
  const saveSessionDetails = async ({ appointment, treatment, payments }) => {
    const baseAmount = Number(payments.baseAmount) || 0;

    // 1. Treatment / progress record (never overwrites other sessions).
    // treatment_records.appointment_id stores the human APT-### code (text FK).
    const existingTreatment = treatmentRecords.find(t => t.appointmentId === appointment.appointmentId);
    const treatmentPayload = {
      client_id: appointment.clientId,
      appointment_id: appointment.appointmentId || null,
      therapist_name: appointment.therapist || 'Nihara',
      session_date: appointment.date,
      session_type: appointment.type || 'Physiotherapy Session',
      chief_complaint: emptyToNull(treatment.condition),
      treatment_given: String(treatment.treatmentGiven ?? '').trim() || 'Session notes',
      exercises_prescribed: emptyToNull(treatment.exercises),
      progress_notes: emptyToNull(treatment.progressNotes),
      next_session_plan: emptyToNull(treatment.followUp),
      prescription: emptyToNull(treatment.prescription),
    };

    let savedTreatment = null;

    const writeTreatment = async (payload) => {
      if (existingTreatment) {
        return supabase
          .from('treatment_records')
          .update(payload)
          .eq('id', existingTreatment.id)
          .select()
          .single();
      }
      return supabase
        .from('treatment_records')
        .insert(payload)
        .select()
        .single();
    };

    let result = await writeTreatment(treatmentPayload);

    // If the database migration has not added the new `prescription` column
    // yet, retry without it instead of losing the whole session note.
    if (
      result.error &&
      (result.error.code === '42703' ||
        String(result.error.message || '').toLowerCase().includes('prescription'))
    ) {
      const { prescription, ...fallback } = treatmentPayload;
      result = await writeTreatment(fallback);
    }

    if (result.error) {
      reportError('Could not save treatment notes', result.error);
      throw result.error;
    }

    savedTreatment = toTreatmentRecord(result.data);
    if (existingTreatment) {
      setTreatmentRecords(prev => prev.map(t => (t.id === savedTreatment.id ? savedTreatment : t)));
    } else {
      setTreatmentRecords(prev => [...prev, savedTreatment]);
    }

    // 2. Split payments: always two separate rows.
    const rows = [
      {
        appointment_id: appointment.id,
        client_id: appointment.clientId,
        hospital_id: emptyToNull(appointment.hospitalId),
        payment_kind: 'hospital',
        amount: Number(payments.hospital.amount) || 0,
        percentage: payments.hospital.percentage === '' ? null : Number(payments.hospital.percentage),
        status: payments.hospital.status || 'Pending',
        payment_date: emptyToNull(payments.hospital.date),
        payment_method: emptyToNull(payments.hospital.method),
        notes: emptyToNull(payments.hospital.notes),
        is_manual: Boolean(payments.isManual),
      },
      {
        appointment_id: appointment.id,
        client_id: appointment.clientId,
        hospital_id: emptyToNull(appointment.hospitalId),
        payment_kind: 'personal',
        amount: Number(payments.personal.amount) || 0,
        percentage: payments.personal.percentage === '' ? null : Number(payments.personal.percentage),
        status: payments.personal.status || 'Pending',
        payment_date: emptyToNull(payments.personal.date),
        payment_method: emptyToNull(payments.personal.method),
        notes: emptyToNull(payments.personal.notes),
        is_manual: Boolean(payments.isManual),
      },
    ];

    const { data: payRows, error: payErr } = await supabase
      .from('session_payments')
      .upsert(rows, { onConflict: 'appointment_id,payment_kind' })
      .select();

    if (payErr) {
      reportError('Could not save payments', payErr);
      throw payErr;
    }

    const mappedPayments = (payRows || []).map(toSessionPayment);
    setSessionPayments(prev => [
      ...prev.filter(p => p.appointmentId !== appointment.id),
      ...mappedPayments,
    ]);

    // 3. Keep the appointment base amount in sync.
    if (baseAmount !== appointment.sessionAmount) {
      const { data: aptRow, error: aptErr } = await supabase
        .from('appointments')
        .update({ session_amount: baseAmount, fee: baseAmount })
        .eq('id', appointment.id)
        .select()
        .single();
      if (!aptErr && aptRow) {
        const mappedApt = toAppointment(aptRow);
        setAppointments(prev => prev.map(a => (a.id === appointment.id ? mappedApt : a)));
      }
    }

    setDatabaseError('');
    showToast('Session history updated!');
    return { treatment: savedTreatment, payments: mappedPayments };
  };

  // ── SPLIT PAYMENT ENTRY (Sales & Payments page) ───────────────────────
  // Records the hospital charge and the personal fee separately for one
  // session, keeps the appointment total in sync, and can complete the visit.
  const saveSessionPayment = async ({
    appointment,
    hospitalAmount = 0,
    personalAmount = 0,
    hospitalStatus = 'Pending',
    personalStatus = 'Pending',
    paymentDate = '',
    paymentMethod = '',
    notes = '',
    markCompleted = true,
  }) => {
    const hAmt = round2(Number(hospitalAmount) || 0);
    const pAmt = round2(Number(personalAmount) || 0);
    const total = round2(hAmt + pAmt);

    const pct = (amount) => (total > 0 ? round2((amount / total) * 100) : null);
    const dateFor = (status) => (status === 'Paid' ? (paymentDate || todayISO()) : null);
    const methodFor = (status) => (status === 'Paid' ? (paymentMethod || 'Cash') : null);

    const rows = [
      {
        appointment_id: appointment.id,
        client_id: appointment.clientId,
        hospital_id: emptyToNull(appointment.hospitalId),
        payment_kind: 'hospital',
        amount: hAmt,
        percentage: pct(hAmt),
        status: hospitalStatus || 'Pending',
        payment_date: dateFor(hospitalStatus),
        payment_method: methodFor(hospitalStatus),
        notes: emptyToNull(notes),
        is_manual: true,
      },
      {
        appointment_id: appointment.id,
        client_id: appointment.clientId,
        hospital_id: emptyToNull(appointment.hospitalId),
        payment_kind: 'personal',
        amount: pAmt,
        percentage: pct(pAmt),
        status: personalStatus || 'Pending',
        payment_date: dateFor(personalStatus),
        payment_method: methodFor(personalStatus),
        notes: emptyToNull(notes),
        is_manual: true,
      },
    ];

    const { data, error } = await supabase
      .from('session_payments')
      .upsert(rows, { onConflict: 'appointment_id,payment_kind' })
      .select();

    if (error) {
      reportError('Could not save payments', error);
      throw error;
    }

    const mappedPayments = (data || []).map(toSessionPayment);
    setSessionPayments((prev) => [
      ...prev.filter((p) => p.appointmentId !== appointment.id),
      ...mappedPayments,
    ]);

    const nextStatus = markCompleted && total > 0 ? 'Completed' : appointment.status;
    const updatePayload = { fee: total, session_amount: total };
    if (nextStatus !== appointment.status) updatePayload.status = nextStatus;

    const { data: aptRow, error: aptErr } = await supabase
      .from('appointments')
      .update(updatePayload)
      .eq('id', appointment.id)
      .select()
      .single();

    if (aptErr) {
      reportError('Could not update appointment', aptErr);
      throw aptErr;
    }

    const mappedApt = toAppointment(aptRow);
    setAppointments((prev) => prev.map((a) => (a.id === appointment.id ? mappedApt : a)));

    setDatabaseError('');
    showToast(
      nextStatus === 'Completed' && appointment.status !== 'Completed'
        ? 'Payment saved — session marked Completed!'
        : 'Payment saved!'
    );

    return { appointment: mappedApt, payments: mappedPayments };
  };

  const deleteSessionPayments = async (appointmentId) => {
    const { error } = await supabase
      .from('session_payments')
      .delete()
      .eq('appointment_id', appointmentId);

    if (error) {
      reportError('Could not delete payments', error);
      throw error;
    }

    setSessionPayments((prev) => prev.filter((p) => p.appointmentId !== appointmentId));
    setDatabaseError('');
    showToast('Session payments removed.', 'error');
  };

  // ── PAYMENT SETTINGS (administrators) ─────────────────────────────────
  const savePaymentSettings = async (hospitalId, hospitalPercentage, personalPercentage) => {
    const hPct = Number(hospitalPercentage);
    const pPct = Number(personalPercentage);

    if (!Number.isFinite(hPct) || !Number.isFinite(pPct) || round2(hPct + pPct) !== 100) {
      showToast('Hospital and personal percentages must total 100%.', 'error');
      return false;
    }

    const { data, error } = await supabase
      .from('hospital_payment_settings')
      .upsert({
        hospital_id: hospitalId,
        hospital_percentage: hPct,
        personal_percentage: pPct,
      }, { onConflict: 'hospital_id' })
      .select()
      .single();

    if (error) {
      reportError('Could not save payment settings', error);
      return false;
    }

    const mapped = toPaymentSettings(data);
    setPaymentSettings(prev => {
      const others = prev.filter(s => s.hospitalId !== hospitalId);
      return [...others, mapped];
    });
    showToast('Payment percentages updated!');
    return true;
  };

  // ── SALES (legacy ledger) ─────────────────────────────────────────────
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

  // ── Revenue helpers (legacy sales ledger) ─────────────────────────────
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
      return true;
    }).reduce((sum, s) => sum + Number(s.amount), 0);
  };

  // ── Computed stats ────────────────────────────────────────────────────
  const todayStr = new Date().toISOString().split('T')[0];

  const splitStats = sessionPayments.reduce((acc, p) => {
    const amount = Number(p.amount) || 0;
    if (p.kind === 'hospital') {
      if (p.status === 'Paid') acc.hospitalCollected += amount;
      else acc.hospitalOutstanding += amount;
    } else if (p.kind === 'personal') {
      if (p.status === 'Paid') acc.personalCollected += amount;
      else acc.personalOutstanding += amount;
    }
    return acc;
  }, {
    hospitalCollected: 0,
    personalCollected: 0,
    hospitalOutstanding: 0,
    personalOutstanding: 0,
  });

  const stats = {
    ...splitStats,
    totalCollected: splitStats.hospitalCollected + splitStats.personalCollected,
    totalOutstanding: splitStats.hospitalOutstanding + splitStats.personalOutstanding,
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
      clients, appointments, sales, hospitals, paymentSettings, sessionPayments, treatmentRecords,
      stats, toasts,
      addClient, updateClient, deleteClient, getClient, getClientByClientId,
      addAppointment, updateAppointment, deleteAppointment,
      addSale, updateSale, deleteSale, getRevenue,
      getHospital, getHospitalName, getSettingsForHospital,
      getPaymentsForAppointment, saveSessionDetails, savePaymentSettings,
      saveSessionPayment, deleteSessionPayments,
      showToast, loading, databaseError,
    }}>
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => useContext(AppContext);
