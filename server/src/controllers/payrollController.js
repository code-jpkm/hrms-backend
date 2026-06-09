const PDFDocument = require('pdfkit');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/apiError');
const Employee = require('../models/Employee');
const Attendance = require('../models/Attendance');
const Holiday = require('../models/Holiday');
const PayrollRule = require('../models/PayrollRule');
const PayrollRun = require('../models/PayrollRun');
const SalaryMaster = require('../models/SalaryMaster');
const SalarySlip = require('../models/SalarySlip');
const PayslipTemplate = require('../models/PayslipTemplate');
const RuleAudit = require('../models/RuleAudit');
const { monthRange, eachDate, startOfDay } = require('../utils/date');
const { calculateSalary, roundMoney } = require('../utils/salary');
const { getActiveSalaryMastersMap } = require('../services/salaryMasterService');
const { getScopedEmployeeIds } = require('../services/scopeService');
const { writePayslipPdfToStream, payslipPdfBuffer, getActivePayslipTemplate } = require('../services/payslipPdfService');
const { sendEmail, sendWhatsapp } = require('../services/notificationService');
const { randomToken, hashToken } = require('../utils/security');
const env = require('../config/env');
const { hasAbility } = require('../middleware/auth');

async function attendanceStatsFor(employee, month, tenantId) {
  const { from, to } = monthRange(month);
  const allDates = eachDate(from, to);
  const holidays = await Holiday.find({ tenantId, date: { $gte: from, $lte: to } });
  const holidayKeys = new Set(holidays.map((h) => startOfDay(h.date).toISOString()));
  const workingDates = allDates.filter((d) => d.getDay() !== 0 && !holidayKeys.has(startOfDay(d).toISOString()));
  const attendance = await Attendance.find({ tenantId, employeeId: employee._id, date: { $gte: from, $lte: to } });
  const payableStatuses = new Set(['PRESENT', 'WFH', 'LEAVE', 'HOLIDAY']);
  const basePayableDays = attendance.filter((a) => payableStatuses.has(a.status)).length + attendance.filter((a) => a.status === 'HALF_DAY').length * 0.5;
  const attendanceLopDays = attendance.reduce((sum, a) => sum + Number(a.lopDays || 0), 0);
  const payableDays = Math.max(0, Math.min(basePayableDays - attendanceLopDays, workingDates.length));
  return {
    workingDays: workingDates.length,
    payableDays,
    presentDays: attendance.filter((a) => a.status === 'PRESENT').length,
    halfDays: attendance.filter((a) => a.status === 'HALF_DAY').length,
    wfhDays: attendance.filter((a) => a.status === 'WFH').length,
    leaveDays: attendance.filter((a) => a.status === 'LEAVE').length,
    attendanceLopDays,
    lateCount: attendance.filter((a) => Number(a.lateMinutes || 0) > 0).length,
    earlyLeaveCount: attendance.filter((a) => Number(a.earlyLeaveMinutes || 0) > 0).length,
    absentDays: Math.max(workingDates.length - payableDays, 0)
  };
}

function csvEscape(value) {
  const text = value === undefined || value === null ? '' : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

async function salarySheetRows(req, runId) {
  const run = await PayrollRun.findOne({ _id: runId, tenantId: req.tenantId });
  if (!run) throw new ApiError(404, 'Payroll run not found');
  const slips = await SalarySlip.find({ tenantId: req.tenantId, payrollRunId: run._id }).populate('employeeId', 'employeeCode firstName lastName department designation');
  const rows = slips.map((s) => ({
    employeeCode: s.employeeId?.employeeCode || '',
    name: `${s.employeeId?.firstName || ''} ${s.employeeId?.lastName || ''}`.trim(),
    department: s.employeeId?.department || '',
    designation: s.employeeId?.designation || '',
    payableDays: s.attendanceStats?.payableDays || 0,
    basic: s.earnings?.basic || 0,
    hra: s.earnings?.hra || 0,
    conveyance: s.earnings?.conveyance || 0,
    specialAllowance: s.earnings?.specialAllowance || 0,
    gross: s.earnings?.proratedGross || 0,
    pf: s.deductions?.pf || 0,
    esi: s.deductions?.esi || 0,
    ptax: s.deductions?.ptax || 0,
    totalDeductions: s.deductions?.total || 0,
    netPay: s.netPay || 0
  }));
  return { run, rows };
}


function n(value) { return Number(value || 0); }
function normalizeSalaryMasterBody(body) {
  const srcEarnings = body.earnings || {};
  const srcDeductions = body.deductions || {};
  const earnings = {
    basic: n(srcEarnings.basic ?? body.basic),
    hra: n(srcEarnings.hra ?? body.hra),
    conveyance: n(srcEarnings.conveyance ?? body.conveyance),
    specialAllowance: n(srcEarnings.specialAllowance ?? body.specialAllowance),
    otherEarnings: n(srcEarnings.otherEarnings ?? body.otherEarnings)
  };
  const deductions = {
    pf: n(srcDeductions.pf ?? body.pf),
    esi: n(srcDeductions.esi ?? body.esi),
    ptax: n(srcDeductions.ptax ?? body.ptax),
    otherDeductions: n(srcDeductions.otherDeductions ?? body.otherDeductions)
  };
  const grossSalary = earnings.basic + earnings.hra + earnings.conveyance + earnings.specialAllowance + earnings.otherEarnings;
  const totalDeductions = deductions.pf + deductions.esi + deductions.ptax + deductions.otherDeductions;
  return {
    employeeId: body.employeeId,
    effectiveMonth: body.effectiveMonth,
    earnings,
    deductions,
    grossSalary,
    totalDeductions,
    netSalary: grossSalary - totalDeductions,
    calculationMode: body.calculationMode || 'MANUAL',
    notes: body.notes || '',
    locked: Boolean(body.locked)
  };
}

exports.salaryMasters = asyncHandler(async (req, res) => {
  const q = { tenantId: req.tenantId };
  if (req.query.employeeId) q.employeeId = req.query.employeeId;
  if (req.query.effectiveMonth) q.effectiveMonth = req.query.effectiveMonth;
  if (req.query.activeAt) q.effectiveMonth = { $lte: req.query.activeAt };
  let masters = await SalaryMaster.find(q).populate('employeeId', 'employeeCode firstName lastName department designation').sort('employeeId -effectiveMonth -updatedAt');
  if (req.query.activeAt) {
    const seen = new Set();
    masters = masters.filter((m) => {
      const key = String(m.employeeId?._id || m.employeeId);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  res.json({ salaryMasters: masters });
});

exports.upsertSalaryMaster = asyncHandler(async (req, res) => {
  const payload = normalizeSalaryMasterBody(req.body);
  if (!payload.employeeId) throw new ApiError(400, 'Employee is required');
  if (!/^\d{4}-\d{2}$/.test(payload.effectiveMonth || '')) throw new ApiError(400, 'Effective month must be YYYY-MM');
  const employee = await Employee.findOne({ _id: payload.employeeId, tenantId: req.tenantId });
  if (!employee) throw new ApiError(404, 'Employee not found');
  const before = await SalaryMaster.findOne({ tenantId: req.tenantId, employeeId: payload.employeeId, effectiveMonth: payload.effectiveMonth }).lean();
  if (before?.locked && req.user.role !== 'SUPER_ADMIN') throw new ApiError(403, 'This salary master is locked. Only super admin can change it.');
  const master = await SalaryMaster.findOneAndUpdate(
    { tenantId: req.tenantId, employeeId: payload.employeeId, effectiveMonth: payload.effectiveMonth },
    { ...payload, tenantId: req.tenantId, updatedBy: req.user._id, ...(before ? {} : { createdBy: req.user._id }) },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
  ).populate('employeeId', 'employeeCode firstName lastName department designation');

  // Keep old employee.salary fields in sync so old screens still show basic/gross.
  employee.salary = {
    ...(employee.salary || {}),
    basic: master.earnings.basic,
    hra: master.earnings.hra,
    conveyance: master.earnings.conveyance,
    specialAllowance: master.earnings.specialAllowance,
    allowances: master.earnings.otherEarnings,
    gross: master.grossSalary,
    pfNumber: employee.salary?.pfNumber,
    esiNumber: employee.salary?.esiNumber,
    pan: employee.salary?.pan,
    bankAccountLast4: employee.salary?.bankAccountLast4
  };
  await employee.save();
  await RuleAudit.create({ tenantId: req.tenantId, module: 'SALARY_MASTER', action: before ? 'UPDATE_SALARY_MASTER' : 'CREATE_SALARY_MASTER', targetId: String(master._id), before, after: master.toObject(), reason: payload.notes || 'Manual salary master change', changedBy: req.user._id });
  res.status(before ? 200 : 201).json({ salaryMaster: master });
});

exports.bulkUpsertSalaryMasters = asyncHandler(async (req, res) => {
  const rows = req.body.rows || [];
  if (!Array.isArray(rows) || !rows.length) throw new ApiError(400, 'rows array is required');
  const results = [];
  for (const row of rows) {
    const code = String(row.employeeCode || row.code || '').trim();
    const employee = await Employee.findOne({ tenantId: req.tenantId, employeeCode: code });
    if (!employee) {
      results.push({ employeeCode: code, status: 'SKIPPED', reason: 'Employee not found' });
      continue;
    }
    const payload = normalizeSalaryMasterBody({ ...row, employeeId: employee._id });
    if (!/^\d{4}-\d{2}$/.test(payload.effectiveMonth || '')) {
      results.push({ employeeCode: code, status: 'SKIPPED', reason: 'effectiveMonth must be YYYY-MM' });
      continue;
    }
    const master = await SalaryMaster.findOneAndUpdate(
      { tenantId: req.tenantId, employeeId: employee._id, effectiveMonth: payload.effectiveMonth },
      { ...payload, tenantId: req.tenantId, updatedBy: req.user._id },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
    );
    employee.salary = { ...(employee.salary || {}), basic: master.earnings.basic, hra: master.earnings.hra, conveyance: master.earnings.conveyance, specialAllowance: master.earnings.specialAllowance, allowances: master.earnings.otherEarnings, gross: master.grossSalary };
    await employee.save();
    results.push({ employeeCode: code, status: 'SAVED', grossSalary: master.grossSalary, netSalary: master.netSalary });
  }
  res.json({ saved: results.filter((r) => r.status === 'SAVED').length, results });
});

exports.deleteSalaryMaster = asyncHandler(async (req, res) => {
  const master = await SalaryMaster.findOne({ _id: req.params.id, tenantId: req.tenantId });
  if (!master) throw new ApiError(404, 'Salary master not found');
  if (master.locked && req.user.role !== 'SUPER_ADMIN') throw new ApiError(403, 'This salary master is locked. Only super admin can delete it.');
  await RuleAudit.create({ tenantId: req.tenantId, module: 'SALARY_MASTER', action: 'DELETE_SALARY_MASTER', targetId: String(master._id), before: master.toObject(), reason: req.body?.reason || 'Salary master deleted', changedBy: req.user._id });
  await master.deleteOne();
  res.json({ deleted: true });
});


exports.rules = asyncHandler(async (req, res) => {
  const rules = await PayrollRule.find({ tenantId: req.tenantId }).sort('-active');
  res.json({ rules });
});

exports.upsertRule = asyncHandler(async (req, res) => {
  const before = await PayrollRule.findOne({ tenantId: req.tenantId, active: true }).lean();
  const rule = await PayrollRule.findOneAndUpdate({ tenantId: req.tenantId, active: true }, { ...req.body, tenantId: req.tenantId, active: true }, { upsert: true, new: true, setDefaultsOnInsert: true });
  await RuleAudit.create({ tenantId: req.tenantId, module: 'PAYROLL', action: 'SAVE_PAYROLL_RULE', before, after: rule.toObject(), reason: req.body.notes || req.body.changeReason || 'Manual payroll statutory/deduction rule change', changedBy: req.user._id });
  res.json({ rule });
});

exports.runs = asyncHandler(async (req, res) => {
  const runs = await PayrollRun.find({ tenantId: req.tenantId }).sort('-month');
  res.json({ runs });
});

exports.runPayroll = asyncHandler(async (req, res) => {
  const { month } = req.body;
  if (!/^\d{4}-\d{2}$/.test(month || '')) throw new ApiError(400, 'month must be YYYY-MM');
  const rule = await PayrollRule.findOne({ tenantId: req.tenantId, active: true });
  if (!rule) throw new ApiError(400, 'Create a payroll rule first');
  const employees = await Employee.find({ tenantId: req.tenantId, status: { $ne: 'OFFBOARDED' } });
  const run = await PayrollRun.findOneAndUpdate(
    { tenantId: req.tenantId, month },
    { tenantId: req.tenantId, month, generatedBy: req.user._id, status: 'DRAFT' },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  let grossTotal = 0;
  let deductionTotal = 0;
  let netTotal = 0;
  const slips = [];
  const salaryMasterMap = await getActiveSalaryMastersMap({ tenantId: req.tenantId, employeeIds: employees.map((e) => e._id), month });
  for (const employee of employees) {
    const stats = await attendanceStatsFor(employee, month, req.tenantId);
    const salaryMaster = salaryMasterMap.get(String(employee._id));
    const calc = calculateSalary({ employee, attendanceStats: stats, rule, salaryMaster });
    const earnings = { basic: calc.basic, hra: calc.hra, conveyance: calc.conveyance, specialAllowance: calc.specialAllowance, otherEarnings: calc.otherEarnings, gross: calc.gross, proratedGross: calc.proratedGross, custom: calc.customEarnings || {} };
    const slip = await SalarySlip.findOneAndUpdate(
      { tenantId: req.tenantId, employeeId: employee._id, month },
      { tenantId: req.tenantId, payrollRunId: run._id, employeeId: employee._id, month, attendanceStats: stats, earnings, deductions: calc.deductions, salaryMasterId: calc.salaryMasterId, salaryMasterEffectiveMonth: calc.salaryMasterEffectiveMonth, netPay: calc.netPay, generatedAt: new Date() },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    grossTotal += calc.proratedGross;
    deductionTotal += calc.deductions.total;
    netTotal += calc.netPay;
    slips.push(slip);
  }
  run.summary = { employeeCount: employees.length, grossTotal: roundMoney(grossTotal), deductionTotal: roundMoney(deductionTotal), netTotal: roundMoney(netTotal) };
  await run.save();
  res.status(201).json({ run, slips });
});

exports.slips = asyncHandler(async (req, res) => {
  const allowed = await getScopedEmployeeIds({ user: req.user, employee: req.employee, resource: 'SALARY' });
  const q = { tenantId: req.tenantId, employeeId: { $in: allowed } };
  if (req.query.month) q.month = req.query.month;
  if (req.query.employeeId) {
    if (!allowed.includes(String(req.query.employeeId))) throw new ApiError(403, 'Salary slip is outside your scope');
    q.employeeId = req.query.employeeId;
  }
  const slips = await SalarySlip.find(q).populate('employeeId', 'employeeCode firstName lastName department designation email phone salary').sort('-month');
  res.json({ slips });
});

exports.salarySheet = asyncHandler(async (req, res) => {
  const { run, rows } = await salarySheetRows(req, req.params.runId);
  res.json({ month: run.month, summary: run.summary, rows });
});

exports.salarySheetCsv = asyncHandler(async (req, res) => {
  const { run, rows } = await salarySheetRows(req, req.params.runId);
  const headers = ['Employee Code', 'Name', 'Department', 'Designation', 'Payable Days', 'Basic', 'HRA', 'Conveyance', 'Special Allowance', 'Gross', 'PF', 'ESI', 'PTax', 'Total Deductions', 'Net Pay'];
  const body = rows.map((r) => [r.employeeCode, r.name, r.department, r.designation, r.payableDays, r.basic, r.hra, r.conveyance, r.specialAllowance, r.gross, r.pf, r.esi, r.ptax, r.totalDeductions, r.netPay].map(csvEscape).join(','));
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename=salary-sheet-${run.month}.csv`);
  res.send([headers.join(','), ...body].join('\n'));
});

exports.salarySheetPdf = asyncHandler(async (req, res) => {
  const { run, rows } = await salarySheetRows(req, req.params.runId);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename=salary-sheet-${run.month}.pdf`);
  const doc = new PDFDocument({ margin: 30, size: 'A4', layout: 'landscape' });
  doc.pipe(res);
  doc.fontSize(16).text(`Salary Sheet - ${run.month}`, { align: 'center' });
  doc.moveDown(0.5);
  doc.fontSize(9).text(`Employees: ${run.summary?.employeeCount || rows.length}    Gross: Rs. ${run.summary?.grossTotal || 0}    Deductions: Rs. ${run.summary?.deductionTotal || 0}    Net: Rs. ${run.summary?.netTotal || 0}`);
  doc.moveDown(0.8);
  const cols = [30, 85, 175, 255, 330, 370, 420, 470, 530, 600, 650, 700, 745, 790];
  const heads = ['Code', 'Name', 'Dept', 'Days', 'Basic', 'HRA', 'Conv', 'Spl', 'Gross', 'PF', 'ESI', 'PTax', 'Deduct', 'Net'];
  let y = doc.y;
  doc.fontSize(8).font('Helvetica-Bold');
  heads.forEach((h, i) => doc.text(h, cols[i], y, { width: i === 1 ? 100 : 60 }));
  doc.font('Helvetica');
  y += 16;
  for (const r of rows) {
    if (y > 550) { doc.addPage(); y = 30; }
    const vals = [r.employeeCode, r.name, r.department, r.payableDays, r.basic, r.hra, r.conveyance, r.specialAllowance, r.gross, r.pf, r.esi, r.ptax, r.totalDeductions, r.netPay];
    vals.forEach((v, i) => doc.text(String(v ?? ''), cols[i], y, { width: i === 1 ? 85 : 48 }));
    y += 15;
  }
  doc.end();
});

async function findScopedSlip(req, slipId) {
  const slip = await SalarySlip.findOne({ _id: slipId, tenantId: req.tenantId }).populate('employeeId').populate('payrollRunId');
  if (!slip) throw new ApiError(404, 'Salary slip not found');
  const allowed = await getScopedEmployeeIds({ user: req.user, employee: req.employee, resource: 'SALARY' });
  if (!allowed.includes(String(slip.employeeId._id))) throw new ApiError(403, 'Salary slip is outside your scope');
  return slip;
}

exports.slipPdf = asyncHandler(async (req, res) => {
  const slip = await findScopedSlip(req, req.params.id);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="salary-slip-${slip.employeeId.employeeCode}-${slip.month}.pdf"`);
  await writePayslipPdfToStream({ tenantId: req.tenantId, slip, stream: res });
});

exports.publicSlipPdf = asyncHandler(async (req, res) => {
  const slip = await SalarySlip.findById(req.params.id).populate('employeeId').populate('payrollRunId');
  if (!slip || !req.query.token || !slip.shareTokenHash || slip.shareTokenExpiresAt < new Date()) throw new ApiError(404, 'Salary slip link expired or invalid');
  if (hashToken(req.query.token) !== slip.shareTokenHash) throw new ApiError(404, 'Salary slip link expired or invalid');
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="salary-slip-${slip.employeeId.employeeCode}-${slip.month}.pdf"`);
  await writePayslipPdfToStream({ tenantId: slip.tenantId, slip, stream: res });
});

exports.template = asyncHandler(async (req, res) => {
  const { template } = await getActivePayslipTemplate(req.tenantId);
  res.json({ template });
});

exports.saveTemplate = asyncHandler(async (req, res) => {
  const before = await PayslipTemplate.findOne({ tenantId: req.tenantId, active: true }).lean();
  await PayslipTemplate.updateMany({ tenantId: req.tenantId }, { active: false });
  const template = await PayslipTemplate.create({ ...req.body, tenantId: req.tenantId, active: true });
  await RuleAudit.create({ tenantId: req.tenantId, module: 'PAYSLIP', action: 'SAVE_PAYSLIP_TEMPLATE', before, after: template.toObject(), reason: req.body.changeReason || 'Manual payslip PDF format change', changedBy: req.user._id });
  res.status(201).json({ template });
});

exports.adjustSlip = asyncHandler(async (req, res) => {
  const slip = await findScopedSlip(req, req.params.id);
  if (!['SUPER_ADMIN', 'HR_ADMIN'].includes(req.user.role) && !hasAbility(req.user, 'PAYROLL', 'ADJUST')) throw new ApiError(403, 'Only permitted users can adjust slips');
  const { earningsAdjustment = 0, deductionAdjustment = 0, reason = '' } = req.body;
  const before = slip.toObject();
  slip.manualAdjustments = { earningsAdjustment: Number(earningsAdjustment || 0), deductionAdjustment: Number(deductionAdjustment || 0), reason, adjustedBy: req.user._id, adjustedAt: new Date() };
  slip.netPay = roundMoney(Number(slip.netPay || 0) + Number(earningsAdjustment || 0) - Number(deductionAdjustment || 0));
  await slip.save();
  await RuleAudit.create({ tenantId: req.tenantId, module: 'PAYROLL', action: 'SALARY_SLIP_MANUAL_ADJUSTMENT', targetId: String(slip._id), before, after: slip.toObject(), reason, changedBy: req.user._id });
  res.json({ slip });
});

exports.shareSlips = asyncHandler(async (req, res) => {
  const { month, employeeIds = [], salarySlipIds = [], channels = { email: true, whatsapp: true }, message = '' } = req.body;
  const q = { tenantId: req.tenantId };
  if (salarySlipIds.length) q._id = { $in: salarySlipIds };
  if (employeeIds.length) q.employeeId = { $in: employeeIds };
  if (month) q.month = month;
  if (!salarySlipIds.length && !employeeIds.length) throw new ApiError(400, 'Select at least one employee or salary slip');
  const slips = await SalarySlip.find(q).populate('employeeId', 'employeeCode firstName lastName email phone salary department designation');
  const results = [];
  for (const slip of slips) {
    const employee = slip.employeeId;
    const token = randomToken(24);
    slip.shareTokenHash = hashToken(token);
    slip.shareTokenExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    slip.lastSharedAt = new Date();
    slip.sharedBy = req.user._id;
    slip.sharedChannels = [];
    const link = `${env.publicApiUrl}/api/payroll/public/slips/${slip._id}/pdf?token=${encodeURIComponent(token)}`;
    const pdf = await payslipPdfBuffer({ tenantId: req.tenantId, slip });
    const name = `${employee.firstName || ''} ${employee.lastName || ''}`.trim();
    const baseText = message || `Dear ${name}, your salary slip for ${slip.month} is ready.`;
    const logs = [];
    if (channels.email !== false) {
      logs.push(await sendEmail({
        tenantId: req.tenantId,
        to: employee.email,
        subject: `Salary slip for ${slip.month}`,
        body: `${baseText}\n\nA PDF copy is attached. You can also download it from: ${link}`,
        attachments: [{ filename: `salary-slip-${employee.employeeCode}-${slip.month}.pdf`, content: pdf }]
      }));
      slip.sharedChannels.push('EMAIL');
    }
    if (channels.whatsapp !== false) {
      logs.push(await sendWhatsapp({ tenantId: req.tenantId, to: employee.phone, body: `${baseText}\nDownload PDF: ${link}` }));
      slip.sharedChannels.push('WHATSAPP');
    }
    await slip.save();
    results.push({ slipId: slip._id, employeeCode: employee.employeeCode, link, logs });
  }
  res.json({ shared: results.length, results });
});
