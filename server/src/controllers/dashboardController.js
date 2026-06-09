const asyncHandler = require('../utils/asyncHandler');
const Employee = require('../models/Employee');
const Attendance = require('../models/Attendance');
const LeaveRequest = require('../models/LeaveRequest');
const Regularization = require('../models/Regularization');
const Holiday = require('../models/Holiday');
const PayrollRun = require('../models/PayrollRun');
const { startOfDay, endOfDay } = require('../utils/date');
const { getScopedEmployeeIds } = require('../services/scopeService');

exports.summary = asyncHandler(async (req, res) => {
  const scoped = await getScopedEmployeeIds({ user: req.user, employee: req.employee, resource: 'EMPLOYEE_PROFILE' });
  const today = new Date();
  const employeeCount = await Employee.countDocuments({ tenantId: req.tenantId, status: { $ne: 'OFFBOARDED' }, _id: { $in: scoped } });
  const attendanceToday = await Attendance.countDocuments({ tenantId: req.tenantId, employeeId: { $in: scoped }, date: { $gte: startOfDay(today), $lte: endOfDay(today) }, status: { $in: ['PRESENT', 'WFH'] } });
  const pendingLeaves = await LeaveRequest.countDocuments({ tenantId: req.tenantId, status: 'PENDING' });
  const pendingRegularizations = await Regularization.countDocuments({ tenantId: req.tenantId, status: 'PENDING' });
  const upcomingHolidays = await Holiday.find({ tenantId: req.tenantId, date: { $gte: startOfDay(today) } }).sort('date').limit(5);
  const payrollRuns = await PayrollRun.find({ tenantId: req.tenantId }).sort('-month').limit(3);
  const allEmployees = await Employee.find({ tenantId: req.tenantId, status: { $ne: 'OFFBOARDED' } });
  const birthdaysToday = allEmployees.filter((e) => e.dateOfBirth && e.dateOfBirth.getDate() === today.getDate() && e.dateOfBirth.getMonth() === today.getMonth());
  res.json({ employeeCount, attendanceToday, pendingLeaves, pendingRegularizations, upcomingHolidays, payrollRuns, birthdaysToday });
});
