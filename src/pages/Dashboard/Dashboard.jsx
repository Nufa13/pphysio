import React, { useMemo, useState } from 'react';
import PageWrapper from '../../components/UI/PageWrapper';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { formatCurrency, formatDate, formatTime } from '../../utils/format';
import { summarisePayments, summarisePaymentsByHospital, sessionPaymentRows } from '../../utils/payments';
import {
  Users, CalendarDays, CheckCircle, Clock,
  DollarSign, AlertCircle, ArrowRight, TrendingUp,
  CalendarRange, Building2,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import './Dashboard.css';

const REVENUE_FILTERS = [
  { key: 'today', label: 'Today' },
  { key: 'week', label: 'This Week' },
  { key: 'month', label: 'This Month' },
  { key: 'all', label: 'All Time' },
  { key: 'custom', label: 'Pick Date' },
];

const StatCard = ({ label, value, icon: Icon, color, sub, onClick }) => (
  <div className={`stat-card stat-${color}`} onClick={onClick} style={onClick ? { cursor: 'pointer' } : {}}>
    <div className="stat-icon"><Icon size={22} /></div>
    <div className="stat-info">
      <div className="stat-value">{value}</div>
      <div className="stat-label">{label}</div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  </div>
);

const PAYMENT_BADGE = {
  Paid: 'badge-green',
  Pending: 'badge-orange',
  Partial: 'badge-blue',
};

const PaymentBadge = ({ status }) => (
  <span className={`badge ${PAYMENT_BADGE[status] || 'badge-blue'}`}>{status}</span>
);

const Dashboard = () => {
  const { appointments, clients, sales, hospitals, sessionPayments } = useApp();
  const { user } = useAuth();
  const navigate = useNavigate();

  // Show the logged-in staff member's name (e.g. "Saathir") instead of "Admin".
  const displayName = useMemo(() => {
    if ((user?.email || '').toLowerCase() === 'mohammrdsaathir@gmail.com') {
      return 'Saathir';
    }
    const firstName = (user?.name || '').trim().split(/\s+/)[0];
    return firstName || 'Admin';
  }, [user]);

  const [revenueFilter, setRevenueFilter] = useState('all');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [hospitalFilter, setHospitalFilter] = useState('all');

  const safeHospitals = Array.isArray(hospitals) ? hospitals : [];

  const filteredAppointments = useMemo(
    () => appointments.filter((a) => hospitalFilter === 'all' || a.hospitalId === hospitalFilter),
    [appointments, hospitalFilter]
  );

  const filteredClients = useMemo(
    () => clients.filter((c) => hospitalFilter === 'all' || c.registrationHospitalId === hospitalFilter),
    [clients, hospitalFilter]
  );

  const summary = useMemo(
    () => summarisePayments(sessionPayments, appointments, {
      hospitalId: hospitalFilter,
      range: revenueFilter,
      customStart,
      customEnd,
    }),
    [sessionPayments, appointments, hospitalFilter, revenueFilter, customStart, customEnd]
  );

  const allTimeSummary = useMemo(
    () => summarisePayments(sessionPayments, appointments, {
      hospitalId: hospitalFilter,
      range: 'all',
    }),
    [sessionPayments, appointments, hospitalFilter]
  );

  // All hospitals always listed separately (All / JMH / Lifeline).
  const hospitalBreakdown = useMemo(
    () => summarisePaymentsByHospital(
      sessionPayments,
      appointments,
      safeHospitals,
      clients,
      { hospitalId: 'all', range: revenueFilter, customStart, customEnd }
    ),
    [sessionPayments, appointments, safeHospitals, clients, revenueFilter, customStart, customEnd]
  );

  const recentPaymentRows = useMemo(
    () => sessionPaymentRows(sessionPayments, appointments).slice(0, 6),
    [sessionPayments, appointments]
  );

  const legacySalesTotal = sales.reduce((sum, s) => sum + Number(s.amount || 0), 0);

  // Revenue label
  const revLabel = {
    today: "Today's Payments", week: 'This Week', month: 'This Month',
    all: 'All Time', custom: 'Custom Range',
  }[revenueFilter];

  // Upcoming appointments
  const today = new Date().toISOString().split('T')[0];
  const upcoming = filteredAppointments
    .filter((a) => a.date >= today && (a.status === 'Confirmed' || a.status === 'Pending'))
    .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time))
    .slice(0, 6);

  // Recent session payments are computed from session_payments above.

  const statusColor = {
    Confirmed: 'badge-teal', Completed: 'badge-green',
    Pending: 'badge-orange', Cancelled: 'badge-red',
  };

  const completedSessions = filteredAppointments.filter((a) => a.status === 'Completed').length;
  const todayAppointments = filteredAppointments.filter((a) => a.date === today).length;

  return (
    <PageWrapper>
    <div className="dashboard">
      {/* Welcome Banner */}
      <div className="dash-welcome">
        <div>
          <h1>Welcome back, {displayName} 👋</h1>
          <p>People's Physio — {new Date().toLocaleDateString('en-LK', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })}</p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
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
          <button className="btn btn-gold" onClick={() => navigate('/clients')}>
            <Users size={15} /> Register Client
          </button>
          <button className="btn btn-primary" onClick={() => navigate('/appointments')}>
            <CalendarDays size={15} /> New Appointment
          </button>
        </div>
      </div>

      {/* ── Split Payments Section ── */}
      <div className="card revenue-section">
        <div className="revenue-header">
          <div>
            <h2 className="revenue-title">
              <TrendingUp size={18} /> Payments — {revLabel}
            </h2>
            <div className="split-revenue-amounts">
              <div>
                <span>Hospital Charges Collected</span>
                <strong>{formatCurrency(summary.hospitalCollected)}</strong>
              </div>
              <div>
                <span>My Personal Income</span>
                <strong>{formatCurrency(summary.personalCollected)}</strong>
              </div>
            </div>
            <div className="revenue-amount-note">
              Total collected {formatCurrency(summary.totalCollected)} ·
              Outstanding {formatCurrency(summary.totalOutstanding)}
            </div>
            <div className="revenue-amount-note" style={{ marginTop: 2 }}>
              Every payment added from <strong>Sales &amp; Payments</strong> appears here
              automatically, split into hospital and personal amounts.
            </div>
          </div>

          {/* Filter tabs */}
          <div className="rev-filter-wrap">
            <div className="rev-filter-tabs">
              {REVENUE_FILTERS.map(f => (
                <button
                  key={f.key}
                  className={`rev-tab${revenueFilter === f.key ? ' active' : ''}`}
                  onClick={() => setRevenueFilter(f.key)}
                >
                  {f.key === 'custom' && <CalendarRange size={12} />} {f.label}
                </button>
              ))}
            </div>
            {revenueFilter === 'custom' && (
              <div className="custom-date-row">
                <input type="date" className="form-control" value={customStart}
                  onChange={e => setCustomStart(e.target.value)} />
                <span>to</span>
                <input type="date" className="form-control" value={customEnd}
                  onChange={e => setCustomEnd(e.target.value)} />
              </div>
            )}
          </div>
        </div>

        {/* Split mini-stats */}
        <div className="revenue-mini-stats">
          <div className="rev-mini">
            <span>Hospital Outstanding</span>
            <strong>{formatCurrency(summary.hospitalOutstanding)}</strong>
          </div>
          <div className="rev-mini">
            <span>My Outstanding</span>
            <strong>{formatCurrency(summary.personalOutstanding)}</strong>
          </div>
          <div className="rev-mini">
            <span>Hospital Total</span>
            <strong>{formatCurrency(summary.hospitalTotal)}</strong>
          </div>
          <div className="rev-mini">
            <span>My Total</span>
            <strong>{formatCurrency(summary.personalTotal)}</strong>
          </div>
          <div className="rev-mini">
            <span>Session Payments</span>
            <strong>{summary.recordCount} records</strong>
          </div>
        </div>
      </div>

      {/* ── Hospital-wise breakdown ── */}
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="dash-card-header">
          <h2>Hospital-wise Payments — {revLabel}</h2>
          <span style={{ fontSize: 12, color: 'var(--gray-500)' }}>
            Registered patients are all-time · payments follow the selected dates
          </span>
        </div>
        <div className="table-container">
          <table>
            <thead>
              <tr>
                <th>Hospital</th>
                <th>Registered Patients</th>
                <th>Completed Sessions</th>
                <th>Hospital Charges</th>
                <th>My Payment</th>
                <th>Outstanding</th>
              </tr>
            </thead>
            <tbody>
              {hospitalBreakdown.rows.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                    No hospitals found. Run the migration SQL to create them.
                  </td>
                </tr>
              ) : hospitalBreakdown.rows.map((row) => (
                <tr
                  key={row.id}
                  className={hospitalFilter === row.id ? 'dash-row-active' : ''}
                >
                  <td style={{ fontWeight: 700 }}>{row.name}</td>
                  <td>{row.registered}</td>
                  <td>{row.completed}</td>
                  <td style={{ color: 'var(--teal)', fontWeight: 700 }}>
                    {formatCurrency(row.hospitalCollected)}
                    {row.hospitalPending > 0 && (
                      <div style={{ fontSize: 11, fontWeight: 500, color: 'var(--orange)' }}>
                        Pending {formatCurrency(row.hospitalPending)}
                      </div>
                    )}
                  </td>
                  <td style={{ color: 'var(--gold, #C9A227)', fontWeight: 700 }}>
                    {formatCurrency(row.personalCollected)}
                    {row.personalPending > 0 && (
                      <div style={{ fontSize: 11, fontWeight: 500, color: 'var(--orange)' }}>
                        Pending {formatCurrency(row.personalPending)}
                      </div>
                    )}
                  </td>
                  <td style={{ color: 'var(--orange)', fontWeight: 600 }}>
                    {formatCurrency(row.totalPending)}
                  </td>
                </tr>
              ))}
              <tr className="dash-row-total">
                <td>All Hospitals</td>
                <td>{hospitalBreakdown.totals.registered}</td>
                <td>{hospitalBreakdown.totals.completed}</td>
                <td>{formatCurrency(hospitalBreakdown.totals.hospitalCollected)}</td>
                <td>{formatCurrency(hospitalBreakdown.totals.personalCollected)}</td>
                <td>{formatCurrency(hospitalBreakdown.totals.totalPending)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* ── Stats Cards ── */}
      <div className="stats-grid">
        <StatCard
          label="Total Clients"
          value={filteredClients.length}
          icon={Users}
          color="teal"
          sub={`${filteredClients.filter(c => c.status === 'Active').length} active`}
          onClick={() => navigate('/clients')}
        />
        <StatCard
          label="Total Appointments"
          value={filteredAppointments.length}
          icon={CalendarDays}
          color="blue"
          sub={`${todayAppointments} today`}
          onClick={() => navigate('/appointments')}
        />
        <StatCard
          label="Hospital Charges"
          value={formatCurrency(allTimeSummary.hospitalCollected)}
          icon={Building2}
          color="green"
          sub="Collected (all time)"
          onClick={() => navigate('/reports')}
        />
        <StatCard
          label="My Personal Income"
          value={formatCurrency(allTimeSummary.personalCollected)}
          icon={DollarSign}
          color="gold"
          sub="Collected (all time)"
          onClick={() => navigate('/reports')}
        />
        <StatCard
          label="Outstanding Payments"
          value={formatCurrency(allTimeSummary.totalOutstanding)}
          icon={AlertCircle}
          color="orange"
          sub="Hospital + personal pending"
        />
        <StatCard
          label="Completed Sessions"
          value={completedSessions}
          icon={CheckCircle}
          color="emerald"
          sub="Finished appointments"
        />
        <StatCard
          label="Today's Bookings"
          value={todayAppointments}
          icon={Clock}
          color="teal"
          sub="Scheduled today"
          onClick={() => navigate('/schedule')}
        />
      </div>

      {/* ── Middle Row ── */}
      <div className="dash-row">
        {/* Upcoming Appointments */}
        <div className="card dash-card-wide">
          <div className="dash-card-header">
            <h2>Upcoming Appointments</h2>
            <button className="btn btn-outline btn-sm" onClick={() => navigate('/appointments')}>
              View All <ArrowRight size={13} />
            </button>
          </div>
          {upcoming.length === 0 ? (
            <div className="empty-state"><CalendarDays /><p>No upcoming appointments</p></div>
          ) : (
            <div className="apt-list">
              {upcoming.map(a => (
                <div key={a.id} className="apt-row">
                  <div className="apt-date-box">
                    <span className="apt-day">{new Date(a.date).toLocaleDateString('en-LK', { day: '2-digit' })}</span>
                    <span className="apt-mon">{new Date(a.date).toLocaleDateString('en-LK', { month: 'short' })}</span>
                  </div>
                  <div className="apt-info">
                    <span className="apt-client">{a.clientName}</span>
                    <span className="apt-meta">
                      {a.type} · {formatTime(a.time)} · {a.therapist}
                      {' · '}
                      {safeHospitals.find(h => h.id === a.hospitalId)?.name || 'No hospital'}
                    </span>
                  </div>
                  <span className={`badge ${statusColor[a.status] || 'badge-blue'}`}>{a.status}</span>
                  <span className="apt-fee">{formatCurrency(a.fee)}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right column */}
        <div className="dash-card-narrow" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Recent session payments (hospital + personal per session) */}
          <div className="card">
            <div className="dash-card-header">
              <h2>Recent Session Payments</h2>
              <button className="btn btn-outline btn-sm" onClick={() => navigate('/sales')}>
                All <ArrowRight size={13} />
              </button>
            </div>
            {recentPaymentRows.length === 0 ? (
              <p style={{ color: 'var(--gray-400)', fontSize: 13 }}>
                No session payments recorded yet.
              </p>
            ) : (
              <div className="recent-sales-list">
                {recentPaymentRows.map((row) => (
                  <div key={row.appointment.id} className="rs-row">
                    <div className="rs-avatar">
                      {(row.appointment.clientName || '?').split(' ').map((w) => w[0]).join('').slice(0, 2)}
                    </div>
                    <div className="rs-info">
                      <span className="rs-name">{row.appointment.clientName}</span>
                      <span className="rs-date">
                        {formatDate(row.appointment.date)} · {formatCurrency(row.total)}
                      </span>
                      <span className="rs-date">
                        Hospital {formatCurrency(row.hospital?.amount || 0)} · My{' '}
                        {formatCurrency(row.personal?.amount || 0)}
                      </span>
                    </div>
                    <PaymentBadge
                      status={
                        row.pending === 0
                          ? 'Paid'
                          : row.paid === 0
                            ? 'Pending'
                            : 'Partial'
                      }
                    />
                  </div>
                ))}
              </div>
            )}
            {sales.length > 0 && (
              <div className="revenue-amount-note" style={{ marginTop: 10 }}>
                Legacy ledger: {formatCurrency(legacySalesTotal)} ({sales.length} old
                records, shown separately).
              </div>
            )}
          </div>

          {/* Appointment status */}
          <div className="card">
            <div className="dash-card-header"><h2>Appointment Status</h2></div>
            <div className="status-breakdown">
              {[
                { label: 'Confirmed', count: filteredAppointments.filter(a => a.status === 'Confirmed').length, cls: 'badge-teal' },
                { label: 'Completed', count: completedSessions, cls: 'badge-green' },
                { label: 'Pending', count: filteredAppointments.filter(a => a.status === 'Pending').length, cls: 'badge-orange' },
                { label: 'Cancelled', count: filteredAppointments.filter(a => a.status === 'Cancelled').length, cls: 'badge-red' },
              ].map(s => (
                <div key={s.label} className="status-row">
                  <span className={`badge ${s.cls}`}>{s.label}</span>
                  <div className="status-bar-wrap">
                    <div className="status-bar"
                      style={{ width: `${filteredAppointments.length ? (s.count / filteredAppointments.length) * 100 : 0}%` }} />
                  </div>
                  <span className="status-count">{s.count}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
    </PageWrapper>
  );
};

export default Dashboard;
