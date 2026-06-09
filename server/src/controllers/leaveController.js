const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/apiError');
const LeaveBalance = require('../models/LeaveBalance');
const LeavePolicy = require('../models/LeavePolicy');
const LeaveGrant = require('../models/LeaveGrant');
const RuleAudit = require('../models/RuleAudit');
const LeaveRequest = require('../models/LeaveRequest');
const Employee = require('../models/Employee');
const Attendance = require('../models/Attendance');
const { startOfDay, eachDate } = require('../utils/date');
const { getScopedEmployeeIds } = require('../services/scopeService');
const { sendEmail, sendWhatsapp } = require('../services/notificationService');
const { getReportingManager, canApproveEmployee } = require('../services/approvalService');

function inclusiveDays(from, to, dayPart = 'FULL') {
  const a = startOfDay(from);
  const b = startOfDay(to);
  const days = Math.round((b - a) / 86400000) + 1;
  if (days === 1 && ['FIRST_HALF', 'SECOND_HALF'].includes(dayPart)) return 0.5;
  return days;
}

exports.policies = asyncHandler(async (req, res) => {
  const policies = await LeavePolicy.find({ tenantId: req.tenantId }).sort('leaveType');
  res.json({ policies });
});

exports.savePolicy = asyncHandler(async (req, res) => {
  const { leaveType, monthlyAccrual = 0, yearlyLimit = 0, carryForward = true, requiresApproval = true, active = true } = req.body;
  if (!leaveType) throw new ApiError(400, 'leaveType is required');
  const before = await LeavePolicy.findOne({ tenantId: req.tenantId, leaveType }).lean();
  const policy = await LeavePolicy.findOneAndUpdate(
    { tenantId: req.tenantId, leaveType },
    { tenantId: req.tenantId, leaveType, monthlyAccrual, yearlyLimit, carryForward, requiresApproval, active },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  await RuleAudit.create({ tenantId: req.tenantId, module: 'LEAVE', action: 'SAVE_LEAVE_POLICY', targetId: leaveType, before, after: policy.toObject(), reason: req.body.reason || 'Manual leave type/rule change', changedBy: req.user._id });
  res.json({ policy });
});

async function grantToEmployee({ req, employee, leaveType, days, grantType, reason, referenceDate }) {
  const balance = await LeaveBalance.findOneAndUpdate(
    { tenantId: req.tenantId, employeeId: employee._id, leaveType },
    { $inc: { manualAdjusted: Number(days || 0) }, $setOnInsert: { accrued: 0, used: 0, carriedForward: 0 } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  const grant = await LeaveGrant.create({ tenantId: req.tenantId, employeeId: employee._id, leaveType, days: Number(days || 0), grantType, reason, referenceDate, grantedBy: req.user._id });
  await RuleAudit.create({ tenantId: req.tenantId, module: 'LEAVE', action: 'EXTRA_LEAVE_GRANT', targetId: String(employee._id), after: { balance, grant }, reason, changedBy: req.user._id });
  return { employeeCode: employee.employeeCode, balance, grant };
}

exports.grant = asyncHandler(async (req, res) => {
  const { employeeId, employeeCode, employeeIds = [], employeeCodes = [], leaveType = 'COMP_OFF', days, grantType = 'MANUAL', reason = '', referenceDate } = req.body;
  if (!days) throw new ApiError(400, 'days is required');
  const ids = [...employeeIds];
  if (employeeId) ids.push(employeeId);
  const codes = [...employeeCodes];
  if (employeeCode) codes.push(employeeCode);
  const q = { tenantId: req.tenantId };
  if (ids.length || codes.length) q.$or = [];
  if (ids.length) q.$or.push({ _id: { $in: ids } });
  if (codes.length) q.$or.push({ employeeCode: { $in: codes } });
  if (!ids.length && !codes.length) throw new ApiError(400, 'Select employeeId or employeeCode');
  const employees = await Employee.find(q);
  const results = [];
  for (const employee of employees) results.push(await grantToEmployee({ req, employee, leaveType, days, grantType, reason, referenceDate }));
  res.json({ granted: results.length, results });
});

exports.grants = asyncHandler(async (req, res) => {
  const allowed = await getScopedEmployeeIds({ user: req.user, employee: req.employee, resource: 'LEAVE' });
  const grants = await LeaveGrant.find({ tenantId: req.tenantId, employeeId: { $in: allowed } }).populate('employeeId', 'employeeCode firstName lastName').sort('-createdAt').limit(200);
  res.json({ grants });
});

exports.balances = asyncHandler(async (req, res) => {
  const employeeId = req.query.employeeId || req.employee?._id;
  if (!employeeId) throw new ApiError(400, 'employeeId is required');
  const allowed = await getScopedEmployeeIds({ user: req.user, employee: req.employee, resource: 'LEAVE' });
  if (!allowed.includes(String(employeeId))) throw new ApiError(403, 'Leave balance is outside your scope');
  const balances = await LeaveBalance.find({ tenantId: req.tenantId, employeeId });
  res.json({ balances });
});

exports.requests = asyncHandler(async (req, res) => {
  const allowed = await getScopedEmployeeIds({ user: req.user, employee: req.employee, resource: 'LEAVE' });
  const q = { tenantId: req.tenantId, employeeId: { $in: allowed } };
  if (req.query.status) q.status = req.query.status;
  const requests = await LeaveRequest.find(q).populate('employeeId', 'employeeCode firstName lastName department reportsTo').populate('approverEmployeeId', 'employeeCode firstName lastName').sort('-createdAt');
  res.json({ requests });
});

async function resolveRequestEmployee(req, resource = 'LEAVE') {
  const { employeeId, employeeCode } = req.body;
  if (!employeeId && !employeeCode) {
    if (!req.employee) throw new ApiError(400, 'No employee profile linked');
    return { employee: req.employee, appliedOnBehalf: false };
  }
  if (!['SUPER_ADMIN', 'HR_ADMIN'].includes(req.user.role)) throw new ApiError(403, 'Only HR/Admin can apply on behalf of employees');
  const employee = await Employee.findOne({ tenantId: req.tenantId, ...(employeeId ? { _id: employeeId } : { employeeCode }) });
  if (!employee) throw new ApiError(404, 'Employee not found for on-behalf request');
  return { employee, appliedOnBehalf: !(req.employee && String(req.employee._id) === String(employee._id)) };
}

exports.apply = asyncHandler(async (req, res) => {
  const { employee, appliedOnBehalf } = await resolveRequestEmployee(req, 'LEAVE');
  const { requestType = 'LEAVE', leaveType = 'EL', fromDate, toDate, dayPart = 'FULL', reason } = req.body;
  if (requestType === 'WFH' && !employee.canApplyWfh) throw new ApiError(403, 'WFH is not enabled for this employee');
  const days = inclusiveDays(fromDate, toDate || fromDate, dayPart);
  if (requestType === 'LEAVE') {
    const balance = await LeaveBalance.findOne({ tenantId: req.tenantId, employeeId: employee._id, leaveType });
    const available = balance?.available ?? 0;
    if (available < days) throw new ApiError(400, `Not enough ${leaveType} balance. Available: ${available}`);
  }
  const manager = await getReportingManager(employee);
  const request = await LeaveRequest.create({ tenantId: req.tenantId, employeeId: employee._id, requestType, leaveType, fromDate, toDate: toDate || fromDate, dayPart, days, reason, approverEmployeeId: manager?._id, appliedByUserId: req.user._id, appliedOnBehalf });
  if (manager?.userId) {
    const name = `${employee.firstName} ${employee.lastName || ''}`.trim();
    await sendEmail({ tenantId: req.tenantId, to: manager.userId.email, subject: `${requestType} request from ${name}`, body: reason || '' });
    await sendWhatsapp({ tenantId: req.tenantId, to: manager.userId.phone || manager.phone, body: `${requestType} request from ${name}: ${reason || ''}` });
  }
  res.status(201).json({ request });
});

exports.manualAdd = asyncHandler(async (req, res) => {
  const { employeeId, employeeCode, leaveType = 'EL', days, remarks, grantType = 'MANUAL' } = req.body;
  const employee = await Employee.findOne({ tenantId: req.tenantId, ...(employeeId ? { _id: employeeId } : { employeeCode }) });
  if (!employee) throw new ApiError(404, 'Employee not found');
  const result = await grantToEmployee({ req, employee, leaveType, days, grantType, reason: remarks, referenceDate: new Date() });
  res.json({ balance: result.balance, grant: result.grant, remarks });
});

exports.decision = asyncHandler(async (req, res) => {
  const { status, remarks } = req.body;
  if (!['APPROVED', 'REJECTED'].includes(status)) throw new ApiError(400, 'status must be APPROVED or REJECTED');
  const request = await LeaveRequest.findOne({ _id: req.params.id, tenantId: req.tenantId }).populate('employeeId');
  if (!request) throw new ApiError(404, 'Leave request not found');
  const allowed = await canApproveEmployee({ user: req.user, employee: req.employee, targetEmployee: request.employeeId });
  if (!allowed) throw new ApiError(403, 'Only reporting manager, HR or admin can decide leave/WFH');
  if (request.status !== 'PENDING') throw new ApiError(400, 'Request already decided');
  request.status = status;
  request.decidedBy = req.user._id;
  request.decidedAt = new Date();
  request.decisionRemarks = remarks;
  await request.save();

  if (status === 'APPROVED') {
    if (request.requestType === 'LEAVE') {
      await LeaveBalance.findOneAndUpdate({ tenantId: req.tenantId, employeeId: request.employeeId._id, leaveType: request.leaveType }, { $inc: { used: request.days } });
      for (const date of eachDate(request.fromDate, request.toDate)) {
        await Attendance.findOneAndUpdate(
          { tenantId: req.tenantId, employeeId: request.employeeId._id, date: startOfDay(date) },
          { status: request.days === 0.5 ? 'HALF_DAY' : 'LEAVE', dayPart: request.dayPart, source: 'SYSTEM', lopDays: 0, deductionReason: `${request.leaveType} leave approved` },
          { upsert: true, new: true, setDefaultsOnInsert: true }
        );
      }
    } else if (request.requestType === 'WFH') {
      for (const date of eachDate(request.fromDate, request.toDate)) {
        await Attendance.findOneAndUpdate({ tenantId: req.tenantId, employeeId: request.employeeId._id, date: startOfDay(date) }, { status: 'WFH', source: 'WFH' }, { upsert: true, new: true, setDefaultsOnInsert: true });
      }
    }
  }
  res.json({ request });
});
