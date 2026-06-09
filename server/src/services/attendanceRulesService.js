const AttendancePolicy = require('../models/AttendancePolicy');
const Attendance = require('../models/Attendance');
const PermissionRequest = require('../models/PermissionRequest');
const ShiftAssignment = require('../models/ShiftAssignment');
const Shift = require('../models/Shift');
const { monthRange, startOfDay } = require('../utils/date');
const { computeShiftWindow, minutesBetween } = require('../utils/shift');

async function getPolicy(tenantId) {
  let policy = await AttendancePolicy.findOne({ tenantId });
  if (!policy) policy = await AttendancePolicy.create({ tenantId });
  return policy;
}

async function getShiftForDate({ tenantId, employeeId, date }) {
  const day = startOfDay(date);
  const assignment = await ShiftAssignment.findOne({
    tenantId,
    employeeId,
    fromDate: { $lte: day },
    $or: [{ toDate: null }, { toDate: { $exists: false } }, { toDate: { $gte: day } }]
  }).sort('-fromDate').populate('shiftId');
  if (assignment?.shiftId) return assignment.shiftId;
  return Shift.findOne({ tenantId, active: true }).sort('createdAt');
}

async function approvedPermissionFor({ tenantId, employeeId, date, types }) {
  return PermissionRequest.findOne({
    tenantId,
    employeeId,
    status: 'APPROVED',
    type: { $in: types },
    date: startOfDay(date)
  }).sort('-createdAt');
}

async function monthlyApprovedPermissionCount({ tenantId, employeeId, month }) {
  const { from, to } = monthRange(month);
  return PermissionRequest.countDocuments({
    tenantId,
    employeeId,
    status: 'APPROVED',
    countedInMonthlyLimit: true,
    type: { $in: ['LATE_IN', 'EARLY_LEAVE'] },
    date: { $gte: from, $lte: to }
  });
}

async function lateGraceUsedBefore({ tenantId, employeeId, date }) {
  const d = new Date(date);
  const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  const { from } = monthRange(month);
  return Attendance.countDocuments({
    tenantId,
    employeeId,
    date: { $gte: from, $lt: startOfDay(date) },
    graceUsed: true
  });
}

async function evaluateAttendanceRecord(attendance) {
  const policy = await getPolicy(attendance.tenantId);
  const shift = await getShiftForDate({ tenantId: attendance.tenantId, employeeId: attendance.employeeId, date: attendance.date });
  if (!shift || !attendance.checkIn || !attendance.checkOut || ['LEAVE', 'WFH', 'HOLIDAY', 'WEEK_OFF'].includes(attendance.status)) {
    attendance.lateMinutes = 0;
    attendance.earlyLeaveMinutes = 0;
    attendance.lopDays = attendance.status === 'HALF_DAY' ? 0.5 : 0;
    attendance.evaluatedAt = new Date();
    attendance.policySnapshot = policy.toObject();
    return attendance.save();
  }

  const window = computeShiftWindow(shift, attendance.date);
  const lateMinutes = Math.max(0, minutesBetween(window.start, attendance.checkIn));
  const earlyLeaveMinutes = Math.max(0, minutesBetween(attendance.checkOut, window.end));
  const d = new Date(attendance.date);
  const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  const approvedPermissionCount = await monthlyApprovedPermissionCount({ tenantId: attendance.tenantId, employeeId: attendance.employeeId, month });
  const latePermission = await approvedPermissionFor({ tenantId: attendance.tenantId, employeeId: attendance.employeeId, date: attendance.date, types: ['LATE_IN', 'MEDICAL', 'SPECIAL'] });
  const earlyPermission = await approvedPermissionFor({ tenantId: attendance.tenantId, employeeId: attendance.employeeId, date: attendance.date, types: ['EARLY_LEAVE', 'MEDICAL', 'SPECIAL'] });
  const usedGrace = await lateGraceUsedBefore({ tenantId: attendance.tenantId, employeeId: attendance.employeeId, date: attendance.date });

  let lopDays = 0;
  const reasons = [];
  let graceUsed = false;
  let status = attendance.status || 'PRESENT';

  if (lateMinutes > 0) {
    if (lateMinutes <= policy.lateGraceMinutes && usedGrace < policy.lateGraceDaysPerMonth) {
      graceUsed = true;
      reasons.push(`Late ${lateMinutes}m covered by monthly grace ${usedGrace + 1}/${policy.lateGraceDaysPerMonth}`);
    } else if (latePermission && (['MEDICAL', 'SPECIAL'].includes(latePermission.type) || approvedPermissionCount <= policy.permissionLimitPerMonth)) {
      reasons.push(`Late ${lateMinutes}m permission approved`);
      attendance.permissionRequestId = latePermission._id;
    } else {
      lopDays += Number(policy.lateLopAfterGraceDays || 0.5);
      reasons.push(`Late ${lateMinutes}m beyond grace/permission limit`);
    }
  }

  if (earlyLeaveMinutes > 0) {
    if (earlyLeaveMinutes <= policy.earlyLeaveAllowedMinutes) {
      reasons.push(`Early leave ${earlyLeaveMinutes}m allowed`);
    } else if (earlyPermission && (['MEDICAL', 'SPECIAL'].includes(earlyPermission.type) || approvedPermissionCount <= policy.permissionLimitPerMonth)) {
      reasons.push(`Early leave ${earlyLeaveMinutes}m permission approved`);
      attendance.permissionRequestId = earlyPermission._id;
    } else if (earlyLeaveMinutes > policy.earlyLeaveHalfDayAfterMinutes) {
      lopDays = Math.max(lopDays, Number(policy.earlyLeaveLopDays || 0.5));
      status = 'HALF_DAY';
      reasons.push(`Early leave ${earlyLeaveMinutes}m counted as half day`);
    } else {
      lopDays += Number(policy.earlyLeaveLopDays || 0.5);
      reasons.push(`Early leave ${earlyLeaveMinutes}m without permission`);
    }
  }

  for (const rule of (policy.customRules || []).filter((r) => r.active !== false).sort((a, b) => Number(a.priority || 100) - Number(b.priority || 100))) {
    if (rule.condition === 'LATE_IN_MINUTES_GT' && lateMinutes > Number(rule.thresholdMinutes || 0)) {
      lopDays += Number(rule.lopDays || 0);
      reasons.push(`${rule.name || 'Custom late rule'} applied`);
    }
    if (rule.condition === 'EARLY_LEAVE_MINUTES_GT' && earlyLeaveMinutes > Number(rule.thresholdMinutes || 0)) {
      lopDays += Number(rule.lopDays || 0);
      reasons.push(`${rule.name || 'Custom early-leave rule'} applied`);
    }
    if (rule.condition === 'HALF_DAY' && status === 'HALF_DAY') {
      lopDays += Number(rule.lopDays || 0);
      reasons.push(`${rule.name || 'Custom half-day rule'} applied`);
    }
  }

  attendance.lateMinutes = lateMinutes;
  attendance.earlyLeaveMinutes = earlyLeaveMinutes;
  attendance.graceUsed = graceUsed;
  const calculatedLop = Math.min(lopDays, 1);
  if (attendance.lopOverride?.enabled) {
    attendance.lopOverride.originalLopDays = calculatedLop;
    attendance.lopDays = Number(attendance.lopOverride.overrideLopDays || 0);
    reasons.push(`LOP overridden to ${attendance.lopDays} by HR/Admin: ${attendance.lopOverride.reason || ''}`);
  } else {
    attendance.lopDays = calculatedLop;
  }
  attendance.status = attendance.lopDays >= 0.5 ? status : attendance.status;
  attendance.deductionReason = reasons.join('; ');
  attendance.evaluatedAt = new Date();
  attendance.policySnapshot = policy.toObject();
  return attendance.save();
}

async function evaluateMonth({ tenantId, employeeIds, month }) {
  const { from, to } = monthRange(month);
  const q = { tenantId, date: { $gte: from, $lte: to } };
  if (employeeIds?.length) q.employeeId = { $in: employeeIds };
  const rows = await Attendance.find(q).sort('date');
  const evaluated = [];
  for (const row of rows) evaluated.push(await evaluateAttendanceRecord(row));
  return evaluated;
}

module.exports = { getPolicy, evaluateAttendanceRecord, evaluateMonth, monthlyApprovedPermissionCount };
