const ShiftAssignment = require('../models/ShiftAssignment');

function parseTimeToMinutes(value) {
  const [h, m] = String(value || '00:00').split(':').map(Number);
  return (Number(h || 0) * 60) + Number(m || 0);
}

function addMinutes(date, minutes) {
  return new Date(date.getTime() + Number(minutes || 0) * 60 * 1000);
}

function dateAtMinutes(date, minutes) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return addMinutes(d, minutes);
}

function startOfDay(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

function computeShiftWindow(shift, shiftDate) {
  const startMinutes = parseTimeToMinutes(shift?.startTime || '09:30');
  const endMinutes = parseTimeToMinutes(shift?.endTime || '18:30');
  const start = dateAtMinutes(shiftDate, startMinutes);
  let duration = Number(shift?.durationMinutes || 0);
  if (!duration) {
    duration = endMinutes - startMinutes;
    if (duration <= 0 || shift?.crossesMidnight) duration += 24 * 60;
  }
  const end = addMinutes(start, duration);
  const allowedStart = addMinutes(start, -Number(shift?.allowedEarlyInMinutes || 0));
  const allowedEnd = addMinutes(end, Number(shift?.allowedLateOutMinutes || 0));
  return { start, end, allowedStart, allowedEnd, durationMinutes: duration };
}

async function findActiveShiftAssignment({ tenantId, employeeId, at }) {
  const date = startOfDay(at || new Date());
  return ShiftAssignment.findOne({
    tenantId,
    employeeId,
    fromDate: { $lte: date },
    $or: [{ toDate: null }, { toDate: { $exists: false } }, { toDate: { $gte: date } }]
  }).populate('shiftId').sort('-fromDate');
}

async function resolveAttendanceDateForPunch({ tenantId, employeeId, timestamp }) {
  const ts = new Date(timestamp);
  const candidates = [startOfDay(ts), addMinutes(startOfDay(ts), -24 * 60)];
  for (const candidate of candidates) {
    const assignment = await ShiftAssignment.findOne({
      tenantId,
      employeeId,
      fromDate: { $lte: candidate },
      $or: [{ toDate: null }, { toDate: { $exists: false } }, { toDate: { $gte: candidate } }]
    }).populate('shiftId').sort('-fromDate');
    const shift = assignment?.shiftId;
    if (!shift) continue;
    const window = computeShiftWindow(shift, candidate);
    if (ts >= window.allowedStart && ts <= window.allowedEnd) {
      return { attendanceDate: candidate, shift, window };
    }
  }
  return { attendanceDate: startOfDay(ts), shift: null, window: null };
}

function minutesBetween(a, b) {
  if (!a || !b) return 0;
  return Math.max(0, Math.round((new Date(b) - new Date(a)) / 60000));
}

function statusFromWorkedMinutes(shift, checkIn, checkOut, defaultStatus = 'PRESENT') {
  if (!checkIn) return 'ABSENT';
  if (!checkOut) return defaultStatus;
  const worked = minutesBetween(checkIn, checkOut);
  if (shift?.fullDayMinutes && worked >= shift.fullDayMinutes) return 'PRESENT';
  if (shift?.halfDayMinutes && worked >= shift.halfDayMinutes) return 'HALF_DAY';
  return defaultStatus;
}

module.exports = { parseTimeToMinutes, computeShiftWindow, resolveAttendanceDateForPunch, statusFromWorkedMinutes, minutesBetween, startOfDay };
