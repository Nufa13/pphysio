import React, { useMemo, useState } from 'react';
import PageWrapper from '../../components/UI/PageWrapper';
import { useApp } from '../../context/AppContext';
import { useTheme } from '../../context/ThemeContext';
import { formatCurrency } from '../../utils/format';
import { summarisePayments, summarisePaymentsByHospital, inDateRange } from '../../utils/payments';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, PieChart, Pie, Cell, Legend,
} from 'recharts';
import { CalendarRange, Building2, TrendingUp, Users, AlertCircle } from 'lucide-react';

const COLORS = ['#1A6B72', '#10B981', '#F59E0B', '#EF4444', '#6B7280', '#6366F1'];

const RANGE_FILTERS = [
  { key: 'today', label: 'Today' },
  { key: 'week', label: 'This Week' },
  { key: 'month', label: 'This Month' },
  { key: 'all', label: 'All Time' },
  { key: 'custom', label: 'Date Range' },
];

const Reports = () => {
  const { appointments, clients, hospitals, sessionPayments } = useApp();
  const { theme } = useTheme();

  const [hospitalFilter, setHospitalFilter] = useState('all');
  const [range, setRange] = useState('all');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  const isDark = theme === 'dark';
  const gridColor = isDark ? '#334155' : '#E2E8F0';
  const textColor = isDark ? '#94A3B8' : '#64748B';

  const safeHospitals = Array.isArray(hospitals) ? hospitals : [];
  const safeAppointments = Array.isArray(appointments) ? appointments : [];
  const safeClients = Array.isArray(clients) ? clients : [];
  const safePayments = Array.isArray(sessionPayments) ? sessionPayments : [];

  const hospitalMatch = (hospitalId) => hospitalFilter === 'all' || hospitalId === hospitalFilter;

  const filteredClients = useMemo(
    () => safeClients.filter((c) => hospitalMatch(c.registrationHospitalId)),
    [safeClients, hospitalFilter]
  );

  const filteredAppointments = useMemo(
    () => safeAppointments.filter(
      (a) => hospitalMatch(a.hospitalId) && inDateRange(a.date, range, customStart, customEnd)
    ),
    [safeAppointments, hospitalFilter, range, customStart, customEnd]
  );

  const summary = useMemo(
    () => summarisePayments(safePayments, safeAppointments, {
      hospitalId: hospitalFilter,
      range,
      customStart,
      customEnd,
    }),
    [safePayments, safeAppointments, hospitalFilter, range, customStart, customEnd]
  );

  const completedSessions = filteredAppointments.filter((a) => a.status === 'Completed').length;

  // Appointments by type (filtered)
  const typeData = useMemo(() => {
    const byType = {};
    filteredAppointments.forEach((a) => { byType[a.type] = (byType[a.type] || 0) + 1; });
    return Object.entries(byType).map(([name, value]) => ({ name, value }));
  }, [filteredAppointments]);

  // Hospital distribution (filtered)
  const hospitalPie = useMemo(() => {
    const byHospital = {};
    filteredAppointments.forEach((a) => {
      const name = safeHospitals.find((h) => h.id === a.hospitalId)?.name || 'Unassigned';
      byHospital[name] = (byHospital[name] || 0) + 1;
    });
    return Object.entries(byHospital).map(([name, value]) => ({ name, value }));
  }, [filteredAppointments, safeHospitals]);

  // Monthly split income — one row per payment, so no double counting.
  const monthlyData = useMemo(() => {
    const aptById = new Map(safeAppointments.map((a) => [a.id, a]));
    const months = {};

    safePayments.forEach((p) => {
      const apt = aptById.get(p.appointmentId);
      if (!apt) return;
      if (!hospitalMatch(p.hospitalId || apt.hospitalId)) return;

      const effectiveDate = p.paymentDate || apt.date || '';
      if (!inDateRange(effectiveDate, range, customStart, customEnd)) return;

      const key = effectiveDate.slice(0, 7);
      if (!key) return;

      months[key] = months[key] || { month: key, hospital: 0, personal: 0 };
      const amount = Number(p.amount) || 0;
      if (p.status !== 'Paid') return;

      if (p.kind === 'hospital') months[key].hospital += amount;
      else if (p.kind === 'personal') months[key].personal += amount;
    });

    return Object.values(months)
      .sort((a, b) => a.month.localeCompare(b.month))
      .slice(-6)
      .map((row) => ({
        ...row,
        label: new Date(`${row.month}-01`).toLocaleDateString('en-LK', { month: 'short', year: '2-digit' }),
      }));
  }, [safePayments, safeAppointments, hospitalFilter, range, customStart, customEnd]);

  // Daily patient count (last 14 days, filtered by hospital)
  const dailyData = useMemo(() => {
    const days = [];
    const counts = {};
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    for (let i = 13; i >= 0; i -= 1) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const key = d.toISOString().split('T')[0];
      days.push(key);
      counts[key] = 0;
    }

    filteredAppointments.forEach((a) => {
      if (counts[a.date] !== undefined) counts[a.date] += 1;
    });

    return days.map((key) => ({
      day: new Date(key).toLocaleDateString('en-LK', { day: '2-digit', month: 'short' }),
      patients: counts[key],
    }));
  }, [filteredAppointments]);

  // Date-wise payment report — one row per date, hospital and personal kept apart.
  const dailyPaymentRows = useMemo(() => {
    const aptById = new Map(safeAppointments.map((a) => [a.id, a]));
    const byDate = {};

    safePayments.forEach((p) => {
      const apt = aptById.get(p.appointmentId);
      if (!apt) return;
      if (!hospitalMatch(p.hospitalId || apt.hospitalId)) return;

      const date = p.paymentDate || apt.date;
      if (!inDateRange(date, range, customStart, customEnd)) return;

      byDate[date] = byDate[date] || {
        date,
        hospitalCollected: 0,
        personalCollected: 0,
        hospitalPending: 0,
        personalPending: 0,
      };

      const amount = Number(p.amount) || 0;
      if (p.kind === 'hospital') {
        if (p.status === 'Paid') byDate[date].hospitalCollected += amount;
        else byDate[date].hospitalPending += amount;
      } else if (p.kind === 'personal') {
        if (p.status === 'Paid') byDate[date].personalCollected += amount;
        else byDate[date].personalPending += amount;
      }
    });

    return Object.values(byDate)
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 31);
  }, [safePayments, safeAppointments, hospitalFilter, range, customStart, customEnd]);

  // Monthly patient count (last 6 months, filtered).
  const monthlyPatientData = useMemo(() => {
    const byMonth = {};
    filteredAppointments.forEach((a) => {
      const key = (a.date || '').slice(0, 7);
      if (!key) return;
      byMonth[key] = (byMonth[key] || 0) + 1;
    });

    return Object.entries(byMonth)
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-6)
      .map(([month, count]) => ({
        month: new Date(`${month}-01`).toLocaleDateString('en-LK', {
          month: 'short', year: '2-digit',
        }),
        patients: count,
      }));
  }, [filteredAppointments]);

  const hospitalBreakdown = useMemo(
    () => summarisePaymentsByHospital(
      safePayments,
      safeAppointments,
      safeHospitals,
      safeClients,
      { hospitalId: hospitalFilter, range, customStart, customEnd }
    ),
    [safePayments, safeAppointments, safeHospitals, safeClients, hospitalFilter, range, customStart, customEnd]
  );

  const hospitalRows = hospitalBreakdown.rows;

  const tooltipStyle = {
    backgroundColor: isDark ? '#1E293B' : '#FFFFFF',
    borderColor: isDark ? '#334155' : '#E2E8F0',
    color: isDark ? '#F8FAFC' : '#0F172A',
    borderRadius: 8,
  };

  return (
    <PageWrapper>
    <div>
      <div className="page-header">
        <div>
          <h1>Reports &amp; Analytics</h1>
          <p>Hospital-wise patients, sessions and separated payments</p>
        </div>
      </div>

      {/* Filters */}
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="filter-bar" style={{ flexWrap: 'wrap', gap: 10 }}>
          <select
            className="form-control"
            style={{ width: 'auto', minWidth: 180 }}
            value={hospitalFilter}
            onChange={(e) => setHospitalFilter(e.target.value)}
          >
            <option value="all">All Hospitals</option>
            {safeHospitals.map((h) => (
              <option key={h.id} value={h.id}>{h.name}</option>
            ))}
          </select>

          <div className="filter-tabs">
            {RANGE_FILTERS.map((f) => (
              <button
                key={f.key}
                className={`filter-tab${range === f.key ? ' active' : ''}`}
                onClick={() => setRange(f.key)}
              >
                {f.key === 'custom' && <CalendarRange size={12} />} {f.label}
              </button>
            ))}
          </div>

          {range === 'custom' && (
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

      {/* Summary */}
      <div className="stats-grid" style={{ marginBottom: 16 }}>
        <div className="stat-card stat-teal">
          <div className="stat-icon"><Users size={22} /></div>
          <div className="stat-info">
            <div className="stat-value">{filteredClients.length}</div>
            <div className="stat-label">Registered Patients</div>
            <div className="stat-sub">
              {hospitalFilter === 'all' ? 'All hospitals' : 'Selected hospital'}
            </div>
          </div>
        </div>
        <div className="stat-card stat-blue">
          <div className="stat-icon"><CalendarRange size={22} /></div>
          <div className="stat-info">
            <div className="stat-value">{filteredAppointments.length}</div>
            <div className="stat-label">Visits in Range</div>
            <div className="stat-sub">{completedSessions} completed</div>
          </div>
        </div>
        <div className="stat-card stat-green">
          <div className="stat-icon"><Building2 size={22} /></div>
          <div className="stat-info">
            <div className="stat-value">{formatCurrency(summary.hospitalCollected)}</div>
            <div className="stat-label">Hospital Charges Collected</div>
            <div className="stat-sub">
              Outstanding {formatCurrency(summary.hospitalOutstanding)}
            </div>
          </div>
        </div>
        <div className="stat-card stat-gold">
          <div className="stat-icon"><TrendingUp size={22} /></div>
          <div className="stat-info">
            <div className="stat-value">{formatCurrency(summary.personalCollected)}</div>
            <div className="stat-label">My Personal Income</div>
            <div className="stat-sub">
              Outstanding {formatCurrency(summary.personalOutstanding)}
            </div>
          </div>
        </div>
        <div className="stat-card stat-orange">
          <div className="stat-icon"><AlertCircle size={22} /></div>
          <div className="stat-info">
            <div className="stat-value">{formatCurrency(summary.totalOutstanding)}</div>
            <div className="stat-label">Total Outstanding</div>
            <div className="stat-sub">Hospital + personal pending</div>
          </div>
        </div>
        <div className="stat-card stat-emerald">
          <div className="stat-icon"><TrendingUp size={22} /></div>
          <div className="stat-info">
            <div className="stat-value">{formatCurrency(summary.totalCollected)}</div>
            <div className="stat-label">Total Collected</div>
            <div className="stat-sub">Separate totals shown above</div>
          </div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        {/* Monthly split income */}
        <div className="card" style={{ gridColumn: '1 / -1' }}>
          <h3 style={{ marginBottom: 16, color: 'var(--teal)' }}>
            Monthly Income — Hospital Charges vs My Payment (LKR)
          </h3>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={monthlyData}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
              <XAxis dataKey="label" stroke={textColor} tick={{ fontSize: 11, fill: textColor }} />
              <YAxis stroke={textColor} tick={{ fontSize: 11, fill: textColor }} tickFormatter={v => `LKR ${(v / 1000).toFixed(0)}K`} />
              <Tooltip contentStyle={tooltipStyle} formatter={(v) => formatCurrency(v)} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="hospital" name="Hospital charges" fill={isDark ? '#2DD4BF' : '#1A6B72'} radius={[4, 4, 0, 0]} />
              <Bar dataKey="personal" name="My payment" fill="#C9A227" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Daily patients */}
        <div className="card">
          <h3 style={{ marginBottom: 16, color: 'var(--teal)' }}>Daily Patient Count (last 14 days)</h3>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={dailyData}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
              <XAxis dataKey="day" stroke={textColor} tick={{ fontSize: 10, fill: textColor }} />
              <YAxis stroke={textColor} tick={{ fontSize: 11, fill: textColor }} allowDecimals={false} />
              <Tooltip contentStyle={tooltipStyle} />
              <Bar dataKey="patients" name="Patients" fill={isDark ? '#2DD4BF' : '#1A6B72'} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Monthly patients */}
        <div className="card">
          <h3 style={{ marginBottom: 16, color: 'var(--teal)' }}>Monthly Patient Count (last 6 months)</h3>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={monthlyPatientData}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
              <XAxis dataKey="month" stroke={textColor} tick={{ fontSize: 11, fill: textColor }} />
              <YAxis stroke={textColor} tick={{ fontSize: 11, fill: textColor }} allowDecimals={false} />
              <Tooltip contentStyle={tooltipStyle} />
              <Bar dataKey="patients" name="Patients" fill="#C9A227" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Hospital distribution */}
        <div className="card">
          <h3 style={{ marginBottom: 16, color: 'var(--teal)' }}>Visits by Hospital</h3>
          <ResponsiveContainer width="100%" height={220}>
            <PieChart>
              <Pie
                data={hospitalPie}
                cx="50%"
                cy="50%"
                outerRadius={80}
                dataKey="value"
                label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
              >
                {hospitalPie.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
              </Pie>
              <Tooltip contentStyle={tooltipStyle} />
            </PieChart>
          </ResponsiveContainer>
        </div>

        {/* Sessions by type */}
        <div className="card">
          <h3 style={{ marginBottom: 16, color: 'var(--teal)' }}>Sessions by Type</h3>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={typeData} layout="vertical">
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
              <XAxis type="number" stroke={textColor} tick={{ fontSize: 11, fill: textColor }} allowDecimals={false} />
              <YAxis type="category" dataKey="name" stroke={textColor} tick={{ fontSize: 10, fill: textColor }} width={110} />
              <Tooltip contentStyle={tooltipStyle} />
              <Bar dataKey="value" fill="#C9A227" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Hospital-wise table */}
        <div className="card" style={{ gridColumn: '1 / -1' }}>
          <h3 style={{ marginBottom: 4, color: 'var(--teal)' }}>Hospital-wise Summary</h3>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 14 }}>
            Registered patients are all-time · sessions and amounts follow the selected
            hospital and date range. Hospital charges and my payments are never combined.
          </p>
          <div className="table-container">
            <table>
              <thead>
                <tr>
                  <th>Hospital</th>
                  <th>Registered</th>
                  <th>Completed</th>
                  <th>Hospital Charges</th>
                  <th>My Payment</th>
                  <th>Hospital Pending</th>
                  <th>My Pending</th>
                  <th>Total Collected</th>
                </tr>
              </thead>
              <tbody>
                {hospitalRows.length === 0 ? (
                  <tr><td colSpan={8} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No data yet.</td></tr>
                ) : hospitalRows.map((row) => (
                  <tr key={row.id}>
                    <td style={{ fontWeight: 600 }}>{row.name}</td>
                    <td>{row.registered}</td>
                    <td>{row.completed}</td>
                    <td style={{ color: 'var(--teal)', fontWeight: 600 }}>{formatCurrency(row.hospitalCollected)}</td>
                    <td style={{ color: 'var(--gold, #C9A227)', fontWeight: 600 }}>{formatCurrency(row.personalCollected)}</td>
                    <td style={{ color: 'var(--orange)' }}>{formatCurrency(row.hospitalPending)}</td>
                    <td style={{ color: 'var(--orange)' }}>{formatCurrency(row.personalPending)}</td>
                    <td style={{ fontWeight: 700 }}>{formatCurrency(row.totalCollected)}</td>
                  </tr>
                ))}
                <tr style={{ background: 'var(--bg-subtle)', fontWeight: 700 }}>
                  <td style={{ borderTop: '2px solid var(--border-color)' }}>All Hospitals</td>
                  <td style={{ borderTop: '2px solid var(--border-color)' }}>{hospitalBreakdown.totals.registered}</td>
                  <td style={{ borderTop: '2px solid var(--border-color)' }}>{hospitalBreakdown.totals.completed}</td>
                  <td style={{ borderTop: '2px solid var(--border-color)', color: 'var(--teal)' }}>{formatCurrency(hospitalBreakdown.totals.hospitalCollected)}</td>
                  <td style={{ borderTop: '2px solid var(--border-color)', color: 'var(--gold, #C9A227)' }}>{formatCurrency(hospitalBreakdown.totals.personalCollected)}</td>
                  <td style={{ borderTop: '2px solid var(--border-color)', color: 'var(--orange)' }}>{formatCurrency(hospitalBreakdown.totals.hospitalPending)}</td>
                  <td style={{ borderTop: '2px solid var(--border-color)', color: 'var(--orange)' }}>{formatCurrency(hospitalBreakdown.totals.personalPending)}</td>
                  <td style={{ borderTop: '2px solid var(--border-color)' }}>{formatCurrency(hospitalBreakdown.totals.totalCollected)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Date-wise payment report */}
        <div className="card" style={{ gridColumn: '1 / -1' }}>
          <h3 style={{ marginBottom: 16, color: 'var(--teal)' }}>Date-wise Payment Report</h3>
          <div className="table-container">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Hospital Collected</th>
                  <th>My Payment Collected</th>
                  <th>Hospital Pending</th>
                  <th>My Payment Pending</th>
                  <th>Total Collected</th>
                </tr>
              </thead>
              <tbody>
                {dailyPaymentRows.length === 0 ? (
                  <tr><td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No payments in this range.</td></tr>
                ) : dailyPaymentRows.map((row) => (
                  <tr key={row.date}>
                    <td style={{ fontWeight: 600 }}>
                      {new Date(row.date).toLocaleDateString('en-LK', {
                        day: '2-digit', month: 'short', year: 'numeric',
                      })}
                    </td>
                    <td style={{ color: 'var(--teal)', fontWeight: 600 }}>{formatCurrency(row.hospitalCollected)}</td>
                    <td style={{ color: 'var(--gold, #C9A227)', fontWeight: 600 }}>{formatCurrency(row.personalCollected)}</td>
                    <td style={{ color: 'var(--orange)' }}>{formatCurrency(row.hospitalPending)}</td>
                    <td style={{ color: 'var(--orange)' }}>{formatCurrency(row.personalPending)}</td>
                    <td style={{ fontWeight: 700 }}>
                      {formatCurrency(row.hospitalCollected + row.personalCollected)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
    </PageWrapper>
  );
};

export default Reports;
