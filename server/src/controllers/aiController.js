const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/apiError');
const Employee = require('../models/Employee');
const Shift = require('../models/Shift');
const ShiftAssignment = require('../models/ShiftAssignment');
const AttendancePolicy = require('../models/AttendancePolicy');
const PayrollRule = require('../models/PayrollRule');
const PayslipTemplate = require('../models/PayslipTemplate');
const LeavePolicy = require('../models/LeavePolicy');
const LeaveBalance = require('../models/LeaveBalance');
const LeaveGrant = require('../models/LeaveGrant');
const AiCommandLog = require('../models/AiCommandLog');
const RuleAudit = require('../models/RuleAudit');

function extractDate(prompt, marker) {
  const lower = prompt.toLowerCase();
  const idx = lower.indexOf(marker);
  if (idx === -1) return null;
  const part = prompt.slice(idx);
  const m = part.match(/(20\d{2}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]20\d{2})/);
  if (!m) return null;
  const raw = m[1].replaceAll('/', '-');
  const bits = raw.split('-');
  if (bits[0].length === 4) return raw;
  return `${bits[2]}-${bits[1].padStart(2, '0')}-${bits[0].padStart(2, '0')}`;
}

function extractEmployeeCodes(prompt) {
  const matches = prompt.toUpperCase().match(/\b[A-Z]{2,}\d{3,}\b/g) || [];
  return [...new Set(matches)];
}

function extractNumberBefore(prompt, word, fallback = null) {
  const re = new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(?:days?|day|${word})?\\s*(?:${word})`, 'i');
  const m = prompt.match(re);
  return m ? Number(m[1]) : fallback;
}

function extractPercentAfter(prompt, label) {
  const re = new RegExp(`${label}[^0-9]*(\\d+(?:\\.\\d+)?)\\s*%?`, 'i');
  const m = prompt.match(re);
  if (!m) return undefined;
  const n = Number(m[1]);
  return n > 1 ? n / 100 : n;
}

function extractMoneyAfter(prompt, label) {
  const re = new RegExp(`${label}[^0-9]*(\\d+(?:\\.\\d+)?)`, 'i');
  const m = prompt.match(re);
  return m ? Number(m[1]) : undefined;
}


function cleanMongoDoc(doc) {
  if (!doc) return null;
  const raw = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  const copy = JSON.parse(JSON.stringify(raw));
  delete copy._id;
  delete copy.__v;
  delete copy.createdAt;
  delete copy.updatedAt;
  return copy;
}

async function log({ req, prompt, intent, parsed, result, status = 'SUCCESS', executed = true, error }) {
  await AiCommandLog.create({ tenantId: req.tenantId, prompt, intent, parsed, result, status, executed, error, createdBy: req.user._id });
  return { intent, parsed, result, status, executed, error };
}

async function assignShift(req, prompt, execute) {
  const codes = extractEmployeeCodes(prompt);
  if (!codes.length) throw new ApiError(400, 'AI could not find employee code. Example: FAC001 from 2026-07-01 to 2026-07-31 shift Night');
  const fromDate = extractDate(prompt, 'from') || extractDate(prompt, 'starting');
  const toDate = extractDate(prompt, 'to') || extractDate(prompt, 'until') || fromDate;
  if (!fromDate) throw new ApiError(400, 'AI could not find from date');
  const shiftMatch = prompt.match(/shift\s+(?:will be|is|=|to)?\s*([A-Za-z0-9 _-]+)/i);
  const shiftNameRaw = shiftMatch ? shiftMatch[1].replace(/\s+from\s+.*/i, '').replace(/\s+for\s+.*/i, '').trim() : '';
  if (!shiftNameRaw) throw new ApiError(400, 'AI could not find shift name/code');
  const escapedShift = shiftNameRaw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const shift = await Shift.findOne({ tenantId: req.tenantId, $or: [{ name: new RegExp(escapedShift, 'i') }, { code: new RegExp(escapedShift, 'i') }] });
  if (!shift) throw new ApiError(404, `Shift not found: ${shiftNameRaw}`);
  const employees = await Employee.find({ tenantId: req.tenantId, employeeCode: { $in: codes } });
  const parsed = { employeeCodes: codes, fromDate, toDate, shift: { id: shift._id, name: shift.name, code: shift.code } };
  if (!execute) return { parsed, result: { message: 'Dry run only. No shift assigned.' } };
  const assignments = [];
  for (const emp of employees) {
    const assignment = await ShiftAssignment.create({ tenantId: req.tenantId, employeeId: emp._id, shiftId: shift._id, fromDate, toDate, assignedBy: req.user._id });
    assignments.push({ employeeCode: emp.employeeCode, assignmentId: assignment._id });
  }
  await RuleAudit.create({ tenantId: req.tenantId, module: 'SHIFT', action: 'AI_SHIFT_ASSIGNMENT', after: parsed, reason: prompt, source: 'AI', changedBy: req.user._id });
  return { parsed, result: { assigned: assignments.length, assignments } };
}

async function changeAttendanceRule(req, prompt, execute) {
  const before = await AttendancePolicy.findOne({ tenantId: req.tenantId }).lean();
  const patch = {};
  const lateGrace = prompt.match(/(\d+)\s*(?:min|mins|minutes).*grace/i);
  const graceDays = prompt.match(/(\d+)\s*(?:days?|times?).*(?:grace|late)/i);
  const permissionLimit = prompt.match(/(\d+)\s*(?:permissions?|forms?)/i);
  const lop = prompt.match(/(\d+(?:\.\d+)?)\s*(?:lop|loss of pay)/i);
  const earlyAllowed = prompt.match(/(\d+)\s*(?:min|mins|minutes).*early.*allowed/i);
  const halfAfter = prompt.match(/(?:half day|half-day).*?(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|minutes|min)/i);
  if (lateGrace) patch.lateGraceMinutes = Number(lateGrace[1]);
  if (graceDays) patch.lateGraceDaysPerMonth = Number(graceDays[1]);
  if (permissionLimit) patch.permissionLimitPerMonth = Number(permissionLimit[1]);
  if (lop) patch.lateLopAfterGraceDays = Number(lop[1]);
  if (earlyAllowed) patch.earlyLeaveAllowedMinutes = Number(earlyAllowed[1]);
  if (halfAfter) {
    const val = Number(halfAfter[1]);
    patch.earlyLeaveHalfDayAfterMinutes = /hour|hr/i.test(halfAfter[0]) ? Math.round(val * 60) : val;
  }
  if (/custom rule/i.test(prompt)) {
    patch.$push = { customRules: { name: prompt.slice(0, 80), condition: /early/i.test(prompt) ? 'EARLY_LEAVE_MINUTES_GT' : 'LATE_IN_MINUTES_GT', thresholdMinutes: patch.earlyLeaveHalfDayAfterMinutes || patch.lateGraceMinutes || 0, lopDays: patch.lateLopAfterGraceDays || 0.5, active: true } };
  }
  const parsed = { patch };
  if (!Object.keys(patch).length) throw new ApiError(400, 'AI understood attendance rule intent but could not parse any value. Try: set late grace 15 minutes, grace days 3, permission forms 3, lop 0.5');
  if (!execute) return { parsed, result: { message: 'Dry run only. No attendance rule changed.' } };
  let update;
  if (patch.$push) {
    const { $push, ...setPatch } = patch;
    update = { $set: { ...setPatch, tenantId: req.tenantId, active: true }, $push };
  } else {
    update = { ...patch, tenantId: req.tenantId, active: true };
  }
  const policy = await AttendancePolicy.findOneAndUpdate({ tenantId: req.tenantId }, update, { upsert: true, new: true, setDefaultsOnInsert: true });
  await RuleAudit.create({ tenantId: req.tenantId, module: 'ATTENDANCE', action: 'AI_ATTENDANCE_RULE_CHANGE', before, after: policy.toObject(), reason: prompt, source: 'AI', changedBy: req.user._id });
  return { parsed, result: { policy } };
}

async function grantLeave(req, prompt, execute) {
  const codes = extractEmployeeCodes(prompt);
  const daysMatch = prompt.match(/(?:add|grant|give)\s+(\d+(?:\.\d+)?)/i) || prompt.match(/(\d+(?:\.\d+)?)\s*(?:days?|el|leave|comp)/i);
  const days = daysMatch ? Number(daysMatch[1]) : null;
  let leaveType = 'EL';
  if (/comp\s*off|compoff/i.test(prompt)) leaveType = 'COMP_OFF';
  else if (/sl|sick/i.test(prompt)) leaveType = 'SL';
  else if (/cl|casual/i.test(prompt)) leaveType = 'CL';
  const typeMatch = prompt.match(/leave\s*type\s*([A-Za-z_ -]+)/i);
  if (typeMatch) leaveType = typeMatch[1].trim().toUpperCase().replace(/\s+/g, '_');
  if (!codes.length || !days) throw new ApiError(400, 'Try: add 2 comp off to FAC001 reason worked on Sunday');
  const parsed = { employeeCodes: codes, leaveType, days };
  if (!execute) return { parsed, result: { message: 'Dry run only. No leave granted.' } };
  const employees = await Employee.find({ tenantId: req.tenantId, employeeCode: { $in: codes } });
  const results = [];
  for (const emp of employees) {
    const balance = await LeaveBalance.findOneAndUpdate({ tenantId: req.tenantId, employeeId: emp._id, leaveType }, { $inc: { manualAdjusted: days }, $setOnInsert: { accrued: 0, used: 0, carriedForward: 0 } }, { upsert: true, new: true, setDefaultsOnInsert: true });
    const grant = await LeaveGrant.create({ tenantId: req.tenantId, employeeId: emp._id, leaveType, days, grantType: /comp/i.test(leaveType) ? 'COMP_OFF' : 'AI', reason: prompt, referenceDate: new Date(), grantedBy: req.user._id });
    results.push({ employeeCode: emp.employeeCode, balance, grant });
  }
  await RuleAudit.create({ tenantId: req.tenantId, module: 'LEAVE', action: 'AI_LEAVE_GRANT', after: parsed, reason: prompt, source: 'AI', changedBy: req.user._id });
  return { parsed, result: { granted: results.length, results } };
}

async function changePayrollRule(req, prompt, execute) {
  const before = await PayrollRule.findOne({ tenantId: req.tenantId, active: true }).lean();
  const current = cleanMongoDoc(before) || { name: 'Default Payroll Rule', active: true };
  const patch = JSON.parse(JSON.stringify(current));
  patch.tenantId = req.tenantId;
  patch.active = true;
  patch.pf = patch.pf || {};
  patch.esi = patch.esi || {};
  patch.ptax = patch.ptax || {};
  const pfEmp = extractPercentAfter(prompt, 'pf[^a-z0-9]*(?:employee|emp)');
  const pfEr = extractPercentAfter(prompt, 'pf[^a-z0-9]*(?:employer|company)');
  const pfCap = extractMoneyAfter(prompt, 'pf[^a-z0-9]*(?:cap|wage cap)');
  const esiEmp = extractPercentAfter(prompt, 'esi[^a-z0-9]*(?:employee|emp)');
  const esiEr = extractPercentAfter(prompt, 'esi[^a-z0-9]*(?:employer|company)');
  const esiCap = extractMoneyAfter(prompt, 'esi[^a-z0-9]*(?:cap|gross cap)');
  const ptax = extractMoneyAfter(prompt, 'p\s*tax|ptax|professional tax');
  if (pfEmp !== undefined) patch.pf.employeePercent = pfEmp;
  if (pfEr !== undefined) patch.pf.employerPercent = pfEr;
  if (pfCap !== undefined) patch.pf.wageCap = pfCap;
  if (esiEmp !== undefined) patch.esi.employeePercent = esiEmp;
  if (esiEr !== undefined) patch.esi.employerPercent = esiEr;
  if (esiCap !== undefined) patch.esi.grossCap = esiCap;
  if (ptax !== undefined) patch.ptax.defaultAmount = ptax;
  if (/disable pf/i.test(prompt)) patch.pf.enabled = false;
  if (/enable pf/i.test(prompt)) patch.pf.enabled = true;
  if (/disable esi/i.test(prompt)) patch.esi.enabled = false;
  if (/enable esi/i.test(prompt)) patch.esi.enabled = true;
  patch.notes = prompt;
  const parsed = { pf: patch.pf, esi: patch.esi, ptax: patch.ptax };
  if (!execute) return { parsed, result: { message: 'Dry run only. No payroll rule changed.' } };
  const rule = await PayrollRule.findOneAndUpdate({ tenantId: req.tenantId, active: true }, patch, { upsert: true, new: true, setDefaultsOnInsert: true });
  await RuleAudit.create({ tenantId: req.tenantId, module: 'PAYROLL', action: 'AI_PAYROLL_RULE_CHANGE', before, after: rule.toObject(), reason: prompt, source: 'AI', changedBy: req.user._id });
  return { parsed, result: { rule } };
}

async function changePayslipTemplate(req, prompt, execute) {
  const before = await PayslipTemplate.findOne({ tenantId: req.tenantId, active: true }).lean();
  const patch = { ...cleanMongoDoc(before), tenantId: req.tenantId, active: true, name: before?.name || 'AI Modified Payslip Format' };
  const company = prompt.match(/company name\s*(?:to|=|as)?\s*([^,.;]+)/i);
  const footer = prompt.match(/footer\s*(?:to|=|as)?\s*([^.;]+)/i);
  const header = prompt.match(/header\s*(?:to|=|as)?\s*([^.;]+)/i);
  const color = prompt.match(/#([0-9a-f]{6})/i);
  if (company) patch.companyName = company[1].trim();
  if (footer) patch.footerText = footer[1].trim();
  if (header) patch.headerText = header[1].trim();
  if (color) patch.primaryColor = `#${color[1]}`;
  if (/hide.*pf|hide.*esi/i.test(prompt)) patch.showPfEsiNumbers = false;
  if (/show.*pf|show.*esi/i.test(prompt)) patch.showPfEsiNumbers = true;
  if (/hide.*attendance/i.test(prompt)) patch.showAttendanceSummary = false;
  if (/show.*attendance/i.test(prompt)) patch.showAttendanceSummary = true;
  const parsed = { patch };
  if (!execute) return { parsed, result: { message: 'Dry run only. No payslip format changed.' } };
  await PayslipTemplate.updateMany({ tenantId: req.tenantId }, { active: false });
  const template = await PayslipTemplate.create(patch);
  await RuleAudit.create({ tenantId: req.tenantId, module: 'PAYSLIP', action: 'AI_PAYSLIP_TEMPLATE_CHANGE', before, after: template.toObject(), reason: prompt, source: 'AI', changedBy: req.user._id });
  return { parsed, result: { template } };
}

async function changeLeavePolicy(req, prompt, execute) {
  let leaveType = 'EL';
  if (/comp\s*off|compoff/i.test(prompt)) leaveType = 'COMP_OFF';
  else if (/sick|\bsl\b/i.test(prompt)) leaveType = 'SL';
  else if (/casual|\bcl\b/i.test(prompt)) leaveType = 'CL';
  const typeMatch = prompt.match(/leave\s*type\s*([A-Za-z_ -]+)/i);
  if (typeMatch) leaveType = typeMatch[1].trim().toUpperCase().replace(/\s+/g, '_');
  const monthly = prompt.match(/(\d+(?:\.\d+)?)\s*(?:per month|monthly|month)/i);
  const yearly = prompt.match(/(\d+(?:\.\d+)?)\s*(?:per year|yearly|year)/i);
  const patch = { tenantId: req.tenantId, leaveType, monthlyAccrual: monthly ? Number(monthly[1]) : 0, yearlyLimit: yearly ? Number(yearly[1]) : 0, carryForward: !/no carry/i.test(prompt), requiresApproval: !/no approval/i.test(prompt), active: true };
  const before = await LeavePolicy.findOne({ tenantId: req.tenantId, leaveType }).lean();
  if (!execute) return { parsed: patch, result: { message: 'Dry run only. No leave policy changed.' } };
  const policy = await LeavePolicy.findOneAndUpdate({ tenantId: req.tenantId, leaveType }, patch, { upsert: true, new: true, setDefaultsOnInsert: true });
  await RuleAudit.create({ tenantId: req.tenantId, module: 'LEAVE', action: 'AI_LEAVE_POLICY_CHANGE', before, after: policy.toObject(), reason: prompt, source: 'AI', changedBy: req.user._id });
  return { parsed: patch, result: { policy } };
}

function classify(prompt) {
  const p = prompt.toLowerCase();
  if (p.includes('shift') && extractEmployeeCodes(prompt).length) return 'ASSIGN_SHIFT';
  if (/(grant|add|give).*(leave|el|comp|sl|cl)/i.test(prompt) && extractEmployeeCodes(prompt).length) return 'GRANT_LEAVE';
  if (/(pf|esi|p\s*tax|ptax|professional tax)/i.test(prompt)) return 'CHANGE_PAYROLL_RULE';
  if (/(payslip|pdf|salary slip).*(format|company|footer|header|hide|show|color)/i.test(prompt)) return 'CHANGE_PAYSLIP_TEMPLATE';
  if (/(leave policy|leave type|monthly accrual|yearly limit|comp off rule)/i.test(prompt)) return 'CHANGE_LEAVE_POLICY';
  if (/(late|early|grace|permission|lop|deduction rule|attendance rule)/i.test(prompt)) return 'CHANGE_ATTENDANCE_RULE';
  return 'UNKNOWN';
}

exports.command = asyncHandler(async (req, res) => {
  const { prompt = '', execute = true } = req.body;
  if (!prompt.trim()) throw new ApiError(400, 'prompt is required');
  const intent = classify(prompt);
  try {
    let output;
    if (intent === 'ASSIGN_SHIFT') output = await assignShift(req, prompt, execute);
    else if (intent === 'GRANT_LEAVE') output = await grantLeave(req, prompt, execute);
    else if (intent === 'CHANGE_PAYROLL_RULE') output = await changePayrollRule(req, prompt, execute);
    else if (intent === 'CHANGE_PAYSLIP_TEMPLATE') output = await changePayslipTemplate(req, prompt, execute);
    else if (intent === 'CHANGE_LEAVE_POLICY') output = await changeLeavePolicy(req, prompt, execute);
    else if (intent === 'CHANGE_ATTENDANCE_RULE') output = await changeAttendanceRule(req, prompt, execute);
    else throw new ApiError(400, 'AI could not understand this command yet. Try shift assignment, leave grant, attendance rule, payroll PF/ESI/PTax rule, leave policy, or payslip PDF format.');
    const logged = await log({ req, prompt, intent, parsed: output.parsed, result: output.result, executed: execute });
    res.json(logged);
  } catch (error) {
    await log({ req, prompt, intent, parsed: {}, result: {}, status: 'FAILED', executed: false, error: error.message });
    throw error;
  }
});

exports.logs = asyncHandler(async (req, res) => {
  const logs = await AiCommandLog.find({ tenantId: req.tenantId }).sort('-createdAt').limit(100).populate('createdBy', 'name email role');
  res.json({ logs });
});
