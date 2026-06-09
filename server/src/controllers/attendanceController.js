const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/apiError');
const Attendance = require('../models/Attendance');
const Employee = require('../models/Employee');
const Tenant = require('../models/Tenant');
const LeaveRequest = require('../models/LeaveRequest');
const Holiday = require('../models/Holiday');
const { startOfDay, endOfDay, monthRange, eachDate } = require('../utils/date');
const { findAllowedSite } = require('../utils/geo');
const { getScopedEmployeeIds } = require('../services/scopeService');
const { importBiometricLogs } = require('../services/biometricService');
const { evaluateAttendanceRecord, evaluateMonth } = require('../services/attendanceRulesService');
const RuleAudit = require('../models/RuleAudit');

async function getOwnEmployee(req) {
  const employee = req.employee;
  if (!employee) throw new ApiError(400, 'No employee profile linked to this user');
  return employee;
}

async function upsertAttendance({ tenantId, employeeId, date, patch, evaluate = true }) {
  const attendance = await Attendance.findOneAndUpdate(
    { tenantId, employeeId, date: startOfDay(date) },
    { $set: { ...patch, date: startOfDay(date) } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  if (evaluate) return evaluateAttendanceRecord(attendance);
  return attendance;
}

exports.listAttendance = asyncHandler(async (req, res) => {
  const allowedIds = await getScopedEmployeeIds({ user: req.user, employee: req.employee, resource: 'ATTENDANCE' });
  const q = { tenantId: req.tenantId, employeeId: { $in: allowedIds } };
  if (req.query.employeeId) {
    if (!allowedIds.includes(String(req.query.employeeId))) throw new ApiError(403, 'Employee attendance is outside your scope');
    q.employeeId = req.query.employeeId;
  }
  if (req.query.from || req.query.to) {
    q.date = {};
    if (req.query.from) q.date.$gte = startOfDay(req.query.from);
    if (req.query.to) q.date.$lte = endOfDay(req.query.to);
  }
  const attendance = await Attendance.find(q).populate('employeeId', 'employeeCode firstName lastName department').sort('-date');
  res.json({ attendance });
});

exports.calendar = asyncHandler(async (req, res) => {
  const employeeId = req.query.employeeId || req.employee?._id;
  const month = req.query.month || new Date().toISOString().slice(0, 7);
  if (!employeeId) throw new ApiError(400, 'employeeId is required');
  const allowedIds = await getScopedEmployeeIds({ user: req.user, employee: req.employee, resource: 'ATTENDANCE' });
  if (!allowedIds.includes(String(employeeId))) throw new ApiError(403, 'Attendance calendar is outside your scope');
  const { from, to } = monthRange(month);
  const employee = await Employee.findOne({ _id: employeeId, tenantId: req.tenantId }).select('employeeCode firstName lastName department');
  const attendance = await Attendance.find({ tenantId: req.tenantId, employeeId, date: { $gte: from, $lte: to } });
  const holidays = await Holiday.find({ tenantId: req.tenantId, date: { $gte: from, $lte: to } });
  const byDate = new Map(attendance.map((a) => [startOfDay(a.date).toISOString().slice(0, 10), a]));
  const holidayByDate = new Map(holidays.map((h) => [startOfDay(h.date).toISOString().slice(0, 10), h]));
  const days = eachDate(from, to).map((date) => {
    const key = startOfDay(date).toISOString().slice(0, 10);
    const record = byDate.get(key);
    const holiday = holidayByDate.get(key);
    let status = record?.status;
    if (!status && holiday) status = 'HOLIDAY';
    if (!status && date.getDay() === 0) status = 'WEEK_OFF';
    if (!status) status = 'ABSENT';
    const letterMap = { PRESENT: 'P', ABSENT: 'A', HALF_DAY: 'HD', WFH: 'WFH', LEAVE: record?.dayPart === 'FULL' ? 'L' : 'HL', HOLIDAY: 'H', WEEK_OFF: 'WO' };
    return {
      date: key,
      day: date.getDate(),
      weekday: date.getDay(),
      status,
      letter: letterMap[status] || status[0],
      dayPart: record?.dayPart || 'FULL',
      holidayName: holiday?.name,
      checkIn: record?.checkIn,
      checkOut: record?.checkOut,
      lateMinutes: record?.lateMinutes || 0,
      earlyLeaveMinutes: record?.earlyLeaveMinutes || 0,
      lopDays: record?.lopDays || 0,
      deductionReason: record?.deductionReason || ''
    };
  });
  res.json({ employee, month, days });
});

async function mobileMark(req, mode) {
  const employee = await getOwnEmployee(req);
  const { lat, lng, address } = req.body;
  const tenant = await Tenant.findById(req.tenantId);
  const point = { lat: Number(lat), lng: Number(lng) };
  let source = 'MOBILE_GEOFENCE';
  let site = null;

  if (employee.canUseAnywhereAttendance) {
    source = 'ANYWHERE';
  } else if (employee.canUseGeofencing) {
    site = findAllowedSite(point, tenant.sites);
    if (!site) throw new ApiError(400, 'You are outside the allowed geofence');
  } else {
    const todayWfh = await LeaveRequest.findOne({
      tenantId: req.tenantId,
      employeeId: employee._id,
      requestType: 'WFH',
      status: 'APPROVED',
      fromDate: { $lte: endOfDay(new Date()) },
      toDate: { $gte: startOfDay(new Date()) }
    });
    if (!todayWfh) throw new ApiError(403, 'Mobile attendance is not enabled for this employee');
    source = 'WFH';
  }

  const current = await Attendance.findOne({ tenantId: req.tenantId, employeeId: employee._id, date: startOfDay(new Date()) });
  const patch = {
    employeeId: employee._id,
    tenantId: req.tenantId,
    source,
    status: source === 'WFH' ? 'WFH' : 'PRESENT',
    location: { lat: point.lat, lng: point.lng, address, siteName: site?.name, distanceMeters: site?.distanceMeters }
  };
  if (mode === 'in') patch.checkIn = current?.checkIn || new Date();
  if (mode === 'out') {
    patch.checkIn = current?.checkIn || new Date();
    patch.checkOut = new Date();
  }
  return upsertAttendance({ tenantId: req.tenantId, employeeId: employee._id, date: new Date(), patch });
}

exports.mobileCheckIn = asyncHandler(async (req, res) => {
  const attendance = await mobileMark(req, 'in');
  res.status(201).json({ attendance });
});

exports.mobileCheckOut = asyncHandler(async (req, res) => {
  const attendance = await mobileMark(req, 'out');
  res.status(201).json({ attendance });
});

exports.importBiometric = asyncHandler(async (req, res) => {
  const { logs = [] } = req.body;
  const result = await importBiometricLogs({ tenantId: req.tenantId, logs });
  res.json(result);
});

exports.overrideAttendance = asyncHandler(async (req, res) => {
  const { employeeId, date, checkIn, checkOut, status, dayPart, lateMinutes, earlyLeaveMinutes, lopDays, remarks, overrideCategory } = req.body;
  if (!remarks) throw new ApiError(400, 'Override remarks are required');
  const employee = await Employee.findOne({ _id: employeeId, tenantId: req.tenantId });
  if (!employee) throw new ApiError(404, 'Employee not found');
  const attendance = await upsertAttendance({
    tenantId: req.tenantId,
    employeeId,
    date,
    evaluate: false,
    patch: {
      checkIn: checkIn ? new Date(checkIn) : undefined,
      checkOut: checkOut ? new Date(checkOut) : undefined,
      status: status || 'PRESENT',
      dayPart: dayPart || 'FULL',
      source: 'OVERRIDE',
      lateMinutes: Number(lateMinutes || 0),
      earlyLeaveMinutes: Number(earlyLeaveMinutes || 0),
      lopDays: Number(lopDays || 0),
      lopOverride: { enabled: true, originalLopDays: 0, overrideLopDays: Number(lopDays || 0), reason: remarks, category: overrideCategory || 'OTHER', overriddenBy: req.user._id, overriddenAt: new Date() },
      deductionReason: remarks,
      overrideRemarks: remarks,
      overrideBy: req.user._id,
      evaluatedAt: new Date()
    }
  });
  await RuleAudit.create({ tenantId: req.tenantId, module: 'ATTENDANCE', action: 'ATTENDANCE_OVERRIDE', targetId: String(attendance._id), after: attendance.toObject(), reason: remarks, changedBy: req.user._id });
  res.json({ attendance });
});

exports.overrideLop = asyncHandler(async (req, res) => {
  const { attendanceId, employeeId, date, lopDays = 0, reason, category = 'SPECIAL', status } = req.body;
  if (!reason) throw new ApiError(400, 'Reason is required for LOP override');
  let attendance;
  if (attendanceId) attendance = await Attendance.findOne({ _id: attendanceId, tenantId: req.tenantId });
  else if (employeeId && date) attendance = await Attendance.findOne({ tenantId: req.tenantId, employeeId, date: startOfDay(date) });
  if (!attendance) throw new ApiError(404, 'Attendance record not found');
  const before = attendance.toObject();
  attendance.lopOverride = { enabled: true, originalLopDays: Number(attendance.lopDays || 0), overrideLopDays: Number(lopDays || 0), reason, category, overriddenBy: req.user._id, overriddenAt: new Date() };
  attendance.lopDays = Number(lopDays || 0);
  if (status) attendance.status = status;
  attendance.overrideRemarks = reason;
  attendance.deductionReason = `LOP override: ${reason}`;
  attendance.overrideBy = req.user._id;
  await attendance.save();
  await RuleAudit.create({ tenantId: req.tenantId, module: 'ATTENDANCE', action: 'LOP_OVERRIDE', targetId: String(attendance._id), before, after: attendance.toObject(), reason, changedBy: req.user._id });
  res.json({ attendance });
});

exports.evaluateMonth = asyncHandler(async (req, res) => {
  const month = req.body.month || req.query.month;
  if (!/^\d{4}-\d{2}$/.test(month || '')) throw new ApiError(400, 'month must be YYYY-MM');
  const allowed = await getScopedEmployeeIds({ user: req.user, employee: req.employee, resource: 'ATTENDANCE' });
  const rows = await evaluateMonth({ tenantId: req.tenantId, employeeIds: allowed, month });
  res.json({ evaluated: rows.length, attendance: rows });
});
