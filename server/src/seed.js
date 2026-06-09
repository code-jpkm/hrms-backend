const mongoose = require('mongoose');
const connectDb = require('./config/db');
const Tenant = require('./models/Tenant');
const User = require('./models/User');
const Employee = require('./models/Employee');
const LeavePolicy = require('./models/LeavePolicy');
const LeaveBalance = require('./models/LeaveBalance');
const Holiday = require('./models/Holiday');
const Shift = require('./models/Shift');
const ShiftAssignment = require('./models/ShiftAssignment');
const PayrollRule = require('./models/PayrollRule');
const SalaryMaster = require('./models/SalaryMaster');
const AccessGrant = require('./models/AccessGrant');
const Attendance = require('./models/Attendance');
const BiometricDevice = require('./models/BiometricDevice');
const PayslipTemplate = require('./models/PayslipTemplate');
const AttendancePolicy = require('./models/AttendancePolicy');
const ProbationReview = require('./models/ProbationReview');

async function upsertUser(tenantId, name, email, role) {
  let user = await User.findOne({ tenantId, email });
  if (!user) user = await User.create({ tenantId, name, email, role, password: 'password123', phone: '9999999999' });
  return user;
}

async function upsertEmployee(tenantId, user, data) {
  let employee = await Employee.findOne({ tenantId, employeeCode: data.employeeCode });
  if (!employee) {
    employee = await Employee.create({ tenantId, userId: user?._id, email: user?.email, ...data });
  } else {
    Object.assign(employee, { userId: user?._id || employee.userId, email: user?.email || employee.email, ...data });
    await employee.save();
  }
  return employee;
}

async function main() {
  await connectDb();
  const oldTenants = await Tenant.find({ code: 'DEMO' }).select('_id');
  const oldTenantIds = oldTenants.map((t) => t._id);
  const demoEmails = ['super@demo.com', 'hr@demo.com', 'manager@demo.com', 'employee@demo.com', 'partha@demo.com', 'sayantan@demo.com', 'trainee@demo.com'];
  if (oldTenantIds.length) {
    await Promise.all([
      User.deleteMany({ $or: [{ tenantId: { $in: oldTenantIds } }, { email: { $in: demoEmails } }] }),
      Employee.deleteMany({ tenantId: { $in: oldTenantIds } }),
      LeavePolicy.deleteMany({ tenantId: { $in: oldTenantIds } }),
      LeaveBalance.deleteMany({ tenantId: { $in: oldTenantIds } }),
      Holiday.deleteMany({ tenantId: { $in: oldTenantIds } }),
      Shift.deleteMany({ tenantId: { $in: oldTenantIds } }),
      ShiftAssignment.deleteMany({ tenantId: { $in: oldTenantIds } }),
      PayrollRule.deleteMany({ tenantId: { $in: oldTenantIds } }),
      SalaryMaster.deleteMany({ tenantId: { $in: oldTenantIds } }),
      AccessGrant.deleteMany({ tenantId: { $in: oldTenantIds } }),
      Attendance.deleteMany({ tenantId: { $in: oldTenantIds } }),
      BiometricDevice.deleteMany({ tenantId: { $in: oldTenantIds } }),
      PayslipTemplate.deleteMany({ tenantId: { $in: oldTenantIds } }),
      AttendancePolicy.deleteMany({ tenantId: { $in: oldTenantIds } }),
      ProbationReview.deleteMany({ tenantId: { $in: oldTenantIds } })
    ]);
  } else {
    await User.deleteMany({ email: { $in: demoEmails } });
  }
  await Tenant.deleteMany({ code: 'DEMO' });
  const tenant = await Tenant.create({
    name: 'Demo HRMS Pvt Ltd',
    code: 'DEMO',
    sites: [
      { name: 'Kolkata Office', lat: 22.5726, lng: 88.3639, radiusMeters: 250, type: 'OFFICE' },
      { name: 'Factory Unit', lat: 22.6758, lng: 88.3700, radiusMeters: 350, type: 'FACTORY' }
    ],
    salarySlipFormat: { companyAddress: 'Kolkata, West Bengal', footerText: 'Computer generated salary slip.' }
  });

  const superUser = await upsertUser(tenant._id, 'Super Admin', 'super@demo.com', 'SUPER_ADMIN');
  const hrUser = await upsertUser(tenant._id, 'HR Admin', 'hr@demo.com', 'HR_ADMIN');
  const managerUser = await upsertUser(tenant._id, 'Factory Manager', 'manager@demo.com', 'MANAGER');
  const employeeUser = await upsertUser(tenant._id, 'Normal Employee', 'employee@demo.com', 'EMPLOYEE');
  const parthaUser = await upsertUser(tenant._id, 'Partha Sir', 'partha@demo.com', 'EMPLOYEE');
  const sayantanUser = await upsertUser(tenant._id, 'Sayantan Mondal', 'sayantan@demo.com', 'EMPLOYEE');

  const superEmp = await upsertEmployee(tenant._id, superUser, { employeeCode: 'ADM001', firstName: 'Super', lastName: 'Admin', department: 'Admin', designation: 'Owner', dateOfBirth: new Date('1988-01-05'), dateOfJoining: new Date('2020-01-01'), status: 'CONFIRMED', probation: { enabled: false, status: 'NOT_APPLICABLE' }, salary: { basic: 60000, hra: 20000, allowances: 20000, gross: 100000 } });
  const hrEmp = await upsertEmployee(tenant._id, hrUser, { employeeCode: 'OFC001', firstName: 'HR', lastName: 'Admin', department: 'HR', designation: 'HR Manager', reportsTo: superEmp._id, canUseGeofencing: true, dateOfBirth: new Date('1991-06-10'), dateOfJoining: new Date('2021-02-01'), status: 'CONFIRMED', probation: { enabled: false, status: 'NOT_APPLICABLE' }, biometric: { code: 'OFC001' }, salary: { basic: 35000, hra: 12000, allowances: 8000, gross: 55000 } });
  const managerEmp = await upsertEmployee(tenant._id, managerUser, { employeeCode: 'FAC001', firstName: 'Factory', lastName: 'Manager', department: 'Factory', designation: 'Manager', reportsTo: hrEmp._id, canUseGeofencing: true, dateOfBirth: new Date('1989-09-18'), dateOfJoining: new Date('2021-04-01'), status: 'CONFIRMED', probation: { enabled: false, status: 'NOT_APPLICABLE' }, biometric: { code: 'FAC001' }, salary: { basic: 30000, hra: 10000, allowances: 7000, gross: 47000 } });
  const emp = await upsertEmployee(tenant._id, employeeUser, { employeeCode: 'FAC002', firstName: 'Normal', lastName: 'Employee', department: 'Factory', designation: 'Operator', reportsTo: managerEmp._id, canUseGeofencing: true, dateOfBirth: new Date('1996-05-30'), employeeCategory: 'WAGES', employmentType: 'EXPERIENCED', previousExperienceYears: 3, previousCompany: 'Previous Factory', dateOfJoining: new Date('2022-03-01'), status: 'CONFIRMED', probation: { enabled: false, status: 'NOT_APPLICABLE' }, biometric: { code: 'FAC002' }, salary: { basic: 15000, hra: 5000, allowances: 3000, gross: 23000 } });
  const partha = await upsertEmployee(tenant._id, parthaUser, { employeeCode: 'OFC002', firstName: 'Partha', lastName: 'Sir', department: 'Management', designation: 'Director', reportsTo: superEmp._id, canUseAnywhereAttendance: true, canUseGeofencing: true, dateOfBirth: new Date('1980-11-02'), dateOfJoining: new Date('2020-01-01'), status: 'CONFIRMED', probation: { enabled: false, status: 'NOT_APPLICABLE' }, biometric: { code: 'OFC002' }, salary: { basic: 70000, hra: 25000, allowances: 25000, gross: 120000 } });

  const traineeUser = await upsertUser(tenant._id, 'Probation Trainee', 'trainee@demo.com', 'EMPLOYEE');
  const probationEnd = new Date(); probationEnd.setDate(probationEnd.getDate() + 3);
  const trainee = await upsertEmployee(tenant._id, traineeUser, { employeeCode: 'FAC003', firstName: 'Probation', lastName: 'Trainee', department: 'Factory', designation: 'Trainee Operator', reportsTo: managerEmp._id, employeeCategory: 'WAGES', employmentType: 'FRESHER', canUseGeofencing: true, dateOfBirth: new Date('2001-04-02'), dateOfJoining: new Date(new Date().setMonth(new Date().getMonth() - 6)), biometric: { code: 'FAC003' }, salary: { basic: 12000, hra: 3000, allowances: 2000, gross: 17000 }, probation: { enabled: true, months: 6, endDate: probationEnd, status: 'CONFIRMATION_DUE' } });
  await ProbationReview.create({ tenantId: tenant._id, employeeId: trainee._id, managerEmployeeId: managerEmp._id, dueDate: probationEnd, status: 'PENDING_MANAGER' });

  const sayantan = await upsertEmployee(tenant._id, sayantanUser, { employeeCode: 'OFC003', firstName: 'Sayantan', lastName: 'Mondal', department: 'IT', designation: 'System Admin', reportsTo: partha._id, canUseAnywhereAttendance: true, canUseGeofencing: true, dateOfBirth: new Date('1994-08-15'), dateOfJoining: new Date('2023-01-01'), status: 'CONFIRMED', probation: { enabled: false, status: 'NOT_APPLICABLE' }, biometric: { code: 'OFC003' }, salary: { basic: 45000, hra: 15000, allowances: 10000, gross: 70000 } });

  const salaryRows = [
    [superEmp, 60000, 20000, 5000, 15000, 1800, 0, 200],
    [hrEmp, 35000, 12000, 1600, 6400, 1800, 0, 200],
    [managerEmp, 30000, 10000, 1600, 5400, 1800, 0, 200],
    [emp, 15000, 5000, 1600, 1400, 1800, 172.5, 200],
    [partha, 70000, 25000, 5000, 20000, 1800, 0, 200],
    [sayantan, 45000, 15000, 2000, 8000, 1800, 0, 200],
    [trainee, 12000, 3000, 1000, 1000, 1440, 127.5, 200]
  ];
  for (const [employee, basic, hra, conveyance, specialAllowance, pf, esi, ptax] of salaryRows) {
    await SalaryMaster.create({
      tenantId: tenant._id,
      employeeId: employee._id,
      effectiveMonth: '2026-01',
      earnings: { basic, hra, conveyance, specialAllowance, otherEarnings: 0 },
      deductions: { pf, esi, ptax, otherDeductions: 0 },
      calculationMode: 'MANUAL',
      notes: 'Demo salary master',
      createdBy: hrUser._id,
      updatedBy: hrUser._id
    });
  }

  await LeavePolicy.create({ tenantId: tenant._id, leaveType: 'EL', monthlyAccrual: 2, yearlyLimit: 24, carryForward: true });
  await LeavePolicy.create({ tenantId: tenant._id, leaveType: 'SL', monthlyAccrual: 0, yearlyLimit: 12, carryForward: false });
  await LeavePolicy.create({ tenantId: tenant._id, leaveType: 'CL', monthlyAccrual: 0, yearlyLimit: 12, carryForward: false });
  await LeavePolicy.create({ tenantId: tenant._id, leaveType: 'COMP_OFF', monthlyAccrual: 0, yearlyLimit: 12, carryForward: true });
  for (const e of [superEmp, hrEmp, managerEmp, emp, partha, sayantan, trainee]) {
    await LeaveBalance.create({ tenantId: tenant._id, employeeId: e._id, leaveType: 'EL', accrued: 6, used: 0, manualAdjusted: 0, carriedForward: 0 });
  }

  const shift = await Shift.create({ tenantId: tenant._id, name: 'General Shift', startTime: '09:30', endTime: '18:30', durationMinutes: 540, graceMinutes: 15, fullDayMinutes: 480, halfDayMinutes: 240, weeklyOffDays: [0] });
  await Shift.create({ tenantId: tenant._id, name: 'Night Shift 20:00-08:00', startTime: '20:00', endTime: '08:00', crossesMidnight: true, durationMinutes: 720, graceMinutes: 15, fullDayMinutes: 480, halfDayMinutes: 240, weeklyOffDays: [0] });
  await Shift.create({ tenantId: tenant._id, name: '24 Hour Shift 20:00-20:00', startTime: '20:00', endTime: '20:00', crossesMidnight: true, durationMinutes: 1440, graceMinutes: 30, fullDayMinutes: 960, halfDayMinutes: 480, weeklyOffDays: [] });
  for (const e of [hrEmp, managerEmp, emp, partha, sayantan, trainee]) {
    await ShiftAssignment.create({ tenantId: tenant._id, employeeId: e._id, shiftId: shift._id, fromDate: new Date('2026-01-01'), assignedBy: hrUser._id });
  }

  await BiometricDevice.create({ tenantId: tenant._id, name: 'Factory ESSL Machine', vendor: 'ESSL', deviceId: 'FACTORY-ZK-01', locationName: 'Factory', mode: 'PUSH', apiToken: 'factory_device_token', ip: '192.168.1.201', port: 4370, enabled: true, syncEveryMinutes: 5, notes: 'Factory desktop bridge pushes attendance to HRMS every 5 minutes.' });
  await BiometricDevice.create({ tenantId: tenant._id, name: 'Office ESSL Machine', vendor: 'ESSL', deviceId: 'OFFICE-ZK-01', locationName: 'Office', mode: 'PUSH', apiToken: 'office_device_token', ip: '192.168.1.202', port: 4370, enabled: true, syncEveryMinutes: 5, notes: 'Office desktop bridge pushes attendance to HRMS every 5 minutes.' });

  await AttendancePolicy.create({ tenantId: tenant._id, lateGraceMinutes: 15, lateGraceDaysPerMonth: 3, lateLopAfterGraceDays: 0.5, permissionLimitPerMonth: 3, earlyLeaveAllowedMinutes: 10, earlyLeavePermissionRequiredAfterMinutes: 10, earlyLeaveHalfDayAfterMinutes: 90, earlyLeaveLopDays: 0.5, customRules: [{ name: 'More than 120 minutes late = half day LOP', condition: 'LATE_IN_MINUTES_GT', thresholdMinutes: 120, lopDays: 0.5, priority: 50, active: true }] });

  await PayslipTemplate.create({ tenantId: tenant._id, active: true, name: 'Demo Payslip Format', companyName: tenant.name, companyAddress: 'Kolkata, West Bengal', footerText: 'Computer generated salary slip.', primaryColor: '#135799', showAttendanceSummary: true, showBankLast4: true, showPfEsiNumbers: true, earningsLabels: [{ key: 'basic', label: 'Basic' }, { key: 'hra', label: 'HRA' }, { key: 'conveyance', label: 'Conv.' }, { key: 'specialAllowance', label: 'Spl Allowance' }, { key: 'proratedGross', label: 'Gross Payable' }], deductionLabels: [{ key: 'pf', label: 'PF' }, { key: 'esi', label: 'ESI' }, { key: 'ptax', label: 'Professional Tax' }, { key: 'total', label: 'Total Deductions' }] });

  await Holiday.create({ tenantId: tenant._id, name: 'Independence Day', date: new Date('2026-08-15') });
  await Holiday.create({ tenantId: tenant._id, name: 'Durga Puja', date: new Date('2026-10-19') });
  await PayrollRule.create({
    tenantId: tenant._id,
    name: 'Default PF ESI PTAX Rule',
    active: true,
    pf: { enabled: true, employeePercent: 0.12, employerPercent: 0.12, wageCap: 15000, calculationBase: 'BASIC', applyWageCap: true },
    esi: { enabled: true, employeePercent: 0.0075, employerPercent: 0.0325, grossCap: 21000, calculationBase: 'GROSS' },
    ptax: { enabled: true, defaultAmount: 200, slabs: [{ from: 0, to: 10000, amount: 0 }, { from: 10001, to: 15000, amount: 110 }, { from: 15001, to: 9999999, amount: 200 }] }
  });

  await AccessGrant.create({ tenantId: tenant._id, viewerUserId: managerUser._id, resource: 'ATTENDANCE', employeeIds: [emp._id], createdBy: hrUser._id });
  await AccessGrant.create({ tenantId: tenant._id, viewerUserId: managerUser._id, resource: 'SALARY', employeeIds: [], createdBy: hrUser._id });

  const today = new Date();
  for (const e of [hrEmp, managerEmp, emp, partha, sayantan, trainee]) {
    await Attendance.create({ tenantId: tenant._id, employeeId: e._id, date: new Date(today.getFullYear(), today.getMonth(), today.getDate()), checkIn: new Date(today.getFullYear(), today.getMonth(), today.getDate(), 9, 30), checkOut: new Date(today.getFullYear(), today.getMonth(), today.getDate(), 18, 30), status: 'PRESENT', source: e.canUseAnywhereAttendance ? 'ANYWHERE' : 'BIOMETRIC' });
  }

  console.log('Seed complete');
  console.table([
    ['super@demo.com', 'password123'],
    ['hr@demo.com', 'password123'],
    ['manager@demo.com', 'password123'],
    ['employee@demo.com', 'password123'],
    ['partha@demo.com', 'password123'],
    ['sayantan@demo.com', 'password123'],
    ['trainee@demo.com', 'password123']
  ]);
  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error(error);
  await mongoose.disconnect();
  process.exit(1);
});
