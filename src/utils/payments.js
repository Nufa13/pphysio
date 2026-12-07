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
