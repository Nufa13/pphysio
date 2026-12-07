import React, { useMemo, useState } from 'react';
import PageWrapper from '../../components/UI/PageWrapper';
import { useApp } from '../../context/AppContext';
import { formatDate, formatCurrency } from '../../utils/format';
import { APPOINTMENT_TYPES } from '../../utils/data';
import { round2, sessionPaymentRows, inDateRange } from '../../utils/payments';
import {
  Plus, Search, Edit2, Trash2, Receipt, CheckCircle,
  TrendingUp, CalendarRange,
} from 'lucide-react';
import Modal from '../../components/UI/Modal';
import ConfirmDialog from '../../components/UI/ConfirmDialog';
import './Sales.css';

const todayISO = () => new Date().toISOString().split('T')[0];

const nowTime = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

const PAYMENT_STATUSES = ['Paid', 'Pending', 'Partial'];
const PAYMENT_METHODS = ['Cash', 'Card', 'Bank Transfer', 'Online', 'Insurance'];

const PAYMENT_BADGE = {
  Paid: 'badge-green',
  Pending: 'badge-orange',
  Partial: 'badge-blue',
};

const PaymentBadge = ({ status }) => (
  <span className={`badge ${PAYMENT_BADGE[status] || 'badge-blue'}`}>{status || 'Pending'}</span>
);

// ─────────────────────────────────────────────────────────────────────────────
// Split payment form — hospital fee and my fee entered separately
// ─────────────────────────────────────────────────────────────────────────────
const PaymentForm = ({
  initial,
  clients,
  appointments,
  hospitals,
  getPaymentsForAppointment,
  getSettingsForHospital,
  onSave,
  onClose,
  isEdit,
}) => {
  const today = todayISO();
  const editedAppointment = initial?.appointment || null;
  const editedHospital = initial?.hospitalPayment || null;
  const editedPersonal = initial?.personalPayment || null;

  const [client, setClient] = useState(initial?.client || null);
  const [clientSearch, setClientSearch] = useState(
    initial?.client ? `${initial.client.firstName} ${initial.client.lastName}` : ''
  );
  const [showDropdown, setShowDropdown] = useState(false);

  const [appointmentId, setAppointmentId] = useState(editedAppointment?.id || '');
  const [newSessionDate, setNewSessionDate] = useState(today);
  const [newSessionTime, setNewSessionTime] = useState(nowTime());
  const [newSessionType, setNewSessionType] = useState('Physiotherapy Session');
  const [hospitalId, setHospitalId] = useState(
    editedAppointment?.hospitalId || initial?.client?.registrationHospitalId || ''
  );

  const [hospitalAmount, setHospitalAmount] = useState(Number(editedHospital?.amount) || 0);
  const [personalAmount, setPersonalAmount] = useState(Number(editedPersonal?.amount) || 0);
  const [hospitalStatus, setHospitalStatus] = useState(editedHospital?.status || 'Paid');
  const [personalStatus, setPersonalStatus] = useState(editedPersonal?.status || 'Paid');
  const [paymentDate, setPaymentDate] = useState(
    editedHospital?.paymentDate || editedPersonal?.paymentDate || today
  );
  const [paymentMethod, setPaymentMethod] = useState(
    editedHospital?.paymentMethod || editedPersonal?.paymentMethod || 'Cash'
  );
  const [notes, setNotes] = useState(editedHospital?.notes || editedPersonal?.notes || '');
  const [markCompleted, setMarkCompleted] = useState(
    editedAppointment ? editedAppointment.status !== 'Completed' : true
  );

  const [splitTotal, setSplitTotal] = useState(
    (Number(editedHospital?.amount) || 0) + (Number(editedPersonal?.amount) || 0)
  );
  const [saving, setSaving] = useState(false);

  const safeClients = Array.isArray(clients) ? clients : [];
  const safeAppointments = Array.isArray(appointments) ? appointments : [];
  const safeHospitals = Array.isArray(hospitals) ? hospitals : [];

  const filteredClients = safeClients
    .filter((c) =>
      `${c.firstName} ${c.lastName} ${c.clientId} ${c.phone || ''}`
        .toLowerCase()
        .includes(clientSearch.toLowerCase())
    )
    .slice(0, 8);

  const clientAppointments = useMemo(() => {
    if (!client) return [];
    return safeAppointments
      .filter((a) => a.clientId === client.clientId)
      .sort((a, b) =>
        String(b.date || '').localeCompare(String(a.date || '')) ||
        String(b.time || '').localeCompare(String(a.time || ''))
      );
  }, [safeAppointments, client]);

  const settings = getSettingsForHospital(
    hospitalId || client?.registrationHospitalId || ''
  );
  const hospitalPct = Number(settings.hospitalPercentage) || 0;
  const personalPct = Number(settings.personalPercentage) || 0;

  const selectedAppointment = safeAppointments.find((a) => a.id === appointmentId) || null;
  const sessionTotal = round2((Number(hospitalAmount) || 0) + (Number(personalAmount) || 0));

  const hospitalName = (id) => safeHospitals.find((h) => h.id === id)?.name || 'Hospital not set';

  const selectClient = (c) => {
    setClient(c);
    setClientSearch(`${c.firstName} ${c.lastName}`);
    setShowDropdown(false);

    const list = safeAppointments.filter((a) => a.clientId === c.clientId);
    if (list.length === 0) {
      setAppointmentId('__new__');
      setHospitalId(c.registrationHospitalId || '');
      setHospitalAmount(0);
      setPersonalAmount(0);
      setSplitTotal(0);
    } else {
      setAppointmentId('');
      setHospitalId(c.registrationHospitalId || '');
      setHospitalAmount(0);
      setPersonalAmount(0);
      setSplitTotal(0);
    }
  };

  const selectAppointment = (id) => {
    setAppointmentId(id);
    if (id === '__new__') {
      setHospitalAmount(0);
      setPersonalAmount(0);
      setSplitTotal(0);
      setHospitalStatus('Paid');
      setPersonalStatus('Paid');
      setPaymentDate(today);
      setPaymentMethod('Cash');
      setNotes('');
      setMarkCompleted(true);
      return;
    }

    const apt = safeAppointments.find((a) => a.id === id);
    if (!apt) return;

    const aptHospitalId = apt.hospitalId || client?.registrationHospitalId || '';
    setHospitalId(aptHospitalId);

    const existing = getPaymentsForAppointment(apt.id);
    const base = Number(apt.sessionAmount ?? apt.fee) || 0;
    const aptSettings = getSettingsForHospital(aptHospitalId);

    if (existing.hospital || existing.personal) {
      const h = Number(existing.hospital?.amount) || 0;
      const p = Number(existing.personal?.amount) || 0;
      setHospitalAmount(h);
      setPersonalAmount(p);
      setSplitTotal(round2(h + p));
      setHospitalStatus(existing.hospital?.status || 'Paid');
      setPersonalStatus(existing.personal?.status || 'Paid');
      setPaymentDate(
        existing.hospital?.paymentDate || existing.personal?.paymentDate || today
      );
      setPaymentMethod(
        existing.hospital?.paymentMethod || existing.personal?.paymentMethod || 'Cash'
      );
      setNotes(existing.hospital?.notes || existing.personal?.notes || '');
      setMarkCompleted(apt.status !== 'Completed');
    } else {
      const h = round2(base * (Number(aptSettings.hospitalPercentage) || 0) / 100);
      setHospitalAmount(h);
      setPersonalAmount(round2(base - h));
      setSplitTotal(base);
      setHospitalStatus('Paid');
      setPersonalStatus('Paid');
      setPaymentDate(today);
      setPaymentMethod('Cash');
      setNotes('');
      setMarkCompleted(true);
    }
  };

  const applySplit = () => {
    const total = Number(splitTotal) || 0;
    const h = round2(total * hospitalPct / 100);
    setHospitalAmount(h);
    setPersonalAmount(round2(total - h));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!client) {
      alert('Please select a patient.');
      return;
    }
    if (!appointmentId) {
      alert('Please select the session this payment belongs to.');
      return;
    }
    if (sessionTotal <= 0) {
      alert('Enter the hospital fee and/or your fee.');
      return;
    }

    try {
      setSaving(true);
      await onSave({
        client,
        appointmentId,
        newSession:
          appointmentId === '__new__'
            ? {
                date: newSessionDate,
                time: newSessionTime,
                type: newSessionType,
                hospitalId: hospitalId || client.registrationHospitalId || '',
              }
            : null,
        hospitalId,
        hospitalAmount: Number(hospitalAmount) || 0,
        personalAmount: Number(personalAmount) || 0,
        hospitalStatus,
        personalStatus,
        paymentDate,
        paymentMethod,
        notes,
        markCompleted,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      {/* Patient */}
      <div className="form-group" style={{ position: 'relative' }}>
        <label>
          Patient *{' '}
          <span style={{ color: 'var(--gray-400)', fontWeight: 400, textTransform: 'none' }}>
            — search by name, Client ID or phone
          </span>
        </label>
        <input
          className="form-control"
          placeholder="Type patient name..."
          value={clientSearch}
          onChange={(e) => {
            setClientSearch(e.target.value);
            setShowDropdown(true);
            if (e.target.value !== `${client?.firstName || ''} ${client?.lastName || ''}`) {
              setClient(null);
            }
          }}
          onFocus={() => setShowDropdown(true)}
          autoComplete="off"
          disabled={isEdit}
          required
        />
        {showDropdown && !isEdit && clientSearch && filteredClients.length > 0 && (
          <div className="client-dropdown">
            {filteredClients.map((c) => (
              <div
                key={c.id}
                className="client-dropdown-item"
                onMouseDown={() => selectClient(c)}
              >
                <div className="cdi-avatar">
                  {(c.firstName || '?')[0]}
                  {(c.lastName || '?')[0]}
                </div>
                <div>
                  <div className="cdi-name">
                    {c.firstName} {c.lastName}
                  </div>
                  <div className="cdi-meta">
                    {c.clientId} · {c.phone || 'No phone'}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {client && (
        <>
          {/* Session */}
          <div className="form-row">
            <div className="form-group">
              <label>Session *</label>
              <select
                className="form-control"
                value={appointmentId}
                onChange={(e) => selectAppointment(e.target.value)}
                disabled={isEdit}
                required
              >
                <option value="">— Select session —</option>
                {clientAppointments.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.appointmentId} · {formatDate(a.date)} · {a.type} · {a.status}
                  </option>
                ))}
                {!isEdit && (
                  <option value="__new__">+ New completed session for this payment</option>
                )}
              </select>
            </div>

            <div className="form-group">
              <label>Hospital</label>
              <select
                className="form-control"
                value={hospitalId}
                onChange={(e) => setHospitalId(e.target.value)}
                disabled={appointmentId !== '__new__' || isEdit}
              >
                <option value="">— Select hospital —</option>
                {safeHospitals.map((h) => (
                  <option key={h.id} value={h.id}>{h.name}</option>
                ))}
              </select>
              {selectedAppointment && (
                <small style={{ color: 'var(--gray-400)' }}>
                  Visit hospital: {hospitalName(selectedAppointment.hospitalId)}
                </small>
              )}
            </div>
          </div>

          {appointmentId === '__new__' && (
            <div className="form-row">
              <div className="form-group">
                <label>Session Date *</label>
                <input
                  className="form-control"
                  type="date"
                  value={newSessionDate}
                  onChange={(e) => setNewSessionDate(e.target.value)}
                  required
                />
              </div>
              <div className="form-group">
                <label>Time</label>
                <input
                  className="form-control"
                  type="time"
                  value={newSessionTime}
                  onChange={(e) => setNewSessionTime(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label>Session Type</label>
                <select
                  className="form-control"
                  value={newSessionType}
                  onChange={(e) => setNewSessionType(e.target.value)}
                >
                  {APPOINTMENT_TYPES.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* Quick split helper */}
          <div className="form-section-title">Split Helper (optional)</div>
          <div className="form-row" style={{ alignItems: 'flex-end' }}>
            <div className="form-group">
              <label>Total Session Amount (LKR)</label>
              <input
                className="form-control"
                type="number"
                min={0}
                value={splitTotal}
                onChange={(e) => setSplitTotal(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label>&nbsp;</label>
              <button type="button" className="btn btn-outline" onClick={applySplit}>
                Apply {hospitalPct}% / {personalPct}% split
              </button>
            </div>
          </div>

          {/* Separate fees */}
          <div className="form-section-title">Hospital Fee</div>
          <div className="form-row">
            <div className="form-group">
              <label>Hospital Fee (LKR)</label>
              <input
                className="form-control"
                type="number"
                min={0}
                step="0.01"
                value={hospitalAmount}
                onChange={(e) => setHospitalAmount(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label>Hospital Payment Status</label>
              <select
                className="form-control"
                value={hospitalStatus}
                onChange={(e) => setHospitalStatus(e.target.value)}
              >
                {PAYMENT_STATUSES.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-section-title">My Fee</div>
          <div className="form-row">
            <div className="form-group">
              <label>My Fee (LKR)</label>
              <input
                className="form-control"
                type="number"
                min={0}
                step="0.01"
                value={personalAmount}
                onChange={(e) => setPersonalAmount(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label>My Payment Status</label>
              <select
                className="form-control"
                value={personalStatus}
                onChange={(e) => setPersonalStatus(e.target.value)}
              >
                {PAYMENT_STATUSES.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="split-preview">
            <div>
              <span>Hospital fee</span>
              <strong>{formatCurrency(Number(hospitalAmount) || 0)}</strong>
            </div>
            <div>
              <span>My fee</span>
              <strong>{formatCurrency(Number(personalAmount) || 0)}</strong>
            </div>
            <div>
              <span>Session total</span>
              <strong>{formatCurrency(sessionTotal)}</strong>
            </div>
          </div>

          {/* Payment details */}
          <div className="form-row">
            <div className="form-group">
              <label>Payment Date</label>
              <input
                className="form-control"
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label>Payment Method</label>
              <select
                className="form-control"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-group">
            <label>Notes</label>
            <textarea
              className="form-control"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Hospital fee paid at reception, my fee paid in cash"
            />
          </div>

          <div className="form-group">
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={markCompleted}
                onChange={(e) => setMarkCompleted(e.target.checked)}
              />
              Mark this session as Completed after payment
            </label>
            <div className="manual-hint">
              Completed sessions get the next session number and appear in Patient History.
            </div>
          </div>
        </>
      )}

      <div className="modal-footer">
        <button type="button" className="btn btn-outline" onClick={onClose} disabled={saving}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={saving || !client}>
          <CheckCircle size={14} /> {saving ? 'Saving...' : 'Save Payment'}
        </button>
      </div>
    </form>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// Legacy single-amount ledger (kept for old records only)
// ─────────────────────────────────────────────────────────────────────────────
const emptySale = {
  clientId: '', clientName: '', amount: '',
  date: todayISO(),
  sessionType: APPOINTMENT_TYPES[0], notes: '',
};

const LegacySaleForm = ({ initial, clients, onSave, onClose }) => {
  const [form, setForm] = useState({ ...emptySale, ...initial });
  const [clientSearch, setClientSearch] = useState(initial?.clientName || '');
  const [showDropdown, setShowDropdown] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const filteredClients = clients
    .filter((c) =>
      `${c.firstName} ${c.lastName} ${c.clientId}`
        .toLowerCase()
        .includes(clientSearch.toLowerCase())
    )
    .slice(0, 8);

  const selectClient = (c) => {
    setForm((f) => ({ ...f, clientId: c.clientId, clientName: `${c.firstName} ${c.lastName}` }));
    setClientSearch(`${c.firstName} ${c.lastName}`);
    setShowDropdown(false);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!form.clientName || !form.amount || !form.date) {
      alert('Please fill in Patient, Amount and Date.');
      return;
    }
    onSave(form);
  };

  return (
    <form onSubmit={handleSubmit}>
      <div className="form-group" style={{ position: 'relative' }}>
        <label>Patient *</label>
        <input
          className="form-control"
          placeholder="Type patient name..."
          value={clientSearch}
          onChange={(e) => {
            setClientSearch(e.target.value);
            setShowDropdown(true);
            set('clientName', e.target.value);
          }}
          onFocus={() => setShowDropdown(true)}
          autoComplete="off"
          required
        />
        {showDropdown && clientSearch && filteredClients.length > 0 && (
          <div className="client-dropdown">
            {filteredClients.map((c) => (
              <div key={c.id} className="client-dropdown-item" onMouseDown={() => selectClient(c)}>
                <div className="cdi-avatar">{c.firstName[0]}{c.lastName[0]}</div>
                <div>
                  <div className="cdi-name">{c.firstName} {c.lastName}</div>
                  <div className="cdi-meta">{c.clientId}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="form-row">
        <div className="form-group">
          <label>Date *</label>
          <input className="form-control" type="date" value={form.date}
            onChange={(e) => set('date', e.target.value)} required />
        </div>
        <div className="form-group">
          <label>Amount (LKR) *</label>
          <input className="form-control" type="number" min="0" value={form.amount}
            onChange={(e) => set('amount', e.target.value)} required />
        </div>
      </div>

      <div className="form-group">
        <label>Session Type</label>
        <select className="form-control" value={form.sessionType}
          onChange={(e) => set('sessionType', e.target.value)}>
          {APPOINTMENT_TYPES.map((t) => <option key={t}>{t}</option>)}
        </select>
      </div>

      <div className="form-group">
        <label>Notes</label>
        <textarea className="form-control" rows={3} value={form.notes}
          onChange={(e) => set('notes', e.target.value)} />
      </div>

      <div className="modal-footer">
        <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
        <button type="submit" className="btn btn-primary">
          <CheckCircle size={14} /> Save Record
        </button>
      </div>
    </form>
  );
};

const SALE_FILTERS = [
  { key: 'today', label: 'Today' },
  { key: 'week', label: 'This Week' },
  { key: 'month', label: 'This Month' },
  { key: 'all', label: 'All Time' },
  { key: 'custom', label: 'Pick Date' },
];

const Sales = () => {
  const {
    clients, appointments, sales, hospitals, sessionPayments,
    addAppointment, updateSale, deleteSale,
    saveSessionPayment, deleteSessionPayments,
    getPaymentsForAppointment, getSettingsForHospital,
  } = useApp();

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [hospitalFilter, setHospitalFilter] = useState('all');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [modal, setModal] = useState(null);
  const [selectedRow, setSelectedRow] = useState(null);
  const [selectedSale, setSelectedSale] = useState(null);

  const safeHospitals = Array.isArray(hospitals) ? hospitals : [];
  const hospitalName = (id) => safeHospitals.find((h) => h.id === id)?.name || 'Unassigned';

  const rows = useMemo(
    () => sessionPaymentRows(sessionPayments, appointments),
    [sessionPayments, appointments]
  );

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((row) => {
      if (hospitalFilter !== 'all' && row.hospitalId !== hospitalFilter) return false;
      if (!inDateRange(row.date, filter, customStart, customEnd)) return false;
      if (!q) return true;
      return [
        row.appointment.clientName,
        row.appointment.clientId,
        row.appointment.appointmentId,
        hospitalName(row.hospitalId),
      ].filter(Boolean).join(' ').toLowerCase().includes(q);
    });
  }, [rows, hospitalFilter, filter, customStart, customEnd, search, safeHospitals]); // eslint-disable-line react-hooks/exhaustive-deps

  const totals = filteredRows.reduce((acc, row) => {
    acc.hospital += Number(row.hospital?.amount) || 0;
    acc.personal += Number(row.personal?.amount) || 0;
    acc.paid += row.paid;
    acc.pending += row.pending;
    return acc;
  }, { hospital: 0, personal: 0, paid: 0, pending: 0 });

  const handleSavePayment = async (data) => {
    try {
      let apt = data.appointmentId === '__new__'
        ? null
        : appointments.find((a) => a.id === data.appointmentId);

      if (!apt) {
        apt = await addAppointment({
          clientId: data.client.clientId,
          clientName: `${data.client.firstName} ${data.client.lastName}`.trim(),
          therapist: 'Nihara',
          date: data.newSession.date,
          time: data.newSession.time,
          duration: 60,
          type: data.newSession.type,
          status: 'Pending',
          fee: 0,
          paid: false,
          notes: 'Created from Sales & Payments',
          hospitalId: data.newSession.hospitalId,
        });
      }

      await saveSessionPayment({
        appointment: apt,
        hospitalAmount: data.hospitalAmount,
        personalAmount: data.personalAmount,
        hospitalStatus: data.hospitalStatus,
        personalStatus: data.personalStatus,
        paymentDate: data.paymentDate,
        paymentMethod: data.paymentMethod,
        notes: data.notes,
        markCompleted: data.markCompleted,
      });

      setModal(null);
      setSelectedRow(null);
    } catch {
      // Context already showed the error toast.
    }
  };

  const openEditPayment = (row) => {
    setSelectedRow(row);
    setModal('payment-edit');
  };

  return (
    <PageWrapper>
      <div>
        <div className="page-header">
          <div>
            <h1>Sales &amp; Payments</h1>
            <p>
              Record the hospital fee and your fee separately for each session ·
              All amounts in LKR
            </p>
          </div>
          <button className="btn btn-primary" onClick={() => setModal('payment-add')}>
            <Plus size={15} /> Record Payment
          </button>
        </div>

        {/* Summary */}
        <div className="sales-summary">
          <div className="summary-card">
            <div className="summary-label">Hospital Fees</div>
            <div className="summary-value">{formatCurrency(totals.hospital)}</div>
          </div>
          <div className="summary-card">
            <div className="summary-label">My Fees</div>
            <div className="summary-value">{formatCurrency(totals.personal)}</div>
          </div>
          <div className="summary-card">
            <div className="summary-label">Collected</div>
            <div className="summary-value">{formatCurrency(totals.paid)}</div>
          </div>
          <div className="summary-card">
            <div className="summary-label">Outstanding</div>
            <div className="summary-value">{formatCurrency(totals.pending)}</div>
          </div>
        </div>

        {/* Filters */}
        <div className="card" style={{ marginBottom: 16 }}>
          <div className="filter-bar" style={{ flexWrap: 'wrap', gap: 10 }}>
            <div className="search-bar">
              <Search size={15} color="var(--gray-400)" />
              <input
                placeholder="Search by patient, Client ID, appointment, hospital..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <select
              className="form-control"
              style={{ width: 'auto', minWidth: 170 }}
              value={hospitalFilter}
              onChange={(e) => setHospitalFilter(e.target.value)}
            >
              <option value="all">All Hospitals</option>
              {safeHospitals.map((h) => (
                <option key={h.id} value={h.id}>{h.name}</option>
              ))}
            </select>

            <div className="filter-tabs">
              {SALE_FILTERS.map((f) => (
                <button
                  key={f.key}
                  className={`filter-tab${filter === f.key ? ' active' : ''}`}
                  onClick={() => setFilter(f.key)}
                >
                  {f.key === 'custom' && <CalendarRange size={12} />} {f.label}
                </button>
              ))}
            </div>

            {filter === 'custom' && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <input type="date" className="form-control" style={{ width: 150 }}
                  value={customStart} onChange={(e) => setCustomStart(e.target.value)} />
                <span style={{ color: 'var(--gray-400)', fontSize: 12 }}>to</span>
                <input type="date" className="form-control" style={{ width: 150 }}
                  value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} />
              </div>
            )}
          </div>
        </div>

        {/* Session payments */}
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <span style={{ fontSize: 13, color: 'var(--gray-500)' }}>
              Showing {filteredRows.length} paid session{filteredRows.length !== 1 ? 's' : ''}
            </span>
            <div className="total-row">
              <TrendingUp size={15} />
              Total: <strong>{formatCurrency(totals.hospital + totals.personal)}</strong>
            </div>
          </div>

          <div className="table-container">
            {filteredRows.length === 0 ? (
              <div className="empty-state">
                <Receipt />
                <p>No session payments found</p>
                <small>Record a payment with separate hospital and personal fees.</small>
              </div>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Patient</th>
                    <th>Session</th>
                    <th>Hospital</th>
                    <th>Session #</th>
                    <th>Hospital Fee</th>
                    <th>My Fee</th>
                    <th>Total</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRows.map((row) => (
                    <tr key={row.appointment.id}>
                      <td>
                        <div className="name-cell">
                          <div className="name-avatar">
                            {(row.appointment.clientName || '?')
                              .split(' ')
                              .map((w) => w[0])
                              .join('')
                              .slice(0, 2)}
                          </div>
                          <div>
                            <div style={{ fontWeight: 600 }}>{row.appointment.clientName}</div>
                            <div style={{ fontSize: 11, color: 'var(--gray-400)' }}>
                              {row.appointment.clientId}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{row.appointment.appointmentId}</div>
                        <div style={{ fontSize: 11, color: 'var(--gray-400)' }}>
                          {formatDate(row.appointment.date)}
                        </div>
                      </td>
                      <td>{hospitalName(row.hospitalId)}</td>
                      <td>
                        {row.appointment.sessionNumber
                          ? `#${row.appointment.sessionNumber}`
                          : '—'}
                      </td>
                      <td>
                        {row.hospital ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                            <span className="amount-badge">{formatCurrency(row.hospital.amount)}</span>
                            <PaymentBadge status={row.hospital.status} />
                          </div>
                        ) : '—'}
                      </td>
                      <td>
                        {row.personal ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                            <span className="amount-badge">{formatCurrency(row.personal.amount)}</span>
                            <PaymentBadge status={row.personal.status} />
                          </div>
                        ) : '—'}
                      </td>
                      <td style={{ fontWeight: 700 }}>{formatCurrency(row.total)}</td>
                      <td>
                        <div className="action-btns">
                          <button className="btn-icon" title="Edit payment"
                            onClick={() => openEditPayment(row)}>
                            <Edit2 size={15} />
                          </button>
                          <button className="btn-icon" title="Delete payment"
                            style={{ color: 'var(--red)' }}
                            onClick={() => { setSelectedRow(row); setModal('payment-delete'); }}>
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Legacy ledger */}
        {sales.length > 0 && (
          <details className="card" style={{ marginTop: 16 }}>
            <summary style={{ cursor: 'pointer', fontWeight: 700, color: 'var(--text-main)' }}>
              Legacy single-amount payment records ({sales.length})
            </summary>
            <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: '8px 0 12px' }}>
              These old records are kept for history. New payments use the separate
              hospital fee / my fee form above.
            </p>
            <div className="table-container">
              <table>
                <thead>
                  <tr>
                    <th>Sale ID</th>
                    <th>Patient</th>
                    <th>Date</th>
                    <th>Session Type</th>
                    <th>Notes</th>
                    <th>Amount</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {[...sales]
                    .sort((a, b) => b.date.localeCompare(a.date))
                    .map((s) => (
                      <tr key={s.id}>
                        <td><span className="client-id-badge">{s.saleId}</span></td>
                        <td>{s.clientName}</td>
                        <td>{formatDate(s.date)}</td>
                        <td>{s.sessionType}</td>
                        <td style={{ maxWidth: 180, color: 'var(--gray-500)' }}>{s.notes || '—'}</td>
                        <td><span className="amount-badge">{formatCurrency(s.amount)}</span></td>
                        <td>
                          <div className="action-btns">
                            <button className="btn-icon" title="Edit"
                              onClick={() => { setSelectedSale(s); setModal('legacy-edit'); }}>
                              <Edit2 size={15} />
                            </button>
                            <button className="btn-icon" title="Delete"
                              style={{ color: 'var(--red)' }}
                              onClick={() => { setSelectedSale(s); setModal('legacy-delete'); }}>
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </details>
        )}

        {/* Add payment */}
        {modal === 'payment-add' && (
          <Modal title="Record Session Payment" onClose={() => setModal(null)} size="modal-lg">
            <PaymentForm
              initial={{}}
              clients={clients}
              appointments={appointments}
              hospitals={safeHospitals}
              getPaymentsForAppointment={getPaymentsForAppointment}
              getSettingsForHospital={getSettingsForHospital}
              onSave={handleSavePayment}
              onClose={() => setModal(null)}
              isEdit={false}
            />
          </Modal>
        )}

        {/* Edit payment */}
        {modal === 'payment-edit' && selectedRow && (
          <Modal title="Edit Session Payment" onClose={() => setModal(null)} size="modal-lg">
            <PaymentForm
              initial={{
                client: clients.find((c) => c.clientId === selectedRow.appointment.clientId) || null,
                appointment: selectedRow.appointment,
                hospitalPayment: selectedRow.hospital,
                personalPayment: selectedRow.personal,
              }}
              clients={clients}
              appointments={appointments}
              hospitals={safeHospitals}
              getPaymentsForAppointment={getPaymentsForAppointment}
              getSettingsForHospital={getSettingsForHospital}
              onSave={handleSavePayment}
              onClose={() => setModal(null)}
              isEdit
            />
          </Modal>
        )}

        {/* Delete payment */}
        {modal === 'payment-delete' && selectedRow && (
          <ConfirmDialog
            title="Delete Session Payment"
            message={`Delete the hospital fee and my fee for ${selectedRow.appointment.clientName} (${selectedRow.appointment.appointmentId})? This cannot be undone.`}
            danger
            onConfirm={async () => {
              try {
                await deleteSessionPayments(selectedRow.appointment.id);
                setModal(null);
                setSelectedRow(null);
              } catch {
                // Context already showed the error toast.
              }
            }}
            onCancel={() => setModal(null)}
          />
        )}

        {/* Legacy edit */}
        {modal === 'legacy-edit' && selectedSale && (
          <Modal title="Edit Legacy Payment Record" onClose={() => setModal(null)} size="modal-lg">
            <LegacySaleForm
              clients={clients}
              initial={selectedSale}
              onSave={async (d) => {
                try {
                  await updateSale(selectedSale.id, d);
                  setModal(null);
                } catch {
                  // Context already showed the error toast.
                }
              }}
              onClose={() => setModal(null)}
            />
          </Modal>
        )}

        {/* Legacy delete */}
        {modal === 'legacy-delete' && selectedSale && (
          <ConfirmDialog
            title="Delete Legacy Payment"
            message={`Delete payment ${selectedSale.saleId} of ${formatCurrency(selectedSale.amount)} for ${selectedSale.clientName}?`}
            danger
            onConfirm={async () => {
              try {
                await deleteSale(selectedSale.id);
                setModal(null);
              } catch {
                // Context already showed the error toast.
              }
            }}
            onCancel={() => setModal(null)}
          />
        )}
      </div>
    </PageWrapper>
  );
};

export default Sales;
