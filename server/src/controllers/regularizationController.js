const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/apiError');
const Regularization = require('../models/Regularization');
const Employee = require('../models/Employee');
const Attendance = require('../models/Attendance');
const { startOfDay } = require('../utils/date');
const { getScopedEmployeeIds } = require('../services/scopeService');
const { canApproveEmployee } = require('../services/approvalService');
const { evaluateAttendanceRecord } = require('../services/attendanceRulesService');

async function resolveRequestEmployee(req) {
  const { employeeId, employeeCode } = req.body;
  if (!employeeId && !employeeCode) {
    if (!req.employee) throw new ApiError(400, 'No employee profile linked');
    return { employee: req.employee, appliedOnBehalf: false };
  }
  if (!['SUPER_ADMIN', 'HR_ADMIN'].includes(req.user.role)) throw new ApiError(403, 'Only HR/Admin can apply regularization on behalf of employees');
  const employee = await Employee.findOne({ tenantId: req.tenantId, ...(employeeId ? { _id: employeeId } : { employeeCode }) });
  if (!employee) throw new ApiError(404, 'Employee not found for on-behalf regularization');
  return { employee, appliedOnBehalf: !(req.employee && String(req.employee._id) === String(employee._id)) };
}

function assertAdminDecision(req) {
  if (!['SUPER_ADMIN', 'HR_ADMIN'].includes(req.user.role)) throw new ApiError(403, 'Only HR/Admin can approve or reject regularization');
}

exports.list = asyncHandler(async (req, res) => {
  const allowed = await getScopedEmployeeIds({ user: req.user, employee: req.employee, resource: 'ATTENDANCE' });
  const requests = await Regularization.find({ tenantId: req.tenantId, employeeId: { $in: allowed } }).populate('employeeId', 'employeeCode firstName lastName reportsTo').sort('-createdAt');
  res.json({ requests });
});

exports.apply = asyncHandler(async (req, res) => {
  const { employee, appliedOnBehalf } = await resolveRequestEmployee(req);
  const { date, requestedCheckIn, requestedCheckOut, reason } = req.body;
  const request = await Regularization.create({ tenantId: req.tenantId, employeeId: employee._id, date, requestedCheckIn, requestedCheckOut, reason, appliedByUserId: req.user._id, appliedOnBehalf });
  res.status(201).json({ request });
});

exports.decision = asyncHandler(async (req, res) => {
  const { status, remarks } = req.body;
  if (!['APPROVED', 'REJECTED'].includes(status)) throw new ApiError(400, 'status must be APPROVED or REJECTED');
  const request = await Regularization.findOne({ _id: req.params.id, tenantId: req.tenantId }).populate('employeeId');
  if (!request) throw new ApiError(404, 'Regularization request not found');
  assertAdminDecision(req);
  if (request.status !== 'PENDING') throw new ApiError(400, 'Request already decided');
  request.status = status;
  request.decidedBy = req.user._id;
  request.decidedAt = new Date();
  request.decisionRemarks = remarks;
  await request.save();

  if (status === 'APPROVED') {
    const attendance = await Attendance.findOneAndUpdate(
      { tenantId: req.tenantId, employeeId: request.employeeId._id, date: startOfDay(request.date) },
      { checkIn: request.requestedCheckIn, checkOut: request.requestedCheckOut, status: 'PRESENT', source: 'OVERRIDE', overrideRemarks: `Regularized: ${request.reason || ''}`, overrideBy: req.user._id, regularizationId: request._id },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    await evaluateAttendanceRecord(attendance);
  }
  res.json({ request });
});
