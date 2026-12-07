import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import PageWrapper from '../../components/UI/PageWrapper';
import Modal from '../../components/UI/Modal';
import { useApp } from '../../context/AppContext';
import {
  formatDate,
  formatCurrency,
  formatPhone,
  calcAge,
} from '../../utils/format';
import {
  round2,
  sessionNumberFor,
  summariseClientPayments,
} from '../../utils/payments';
import {
  Search,
  History,
  User,
  Phone,
  Building2,
  CalendarDays,
  ClipboardList,
  ChevronRight,
  X,
  Save,
  ArrowLeft,
  Receipt,
} from 'lucide-react';
import './PatientHistory.css';

const STATUS_BADGE = {
  Confirmed: 'badge-teal',
  Completed: 'badge-green',
  Pending: 'badge-orange',
  Cancelled: 'badge-red',
  'No-Show': 'badge-red',
};

const PAYMENT_BADGE = {
  Paid: 'badge-green',
  Pending: 'badge-orange',
  Partial: 'badge-blue',
};

const PAYMENT_METHODS = ['Cash', 'Card', 'Bank Transfer', 'Online', 'Insurance'];
const PAYMENT_STATUSES = ['Pending', 'Paid', 'Partial'];

const ordinal = (n) => {
  if (!n) return '—';
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1: return `${n}st`;
    case 2: return `${n}nd`;
    case 3: return `${n}rd`;
    default: return `${n}th`;
  }
};

const todayISO = () => new Date().toISOString().split('T')[0];

const PaymentBadge = ({ status }) => (
  <span className={`badge ${PAYMENT_BADGE[status] || 'badge-blue'}`}>
    {status || 'Pending'}
  </span>
);

// ─────────────────────────────────────────────────────────────────────────────
// Session detail: treatment notes + separate hospital / personal payments
// ─────────────────────────────────────────────────────────────────────────────
const SessionDetail = ({
  appointment,
  client,
  hospitals,
  treatment,
  payments,
  settings,
  updateAppointment,
  saveSessionDetails,
  onClose,
  onSaved,
}) => {
  const [status, setStatus] = useState(appointment.status || 'Confirmed');

  const [treatmentForm, setTreatmentForm] = useState({
    condition: treatment?.chiefComplaint || client?.condition || '',
    prescription: treatment?.prescription || '',
    treatmentGiven: treatment?.treatmentGiven || '',
    exercises: treatment?.exercisesPrescribed || '',
    progressNotes: treatment?.progressNotes || '',
    followUp: treatment?.nextSessionPlan || '',
  });

  const [baseAmount, setBaseAmount] = useState(
    Number(appointment.sessionAmount ?? appointment.fee) || 0
  );

  const [manual, setManual] = useState(Boolean(payments?.isManual));

  const [hospitalPct, setHospitalPct] = useState(
    payments?.hospital?.percentage ?? settings?.hospitalPercentage ?? 30
  );
  const [personalPct, setPersonalPct] = useState(
    payments?.personal?.percentage ?? settings?.personalPercentage ?? 70
  );

  const [hospitalAmount, setHospitalAmount] = useState(
    Number(payments?.hospital?.amount) || 0
  );
  const [personalAmount, setPersonalAmount] = useState(
    Number(payments?.personal?.amount) || 0
  );

  const [hospitalPay, setHospitalPay] = useState({
    status: payments?.hospital?.status || 'Pending',
    date: payments?.hospital?.paymentDate || '',
    method: payments?.hospital?.paymentMethod || '',
    notes: payments?.hospital?.notes || '',
  });

  const [personalPay, setPersonalPay] = useState({
    status: payments?.personal?.status || 'Pending',
    date: payments?.personal?.paymentDate || '',
    method: payments?.personal?.paymentMethod || '',
    notes: payments?.personal?.notes || '',
  });

  const [saving, setSaving] = useState(false);

  // Auto-calculate the split whenever the base amount or percentages change.
  useEffect(() => {
    if (manual) return;
    const h = round2((Number(baseAmount) || 0) * (Number(hospitalPct) || 0) / 100);
    const p = round2((Number(baseAmount) || 0) - h);
    setHospitalAmount(h);
    setPersonalAmount(p);
  }, [baseAmount, hospitalPct, manual]);

  const changeHospitalPct = (value) => {
    const v = Math.max(0, Math.min(100, Number(value) || 0));
    setHospitalPct(v);
    setPersonalPct(round2(100 - v));
  };

  const changePersonalPct = (value) => {
    const v = Math.max(0, Math.min(100, Number(value) || 0));
    setPersonalPct(v);
    setHospitalPct(round2(100 - v));
  };

  const setTreatment = (key, value) =>
    setTreatmentForm((f) => ({ ...f, [key]: value }));

  const handleSave = async () => {
    if (!treatmentForm.treatmentGiven.trim()) {
      alert('Please enter the treatment provided for this session.');
      return;
    }

    if (!manual && round2(Number(hospitalPct) + Number(personalPct)) !== 100) {
      alert('Hospital and personal percentages must total 100%.');
      return;
    }

    const normalisePayment = (pay) => ({
      ...pay,
      date: pay.status === 'Paid' && !pay.date ? todayISO() : pay.date,
      method: pay.status === 'Paid' && !pay.method ? 'Cash' : pay.method,
    });

    try {
      setSaving(true);

      let current = appointment;

      if (status !== appointment.status) {
        current = await updateAppointment(appointment.id, {
          ...appointment,
          status,
        });
      }

      await saveSessionDetails({
        appointment: current,
        treatment: {
          condition: treatmentForm.condition,
          prescription: treatmentForm.prescription,
          treatmentGiven: treatmentForm.treatmentGiven,
          exercises: treatmentForm.exercises,
          progressNotes: treatmentForm.progressNotes,
          followUp: treatmentForm.followUp,
        },
        payments: {
          baseAmount: Number(baseAmount) || 0,
          isManual: manual,
          hospital: {
            amount: Number(hospitalAmount) || 0,
            percentage: hospitalPct,
            ...normalisePayment(hospitalPay),
          },
          personal: {
            amount: Number(personalAmount) || 0,
            percentage: personalPct,
            ...normalisePayment(personalPay),
          },
        },
      });

      if (onSaved) onSaved();
      onClose();
    } catch (error) {
      // Context already showed a toast.
      console.error('Save session details failed:', error);
    } finally {
      setSaving(false);
    }
  };

  const hospitalName = hospitals.find((h) => h.id === appointment.hospitalId)?.name
    || 'Hospital not set';

  return (
    <>
      <div className="session-detail-head">
        <div>
          <div className="session-detail-title">
            {appointment.appointmentId} · {hospitalName}
          </div>
          <div className="session-detail-meta">
            {formatDate(appointment.date)} at {appointment.time}
            {' · '}
            {appointment.type}
            {' · '}
            {appointment.therapist}
          </div>
        </div>
        <span className={`badge ${STATUS_BADGE[appointment.status] || 'badge-blue'}`}>
          {appointment.status}
        </span>
      </div>

      <div className="form-group">
        <label>Session Status</label>
        <select
          className="form-control"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          {['Pending', 'Confirmed', 'Completed', 'Cancelled', 'No-Show'].map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <small style={{ color: 'var(--gray-400)' }}>
          Marking this Completed assigns the next session number automatically.
        </small>
      </div>

      <div className="form-section-title">Treatment &amp; Progress</div>

      <div className="form-group">
        <label>Diagnosis / Condition</label>
        <input
          className="form-control"
          value={treatmentForm.condition}
          onChange={(e) => setTreatment('condition', e.target.value)}
          placeholder="e.g. Lower Back Pain"
        />
      </div>

      <div className="form-group">
        <label>Prescription / Condition Notes</label>
        <textarea
          className="form-control"
          rows={3}
          value={treatmentForm.prescription}
          onChange={(e) => setTreatment('prescription', e.target.value)}
          placeholder="Type the condition and prescription, e.g. Lumbar disc bulge — prescribe hot pack, core strengthening, avoid lifting..."
        />
      </div>

      <div className="form-group">
        <label>Treatment Provided *</label>
        <textarea
          className="form-control"
          rows={2}
          value={treatmentForm.treatmentGiven}
          onChange={(e) => setTreatment('treatmentGiven', e.target.value)}
          placeholder="e.g. Initial assessment, manual therapy, ultrasound"
        />
      </div>

      <div className="form-group">
        <label>Exercises / Advice</label>
        <textarea
          className="form-control"
          rows={2}
          value={treatmentForm.exercises}
          onChange={(e) => setTreatment('exercises', e.target.value)}
        />
      </div>

      <div className="form-group">
        <label>Progress Notes</label>
        <textarea
          className="form-control"
          rows={3}
          value={treatmentForm.progressNotes}
          onChange={(e) => setTreatment('progressNotes', e.target.value)}
          placeholder="Pain level, range of motion, improvement..."
        />
      </div>

      <div className="form-group">
        <label>Follow-up Plan / Recommendations</label>
        <textarea
          className="form-control"
          rows={2}
          value={treatmentForm.followUp}
          onChange={(e) => setTreatment('followUp', e.target.value)}
        />
      </div>

      <div className="form-section-title">Session Amount &amp; Split</div>

      <div className="form-row">
        <div className="form-group">
          <label>Total Session Amount (LKR)</label>
          <input
            className="form-control"
            type="number"
            min={0}
            value={baseAmount}
            onChange={(e) => setBaseAmount(Number(e.target.value) || 0)}
          />
        </div>

        <div className="form-group">
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={manual}
              onChange={(e) => setManual(e.target.checked)}
            />
            Manual amounts
          </label>
          <div className="manual-hint">
            {manual
              ? 'Amounts are entered manually.'
              : 'Amounts are calculated from the percentages.'}
          </div>
        </div>
      </div>

      <div className="form-row">
        <div className="form-group">
          <label>Hospital %</label>
          <input
            className="form-control"
            type="number"
            min={0}
            max={100}
            value={hospitalPct}
            onChange={(e) => changeHospitalPct(e.target.value)}
            disabled={manual}
          />
        </div>
        <div className="form-group">
          <label>My %</label>
          <input
            className="form-control"
            type="number"
            min={0}
            max={100}
            value={personalPct}
            onChange={(e) => changePersonalPct(e.target.value)}
            disabled={manual}
          />
        </div>
      </div>

      <div className="split-preview">
        <div>
          <span>Calculation base</span>
          <strong>{formatCurrency(Number(baseAmount) || 0)}</strong>
        </div>
        <div>
          <span>Hospital charge</span>
          <strong>{formatCurrency(Number(hospitalAmount) || 0)}</strong>
        </div>
        <div>
          <span>My payment</span>
          <strong>{formatCurrency(Number(personalAmount) || 0)}</strong>
        </div>
      </div>

      <div className="form-section-title">Hospital Charge</div>

      <div className="form-row">
        <div className="form-group">
          <label>Hospital Charge (LKR)</label>
          <input
            className="form-control"
            type="number"
            min={0}
            value={hospitalAmount}
            onChange={(e) => setHospitalAmount(Number(e.target.value) || 0)}
            disabled={!manual}
          />
        </div>
        <div className="form-group">
          <label>Payment Status</label>
          <select
            className="form-control"
            value={hospitalPay.status}
            onChange={(e) => setHospitalPay((p) => ({ ...p, status: e.target.value }))}
          >
            {PAYMENT_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
      </div>

      <div className="form-row">
        <div className="form-group">
          <label>Payment Date</label>
          <input
            className="form-control"
            type="date"
            value={hospitalPay.date}
            onChange={(e) => setHospitalPay((p) => ({ ...p, date: e.target.value }))}
          />
        </div>
        <div className="form-group">
          <label>Payment Method</label>
          <select
            className="form-control"
            value={hospitalPay.method}
            onChange={(e) => setHospitalPay((p) => ({ ...p, method: e.target.value }))}
          >
            <option value="">— Select —</option>
            {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </div>
      </div>

      <div className="form-group">
        <label>Hospital Payment Notes</label>
        <input
          className="form-control"
          value={hospitalPay.notes}
          onChange={(e) => setHospitalPay((p) => ({ ...p, notes: e.target.value }))}
        />
      </div>

      <div className="form-section-title">My Payment</div>

      <div className="form-row">
        <div className="form-group">
          <label>My Payment (LKR)</label>
          <input
            className="form-control"
            type="number"
            min={0}
            value={personalAmount}
            onChange={(e) => setPersonalAmount(Number(e.target.value) || 0)}
            disabled={!manual}
          />
        </div>
        <div className="form-group">
          <label>Payment Status</label>
          <select
            className="form-control"
            value={personalPay.status}
            onChange={(e) => setPersonalPay((p) => ({ ...p, status: e.target.value }))}
          >
            {PAYMENT_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
      </div>

      <div className="form-row">
        <div className="form-group">
          <label>Payment Date</label>
          <input
            className="form-control"
            type="date"
            value={personalPay.date}
            onChange={(e) => setPersonalPay((p) => ({ ...p, date: e.target.value }))}
          />
        </div>
        <div className="form-group">
          <label>Payment Method</label>
          <select
            className="form-control"
            value={personalPay.method}
            onChange={(e) => setPersonalPay((p) => ({ ...p, method: e.target.value }))}
          >
            <option value="">— Select —</option>
            {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </div>
      </div>

      <div className="form-group">
        <label>My Payment Notes</label>
        <input
          className="form-control"
          value={personalPay.notes}
          onChange={(e) => setPersonalPay((p) => ({ ...p, notes: e.target.value }))}
        />
      </div>

      <div className="modal-footer">
        <button type="button" className="btn btn-outline" onClick={onClose} disabled={saving}>
          Cancel
        </button>
        <button type="button" className="btn btn-primary" onClick={handleSave} disabled={saving}>
          <Save size={14} /> {saving ? 'Saving...' : 'Save Session'}
        </button>
      </div>
    </>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// Patient History page
// ─────────────────────────────────────────────────────────────────────────────
const PatientHistory = () => {
  const {
    clients,
    appointments,
    hospitals,
    sessionPayments,
    treatmentRecords,
    getPaymentsForAppointment,
    getSettingsForHospital,
    updateAppointment,
    saveSessionDetails,
  } = useApp();

  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [filterHospital, setFilterHospital] = useState('all');
  const [selectedId, setSelectedId] = useState(searchParams.get('client') || '');
  const [sessionModal, setSessionModal] = useState(null);

  // Keep selection in sync when navigated from the Clients page.
  useEffect(() => {
    const fromQuery = searchParams.get('client');
    if (fromQuery && fromQuery !== selectedId) {
      setSelectedId(fromQuery);
    }
  }, [searchParams]); // eslint-disable-line react-hooks/exhaustive-deps

  const safeClients = Array.isArray(clients) ? clients : [];
  const safeAppointments = Array.isArray(appointments) ? appointments : [];
  const safeHospitals = Array.isArray(hospitals) ? hospitals : [];

  const hospitalName = (id) => safeHospitals.find((h) => h.id === id)?.name || '—';

  const matches = useMemo(() => {
    const q = search.trim().toLowerCase();

    return safeClients.filter((c) => {
      const matchQ = !q || [
        c.firstName,
        c.lastName,
        `${c.firstName || ''} ${c.lastName || ''}`,
        c.clientId,
        c.nic,
        c.phone,
      ].filter(Boolean).join(' ').toLowerCase().includes(q);

      const matchH = filterHospital === 'all'
        || c.registrationHospitalId === filterHospital;

      return matchQ && matchH;
    }).slice(0, 50);
  }, [safeClients, search, filterHospital]);

  const client = safeClients.find((c) => c.clientId === selectedId) || null;

  const clientAppointments = useMemo(() => {
    if (!client) return [];
    return safeAppointments
      .filter((a) => a.clientId === client.clientId)
      .sort((a, b) =>
        String(a.date || '').localeCompare(String(b.date || '')) ||
        String(a.time || '').localeCompare(String(b.time || ''))
      );
  }, [safeAppointments, client]);

  const completedCount = clientAppointments.filter((a) => a.status === 'Completed').length;

  const clientPayments = useMemo(() => {
    if (!client) return [];
    return sessionPayments
      .filter((p) => p.clientId === client.clientId)
      .map((p) => ({
        ...p,
        appointment: safeAppointments.find((a) => a.id === p.appointmentId) || null,
      }))
      .sort((a, b) => {
        const dateA = a.paymentDate || a.appointment?.date || '';
        const dateB = b.paymentDate || b.appointment?.date || '';
        return String(dateB).localeCompare(String(dateA));
      });
  }, [sessionPayments, safeAppointments, client]);

  const paymentTotals = useMemo(
    () => summariseClientPayments(sessionPayments, client?.clientId || ''),
    [sessionPayments, client]
  );

  const treatmentFor = (apt) =>
    treatmentRecords.find((t) => t.appointmentId === apt.appointmentId) || null;

  const selectClient = (c) => {
    setSelectedId(c.clientId);
    setSearchParams({ client: c.clientId }, { replace: true });
    setSessionModal(null);
  };

  const clearSelection = () => {
    setSelectedId('');
    setSearchParams({}, { replace: true });
  };

  const selectedAppointment = sessionModal
    ? safeAppointments.find((a) => a.id === sessionModal.id) || sessionModal
    : null;

  const selectedPayments = selectedAppointment
    ? getPaymentsForAppointment(selectedAppointment.id)
    : { hospital: null, personal: null };

  const selectedSettings = selectedAppointment
    ? getSettingsForHospital(selectedAppointment.hospitalId)
    : { hospitalPercentage: 30, personalPercentage: 70 };

  return (
    <PageWrapper>
      <div>
        <div className="page-header">
          <div>
            <h1>Patient History</h1>
            <p>Complete treatment, visit and payment history for every patient</p>
          </div>
          {client && (
            <button className="btn btn-outline" onClick={clearSelection}>
              <ArrowLeft size={14} /> Back to Search
            </button>
          )}
        </div>

        {/* Search */}
        <div className="card" style={{ marginBottom: 16 }}>
          <div className="filter-bar">
            <div className="search-bar">
              <Search size={15} color="var(--gray-400)" />
              <input
                placeholder="Search by name, Client ID, NIC or phone..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {search && (
                <button className="btn-icon" onClick={() => setSearch('')} style={{ padding: 2 }}>
                  <X size={13} />
                </button>
              )}
            </div>

            <select
              className="form-control"
              style={{ width: 'auto', minWidth: 180 }}
              value={filterHospital}
              onChange={(e) => setFilterHospital(e.target.value)}
            >
              <option value="all">All Hospitals</option>
              {safeHospitals.map((h) => (
                <option key={h.id} value={h.id}>{h.name}</option>
              ))}
            </select>
          </div>
        </div>

        {!client && (
          <div className="card">
            <div className="history-search-head">
              <History size={16} />
              <span>
                {search
                  ? `${matches.length} matching patient${matches.length === 1 ? '' : 's'}`
                  : 'Search for a patient to open their history'}
              </span>
            </div>

            {matches.length === 0 ? (
              <div className="empty-state">
                <User size={30} />
                <p>No matching patients</p>
                <small>Try a name, Client ID, NIC or phone number.</small>
              </div>
            ) : (
              <div className="history-patient-grid">
                {matches.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className="history-patient-card"
                    onClick={() => selectClient(c)}
                  >
                    <div className="history-avatar">
                      {(c.firstName || '?')[0]}{(c.lastName || '?')[0]}
                    </div>
                    <div className="history-patient-info">
                      <div className="history-patient-name">
                        {c.firstName} {c.lastName}
                      </div>
                      <div className="history-patient-meta">
                        {c.clientId || 'ID pending'} · {formatPhone(c.phone || '')}
                      </div>
                      <div className="history-patient-meta">
                        {hospitalName(c.registrationHospitalId)}
                        {c.condition ? ` · ${c.condition}` : ''}
                      </div>
                    </div>
                    <ChevronRight size={16} color="var(--gray-400)" />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {client && (
          <>
            {/* Patient summary */}
            <div className="card history-summary-card">
              <div className="history-summary-top">
                <div className="history-avatar history-avatar-lg">
                  {(client.firstName || '?')[0]}{(client.lastName || '?')[0]}
                </div>
                <div style={{ flex: 1 }}>
                  <h2 className="history-summary-name">
                    {client.firstName} {client.lastName}
                  </h2>
                  <div className="history-summary-badges">
                    <span className="client-id-badge">{client.clientId}</span>
                    <span className={`badge ${client.status === 'Active' ? 'badge-green' : 'badge-red'}`}>
                      {client.status}
                    </span>
                    <span className="badge badge-teal">
                      <Building2 size={11} /> {hospitalName(client.registrationHospitalId)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="cd-grid" style={{ marginTop: 14 }}>
                <div className="cd-field">
                  <span>Phone</span>
                  <strong><Phone size={12} /> {formatPhone(client.phone || '')}</strong>
                </div>
                <div className="cd-field">
                  <span>NIC</span>
                  <strong>{client.nic || '—'}</strong>
                </div>
                <div className="cd-field">
                  <span>Age</span>
                  <strong>{client.dob ? `${calcAge(client.dob)} years` : '—'}</strong>
                </div>
                <div className="cd-field">
                  <span>Gender</span>
                  <strong>{client.gender || '—'}</strong>
                </div>
                <div className="cd-field">
                  <span>Main Diagnosis</span>
                  <strong>{client.condition || '—'}</strong>
                </div>
                <div className="cd-field">
                  <span>Registration Date</span>
                  <strong>{formatDate(client.createdAt)}</strong>
                </div>
                <div className="cd-field">
                  <span>Registration Hospital</span>
                  <strong>{hospitalName(client.registrationHospitalId)}</strong>
                </div>
                <div className="cd-field">
                  <span>Completed Sessions</span>
                  <strong>{completedCount}</strong>
                </div>
              </div>

              <div className="history-money-grid">
                <div className="history-money">
                  <span>Hospital Charges</span>
                  <strong>{formatCurrency(paymentTotals.hospitalBilled)}</strong>
                  <small>
                    Collected {formatCurrency(paymentTotals.hospitalPaid)} ·
                    Pending {formatCurrency(paymentTotals.hospitalPending)}
                  </small>
                </div>
                <div className="history-money">
                  <span>My Fees</span>
                  <strong>{formatCurrency(paymentTotals.personalBilled)}</strong>
                  <small>
                    Collected {formatCurrency(paymentTotals.personalPaid)} ·
                    Pending {formatCurrency(paymentTotals.personalPending)}
                  </small>
                </div>
                <div className="history-money">
                  <span>Paid by Patient</span>
                  <strong>{formatCurrency(paymentTotals.totalPaid)}</strong>
                  <small>
                    of {formatCurrency(paymentTotals.hospitalBilled + paymentTotals.personalBilled)} billed
                  </small>
                </div>
                <div className="history-money">
                  <span>Balance Due</span>
                  <strong>{formatCurrency(paymentTotals.totalPending)}</strong>
                  <small>
                    {paymentTotals.recordCount} payment record{paymentTotals.recordCount === 1 ? '' : 's'}
                  </small>
                </div>
              </div>
            </div>

            {/* Timeline */}
            <div className="card">
              <div className="history-timeline-head">
                <h3>
                  <ClipboardList size={16} /> Session Timeline ({clientAppointments.length} visits)
                </h3>
                <span>{completedCount} completed session{completedCount === 1 ? '' : 's'}</span>
              </div>

              {clientAppointments.length === 0 ? (
                <div className="empty-state">
                  <CalendarDays size={30} />
                  <p>No visits recorded for this patient yet.</p>
                </div>
              ) : (
                <div className="history-timeline">
                  {clientAppointments.map((apt) => {
                    const treatment = treatmentFor(apt);
                    const pay = getPaymentsForAppointment(apt.id);
                    const sessionNo = sessionNumberFor(apt, safeAppointments);
                    const hospital = safeHospitals.find((h) => h.id === apt.hospitalId);

                    return (
                      <button
                        key={apt.id}
                        type="button"
                        className="history-session"
                        onClick={() => setSessionModal(apt)}
                      >
                        <div className="history-session-rail">
                          <div className={`history-dot ${apt.status === 'Completed' ? 'done' : ''}`} />
                        </div>

                        <div className="history-session-body">
                          <div className="history-session-top">
                            <div>
                              <span className="history-session-number">
                                {sessionNo ? `${ordinal(sessionNo)} Session` : 'Visit'}
                              </span>
                              <span className="history-session-date">
                                {formatDate(apt.date)} · {apt.time}
                              </span>
                            </div>
                            <span className={`badge ${STATUS_BADGE[apt.status] || 'badge-blue'}`}>
                              {apt.status}
                            </span>
                          </div>

                          <div className="history-session-grid">
                            <div>
                              <span>Hospital</span>
                              <strong>{hospital?.name || '—'}</strong>
                            </div>
                            <div>
                              <span>Diagnosis</span>
                              <strong>{treatment?.chiefComplaint || client.condition || '—'}</strong>
                            </div>
                            <div>
                              <span>Prescription</span>
                              <strong>{treatment?.prescription || '—'}</strong>
                            </div>
                            <div>
                              <span>Treatment</span>
                              <strong>{treatment?.treatmentGiven || '—'}</strong>
                            </div>
                            <div>
                              <span>Progress Notes</span>
                              <strong>{treatment?.progressNotes || '—'}</strong>
                            </div>
                            <div>
                              <span>Therapist</span>
                              <strong>{apt.therapist || '—'}</strong>
                            </div>
                            <div>
                              <span>Session Amount</span>
                              <strong>{formatCurrency(apt.sessionAmount ?? apt.fee)}</strong>
                            </div>
                            <div>
                              <span>Hospital Charge</span>
                              <strong>{pay.hospital ? formatCurrency(pay.hospital.amount) : '—'}</strong>
                              {pay.hospital && <PaymentBadge status={pay.hospital.status} />}
                            </div>
                            <div>
                              <span>My Payment</span>
                              <strong>{pay.personal ? formatCurrency(pay.personal.amount) : '—'}</strong>
                              {pay.personal && <PaymentBadge status={pay.personal.status} />}
                            </div>
                          </div>
                        </div>

                        <ChevronRight size={18} color="var(--gray-400)" className="history-session-chevron" />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Full payment history for this patient */}
            <div className="card" style={{ marginTop: 16 }}>
              <div className="history-timeline-head">
                <h3>
                  <Receipt size={16} /> Payment History ({clientPayments.length})
                </h3>
                <span>
                  Paid {formatCurrency(paymentTotals.totalPaid)} ·
                  Pending {formatCurrency(paymentTotals.totalPending)}
                </span>
              </div>

              {clientPayments.length === 0 ? (
                <div className="empty-state">
                  <Receipt size={30} />
                  <p>No session payments recorded for this patient yet.</p>
                </div>
              ) : (
                <div className="table-container">
                  <table>
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Session</th>
                        <th>Hospital</th>
                        <th>Type</th>
                        <th>Amount</th>
                        <th>Status</th>
                        <th>Method</th>
                        <th>Notes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {clientPayments.map((p) => {
                        const sessionNo = p.appointment
                          ? sessionNumberFor(p.appointment, safeAppointments)
                          : null;
                        return (
                          <tr key={p.id}>
                            <td>{formatDate(p.paymentDate || p.appointment?.date)}</td>
                            <td>
                              {sessionNo
                                ? `#${sessionNo}`
                                : p.appointment?.appointmentId || '—'}
                            </td>
                            <td>{hospitalName(p.hospitalId || p.appointment?.hospitalId)}</td>
                            <td>
                              <span className={`badge ${p.kind === 'hospital' ? 'badge-teal' : 'badge-gold'}`}>
                                {p.kind === 'hospital' ? 'Hospital charge' : 'My fee'}
                              </span>
                            </td>
                            <td>
                              <span className="amount-badge">{formatCurrency(p.amount)}</span>
                            </td>
                            <td><PaymentBadge status={p.status} /></td>
                            <td>{p.paymentMethod || '—'}</td>
                            <td style={{ maxWidth: 220, color: 'var(--text-muted)' }}>
                              {p.notes || '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}

        {selectedAppointment && (
          <Modal
            title={`Session — ${selectedAppointment.appointmentId}`}
            onClose={() => setSessionModal(null)}
            size="modal-lg"
          >
            <SessionDetail
              appointment={selectedAppointment}
              client={client}
              hospitals={safeHospitals}
              treatment={treatmentFor(selectedAppointment)}
              payments={selectedPayments}
              settings={selectedSettings}
              updateAppointment={updateAppointment}
              saveSessionDetails={saveSessionDetails}
              onClose={() => setSessionModal(null)}
              onSaved={() => setSessionModal(null)}
            />
          </Modal>
        )}
      </div>
    </PageWrapper>
  );
};

export default PatientHistory;
