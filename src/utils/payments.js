// Shared helpers for the split hospital / personal payment model.
// A session always has at most two payment rows: 'hospital' and 'personal'.

export const round2 = (value) =>
  Math.round((Number(value) + Number.EPSILON) * 100) / 100;

export const toNumber = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

// Same date-range semantics used across Dashboard / Sales / Reports.
export const inDateRange = (dateStr, range = 'all', customStart = '', customEnd = '') => {
  if (!dateStr) return range === 'all';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return range === 'all';
  d.setHours(0, 0, 0, 0);

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  if (range === 'today') return d.getTime() === today.getTime();

  if (range === 'week') {
    const weekStart = new Date(today);
    weekStart.setDate(today.getDate() - today.getDay());
    return d >= weekStart && d <= today;
  }

  if (range === 'month') {
    return d.getMonth() === today.getMonth() && d.getFullYear() === today.getFullYear();
  }

  if (range === 'custom') {
    if (!customStart || !customEnd) return true;
    const start = new Date(customStart);
    start.setHours(0, 0, 0, 0);
    const end = new Date(customEnd);
    end.setHours(23, 59, 59, 999);
    return d >= start && d <= end;
  }

  return true; // all
};

// The effective date of a payment record: the actual payment date when paid,
// otherwise the session date it belongs to.
export const paymentEffectiveDate = (payment, appointment) =>
  payment?.paymentDate || appointment?.date || '';

export const isPaidStatus = (status) => status === 'Paid';
export const isOutstandingStatus = (status) => status !== 'Paid';

export const emptyPaymentTotals = () => ({
  hospitalCollected: 0,
  personalCollected: 0,
  totalCollected: 0,
  hospitalOutstanding: 0,
  personalOutstanding: 0,
  totalOutstanding: 0,
  hospitalTotal: 0,
  personalTotal: 0,
  recordCount: 0,
});

// Aggregate split payments, optionally for one hospital and a date range.
// `appointments` is used to resolve session dates.
export const summarisePayments = (
  sessionPayments = [],
  appointments = [],
  { hospitalId = 'all', range = 'all', customStart = '', customEnd = '' } = {}
) => {
  const aptById = new Map(appointments.map((a) => [a.id, a]));
  const totals = emptyPaymentTotals();

  sessionPayments.forEach((p) => {
    const apt = aptById.get(p.appointmentId);
    if (!apt) return;
    if (hospitalId !== 'all' && p.hospitalId !== hospitalId && apt.hospitalId !== hospitalId) return;

    const effectiveDate = paymentEffectiveDate(p, apt);
    if (!inDateRange(effectiveDate, range, customStart, customEnd)) return;

    const amount = toNumber(p.amount);
    totals.recordCount += 1;

    if (p.kind === 'hospital') {
      totals.hospitalTotal += amount;
      if (isPaidStatus(p.status)) totals.hospitalCollected += amount;
      else totals.hospitalOutstanding += amount;
    } else if (p.kind === 'personal') {
      totals.personalTotal += amount;
      if (isPaidStatus(p.status)) totals.personalCollected += amount;
      else totals.personalOutstanding += amount;
    }
  });

  totals.totalCollected = round2(totals.hospitalCollected + totals.personalCollected);
  totals.totalOutstanding = round2(totals.hospitalOutstanding + totals.personalOutstanding);
  totals.hospitalCollected = round2(totals.hospitalCollected);
  totals.personalCollected = round2(totals.personalCollected);
  totals.hospitalOutstanding = round2(totals.hospitalOutstanding);
  totals.personalOutstanding = round2(totals.personalOutstanding);
  totals.hospitalTotal = round2(totals.hospitalTotal);
  totals.personalTotal = round2(totals.personalTotal);

  return totals;
};

// Chronological session number for a patient. Prefers the database value and
// falls back to counting completed sessions in date order.
export const sessionNumberFor = (appointment, allAppointments = []) => {
  if (appointment?.sessionNumber) return appointment.sessionNumber;
  if (appointment?.status !== 'Completed') return null;

  const completed = allAppointments
    .filter((a) => a.clientId === appointment.clientId && a.status === 'Completed')
    .sort((a, b) =>
      String(a.date || '').localeCompare(String(b.date || '')) ||
      String(a.time || '').localeCompare(String(b.time || ''))
    );

  const index = completed.findIndex((a) => a.id === appointment.id);
  return index === -1 ? null : index + 1;
};

// Full per-hospital breakdown used by Dashboard + Reports.
// Registered patients are all-time; sessions and money respect the date range.
export const summarisePaymentsByHospital = (
  sessionPayments = [],
  appointments = [],
  hospitals = [],
  clients = [],
  { hospitalId = 'all', range = 'all', customStart = '', customEnd = '' } = {}
) => {
  const aptById = new Map(appointments.map((a) => [a.id, a]));

  const rows = hospitals.map((h) => ({
    id: h.id,
    name: h.name,
    registered: clients.filter((c) => c.registrationHospitalId === h.id).length,
    completed: 0,
    hospitalCollected: 0,
    personalCollected: 0,
    hospitalPending: 0,
    personalPending: 0,
    totalCollected: 0,
    totalPending: 0,
  }));

  const byId = new Map(rows.map((r) => [r.id, r]));

  appointments.forEach((a) => {
    if (hospitalId !== 'all' && a.hospitalId !== hospitalId) return;
    if (a.status !== 'Completed') return;
    if (!inDateRange(a.date, range, customStart, customEnd)) return;
    const row = byId.get(a.hospitalId);
    if (row) row.completed += 1;
  });

  sessionPayments.forEach((p) => {
    const apt = aptById.get(p.appointmentId);
    if (!apt) return;

    const resolvedHospital = p.hospitalId || apt.hospitalId;
    if (hospitalId !== 'all' && resolvedHospital !== hospitalId) return;
    if (!inDateRange(paymentEffectiveDate(p, apt), range, customStart, customEnd)) return;

    const row = byId.get(resolvedHospital);
    if (!row) return;

    const amount = toNumber(p.amount);
    if (p.kind === 'hospital') {
      if (isPaidStatus(p.status)) row.hospitalCollected += amount;
      else row.hospitalPending += amount;
    } else if (p.kind === 'personal') {
      if (isPaidStatus(p.status)) row.personalCollected += amount;
      else row.personalPending += amount;
    }
  });

  rows.forEach((row) => {
    row.hospitalCollected = round2(row.hospitalCollected);
    row.personalCollected = round2(row.personalCollected);
    row.hospitalPending = round2(row.hospitalPending);
    row.personalPending = round2(row.personalPending);
    row.totalCollected = round2(row.hospitalCollected + row.personalCollected);
    row.totalPending = round2(row.hospitalPending + row.personalPending);
  });

  const visibleRows = hospitalId === 'all'
    ? rows
    : rows.filter((r) => r.id === hospitalId);

  const totals = visibleRows.reduce((acc, row) => ({
    registered: acc.registered + row.registered,
    completed: acc.completed + row.completed,
    hospitalCollected: round2(acc.hospitalCollected + row.hospitalCollected),
    personalCollected: round2(acc.personalCollected + row.personalCollected),
    hospitalPending: round2(acc.hospitalPending + row.hospitalPending),
    personalPending: round2(acc.personalPending + row.personalPending),
    totalCollected: round2(acc.totalCollected + row.totalCollected),
    totalPending: round2(acc.totalPending + row.totalPending),
  }), {
    registered: 0,
    completed: 0,
    hospitalCollected: 0,
    personalCollected: 0,
    hospitalPending: 0,
    personalPending: 0,
    totalCollected: 0,
    totalPending: 0,
  });

  return { rows: visibleRows, totals };
};

// Patient-level split totals, used by Patient History.
export const summariseClientPayments = (sessionPayments = [], clientId = '') => {
  const totals = {
    hospitalBilled: 0,
    personalBilled: 0,
    hospitalPaid: 0,
    personalPaid: 0,
    hospitalPending: 0,
    personalPending: 0,
    totalPaid: 0,
    totalPending: 0,
    recordCount: 0,
  };

  sessionPayments
    .filter((p) => p.clientId === clientId)
    .forEach((p) => {
      const amount = toNumber(p.amount);
      totals.recordCount += 1;

      if (p.kind === 'hospital') {
        totals.hospitalBilled += amount;
        if (isPaidStatus(p.status)) totals.hospitalPaid += amount;
        else totals.hospitalPending += amount;
      } else if (p.kind === 'personal') {
        totals.personalBilled += amount;
        if (isPaidStatus(p.status)) totals.personalPaid += amount;
        else totals.personalPending += amount;
      }
    });

  Object.keys(totals).forEach((key) => {
    if (key !== 'recordCount') totals[key] = round2(totals[key]);
  });
  totals.totalPaid = round2(totals.hospitalPaid + totals.personalPaid);
  totals.totalPending = round2(totals.hospitalPending + totals.personalPending);

  return totals;
};

// One row per session that has split payments, newest first.
// Used by the Sales & Payments page.
export const sessionPaymentRows = (sessionPayments = [], appointments = []) => {
  const aptById = new Map(appointments.map((a) => [a.id, a]));
  const grouped = new Map();

  sessionPayments.forEach((p) => {
    const apt = aptById.get(p.appointmentId);
    if (!apt) return;

    if (!grouped.has(p.appointmentId)) {
      grouped.set(p.appointmentId, {
        appointment: apt,
        hospital: null,
        personal: null,
        total: 0,
        paid: 0,
        pending: 0,
        hospitalId: p.hospitalId || apt.hospitalId || '',
        date: p.paymentDate || apt.date || '',
      });
    }

    const row = grouped.get(p.appointmentId);
    if (p.kind === 'hospital') row.hospital = p;
    else if (p.kind === 'personal') row.personal = p;

    const amount = toNumber(p.amount);
    row.total += amount;
    if (isPaidStatus(p.status)) row.paid += amount;
    else row.pending += amount;
  });

  return Array.from(grouped.values())
    .map((row) => ({
      ...row,
      total: round2(row.total),
      paid: round2(row.paid),
      pending: round2(row.pending),
    }))
    .sort((a, b) =>
      String(b.date || '').localeCompare(String(a.date || '')) ||
      String(b.appointment.date || '').localeCompare(String(a.appointment.date || ''))
    );
};

export const hospitalRevenueByHospital = (sessionPayments, hospitals) => {
  const byHospital = new Map();
  hospitals.forEach((h) => {
    byHospital.set(h.id, { id: h.id, name: h.name, hospital: 0, personal: 0, pending: 0 });
  });

  sessionPayments.forEach((p) => {
    if (!byHospital.has(p.hospitalId)) {
      byHospital.set(p.hospitalId || 'unassigned', {
        id: p.hospitalId || 'unassigned',
        name: p.hospitalId ? 'Unknown hospital' : 'Unassigned',
        hospital: 0,
        personal: 0,
        pending: 0,
      });
    }
    const bucket = byHospital.get(p.hospitalId);
    if (p.kind === 'hospital') {
      if (p.status === 'Paid') bucket.hospital += toNumber(p.amount);
      else bucket.pending += toNumber(p.amount);
    } else if (p.kind === 'personal') {
      if (p.status === 'Paid') bucket.personal += toNumber(p.amount);
    }
  });

  return Array.from(byHospital.values());
};
