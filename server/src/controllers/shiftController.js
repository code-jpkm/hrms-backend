const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/apiError');
const Shift = require('../models/Shift');
const ShiftAssignment = require('../models/ShiftAssignment');
const Employee = require('../models/Employee');
const { getScopedEmployeeIds } = require('../services/scopeService');
const { parseTimeToMinutes } = require('../utils/shift');
const { rebuildAttendanceForEmployees } = require('../services/attendanceReprocessService');

function normalizeShift(body) {
  const start = parseTimeToMinutes(body.startTime || '09:30');
  const end = parseTimeToMinutes(body.endTime || '18:30');
  let duration = Number(body.durationMinutes || 0);
  const crossesMidnight = Boolean(body.crossesMidnight) || end <= start || duration > 24 * 60;
  if (!duration) duration = crossesMidnight ? (end + 24 * 60 - start) : (end - start);
  return { ...body, crossesMidnight, durationMinutes: duration };
}

exports.list = asyncHandler(async (req, res) => {
  const shifts = await Shift.find({ tenantId: req.tenantId }).sort('name');
  res.json({ shifts });
});

exports.create = asyncHandler(async (req, res) => {
  const shift = await Shift.create({ ...normalizeShift(req.body), tenantId: req.tenantId });
  res.status(201).json({ shift });
});

exports.bulkCreate = asyncHandler(async (req, res) => {
  const shifts = Array.isArray(req.body.shifts) ? req.body.shifts : [];
  if (!shifts.length) throw new ApiError(400, 'shifts array is required');
  const results = [];
  for (const row of shifts) {
    const payload = { ...normalizeShift(row), tenantId: req.tenantId };
    const shift = await Shift.findOneAndUpdate({ tenantId: req.tenantId, name: payload.name }, payload, { upsert: true, new: true, setDefaultsOnInsert: true });
    results.push(shift);
  }
  res.status(201).json({ count: results.length, shifts: results });
});

exports.assign = asyncHandler(async (req, res) => {
  const { employeeId, employeeCode, employeeIds = [], employeeCodes = [], shiftId, fromDate, toDate, recalculateAttendance = true, forceRecalculate = false } = req.body;
  if (!shiftId) throw new ApiError(400, 'shiftId is required');
  const shift = await Shift.findOne({ _id: shiftId, tenantId: req.tenantId });
  if (!shift) throw new ApiError(404, 'Shift not found');

  const ids = [...(Array.isArray(employeeIds) ? employeeIds : [])];
  if (employeeId) ids.push(employeeId);
  const codes = [...(Array.isArray(employeeCodes) ? employeeCodes : [])];
  if (employeeCode) codes.push(employeeCode);
  if (!ids.length && !codes.length) throw new ApiError(400, 'Select at least one employee');

  const q = { tenantId: req.tenantId, status: { $ne: 'OFFBOARDED' }, $or: [] };
  if (ids.length) q.$or.push({ _id: { $in: ids } });
  if (codes.length) q.$or.push({ employeeCode: { $in: codes } });
  const employees = await Employee.find(q).select('_id employeeCode firstName lastName');
  if (!employees.length) throw new ApiError(404, 'No matching employees found');

  const assignments = [];
  for (const employee of employees) {
    const assignment = await ShiftAssignment.findOneAndUpdate(
      { tenantId: req.tenantId, employeeId: employee._id, fromDate: fromDate ? new Date(fromDate) : null, toDate: toDate ? new Date(toDate) : null },
      { tenantId: req.tenantId, employeeId: employee._id, shiftId, fromDate, toDate, assignedBy: req.user._id },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).populate('employeeId', 'employeeCode firstName lastName').populate('shiftId');
    assignments.push(assignment);
  }

  let reprocess = null;
  if (recalculateAttendance !== false && fromDate && toDate) {
    reprocess = await rebuildAttendanceForEmployees({
      tenantId: req.tenantId,
      employeeIds: employees.map((emp) => emp._id),
      fromDate,
      toDate,
      force: Boolean(forceRecalculate),
      reason: `Shift changed to ${shift.name} for ${fromDate} to ${toDate}`,
      changedBy: req.user._id
    });
  }
  res.status(201).json({ count: assignments.length, assignments, reprocess });
});

exports.reprocessAttendance = asyncHandler(async (req, res) => {
  const { employeeIds = [], employeeId, fromDate, toDate, force = false, reason = 'Manual attendance reprocess' } = req.body;
  const ids = [...(Array.isArray(employeeIds) ? employeeIds : [])];
  if (employeeId) ids.push(employeeId);
  if (!ids.length) throw new ApiError(400, 'Select at least one employee');
  if (!fromDate || !toDate) throw new ApiError(400, 'fromDate and toDate are required');

  const employees = await Employee.find({ tenantId: req.tenantId, _id: { $in: ids }, status: { $ne: 'OFFBOARDED' } }).select('_id');
  if (!employees.length) throw new ApiError(404, 'No matching employees found');

  const reprocess = await rebuildAttendanceForEmployees({
    tenantId: req.tenantId,
    employeeIds: employees.map((emp) => emp._id),
    fromDate,
    toDate,
    force: Boolean(force),
    reason,
    changedBy: req.user._id
  });
  res.json({ reprocess });
});

exports.assignments = asyncHandler(async (req, res) => {
  const allowed = await getScopedEmployeeIds({ user: req.user, employee: req.employee, resource: 'EMPLOYEE_PROFILE' });
  const q = { tenantId: req.tenantId, employeeId: { $in: allowed } };
  if (req.query.employeeId) {
    if (!allowed.includes(String(req.query.employeeId))) throw new ApiError(403, 'Shift is outside your scope');
    q.employeeId = req.query.employeeId;
  }
  const assignments = await ShiftAssignment.find(q).populate('employeeId', 'employeeCode firstName lastName').populate('shiftId').sort('-fromDate');
  res.json({ assignments });
});
