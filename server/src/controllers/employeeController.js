const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/apiError');
const Employee = require('../models/Employee');
const User = require('../models/User');
const AccessGrant = require('../models/AccessGrant');
const env = require('../config/env');
const { getScopedEmployeeIds } = require('../services/scopeService');
const { generateTemporaryPassword } = require('../utils/security');
const { sendEmail, sendWhatsapp } = require('../services/notificationService');
const { ensureProbationReview } = require('../services/probationService');
const { writeEmployeeLetterToStream } = require('../services/documentPdfService');
const { normalizeObjectId, ensureManagerAssignmentIsValid } = require('../utils/hierarchy');

async function sendLoginWelcome({ tenantId, employee, user, temporaryPassword }) {
  const loginUrl = `${env.clientUrl}/login`;
  const body = `Hi ${employee.firstName},\n\nYour HRMS employee self-service login is ready.\n\nLogin URL: ${loginUrl}\nEmail: ${user.email}\nTemporary password: ${temporaryPassword}\n\nPlease change your password after first login.`;
  const subject = 'Your HRMS login is ready';
  const logs = [];
  logs.push(await sendEmail({ tenantId, to: user.email, subject, body }));
  logs.push(await sendWhatsapp({ tenantId, to: user.phone || employee.phone, body: `HRMS login ready. URL: ${loginUrl} Email: ${user.email} Temporary password: ${temporaryPassword}` }));
  return logs;
}

function withoutSensitiveSalaryForEmployeeList(req, employees) {
  const salaryAllowed = ['SUPER_ADMIN', 'HR_ADMIN'].includes(req.user.role);
  return employees.map((employee) => {
    const obj = employee.toObject({ virtuals: true });
    const isSelf = req.employee && String(req.employee._id) === String(employee._id);
    if (!salaryAllowed && !isSelf) delete obj.salary;
    return obj;
  });
}

async function sanitizeEmployeePayload({ req, body, existingEmployeeId }) {
  const payload = { ...body };
  delete payload._id;
  delete payload.userId;
  delete payload.createdAt;
  delete payload.updatedAt;
  delete payload.__v;
  if (payload.reportsTo === '' || payload.reportsTo === null) {
    payload.reportsTo = undefined;
  } else if (payload.reportsTo) {
    payload.reportsTo = normalizeObjectId(payload.reportsTo);
  }
  if (payload.reportsTo && existingEmployeeId) {
    payload.reportsTo = await ensureManagerAssignmentIsValid({ tenantId: req.tenantId, employeeId: existingEmployeeId, reportsTo: payload.reportsTo });
  }
  return payload;
}

exports.listEmployees = asyncHandler(async (req, res) => {
  const scopedIds = await getScopedEmployeeIds({ user: req.user, employee: req.employee, resource: 'EMPLOYEE_PROFILE' });
  const q = { tenantId: req.tenantId, _id: { $in: scopedIds } };
  if (req.query.status) q.status = req.query.status;
  const employees = await Employee.find(q).populate('reportsTo', 'firstName lastName employeeCode').populate('userId', 'name email phone role status forcePasswordChange').sort('employeeCode');
  res.json({ employees: withoutSensitiveSalaryForEmployeeList(req, employees) });
});

exports.createEmployee = asyncHandler(async (req, res) => {
  const body = req.body;
  if (body.createLogin !== false && !String(body.email || '').trim()) {
    throw new ApiError(400, 'Mail ID / login email is required when Create login is enabled');
  }
  if (body.sendWelcome !== false && body.createLogin === false) {
    throw new ApiError(400, 'Create login must be enabled before sending welcome email/WhatsApp');
  }
  if (body.email) body.email = String(body.email).toLowerCase().trim();
  let user = null;
  let temporaryPassword = null;
  let notificationLogs = [];
  if (body.email && body.createLogin !== false) {
    temporaryPassword = generateTemporaryPassword();
    user = await User.findOne({ tenantId: req.tenantId, email: String(body.email).toLowerCase() });
    if (!user) {
      user = await User.create({
        tenantId: req.tenantId,
        name: `${body.firstName || ''} ${body.lastName || ''}`.trim() || body.email,
        email: body.email,
        phone: body.phone,
        password: temporaryPassword,
        role: body.role || 'EMPLOYEE',
        forcePasswordChange: true,
        tempPasswordSentAt: new Date()
      });
    } else {
      user.name = `${body.firstName || ''} ${body.lastName || ''}`.trim() || user.name;
      user.phone = body.phone || user.phone;
      user.role = body.role || user.role;
      user.status = 'ACTIVE';
      user.password = temporaryPassword;
      user.forcePasswordChange = true;
      user.tempPasswordSentAt = new Date();
      await user.save();
    }
  }
  const payload = await sanitizeEmployeePayload({ req, body });
  const employee = await Employee.create({ ...payload, tenantId: req.tenantId, userId: user?._id, status: body.status || 'ACTIVE' });
  if (employee.reportsTo) {
    employee.reportsTo = await ensureManagerAssignmentIsValid({ tenantId: req.tenantId, employeeId: employee._id, reportsTo: employee.reportsTo });
    await employee.save();
  }
  await ensureProbationReview(employee);
  if (user && (body.sendWelcome !== false)) notificationLogs = await sendLoginWelcome({ tenantId: req.tenantId, employee, user, temporaryPassword });
  res.status(201).json({ employee, user: user ? { ...user.toObject(), password: undefined } : null, notificationLogs, temporaryPassword: process.env.NODE_ENV === 'production' ? undefined : temporaryPassword });
});

exports.updateEmployee = asyncHandler(async (req, res) => {
  if (req.body.email) req.body.email = String(req.body.email).toLowerCase().trim();
  const existing = await Employee.findOne({ _id: req.params.id, tenantId: req.tenantId });
  if (!existing) throw new ApiError(404, 'Employee not found');
  const payload = await sanitizeEmployeePayload({ req, body: req.body, existingEmployeeId: existing._id });
  Object.assign(existing, payload);
  await existing.save();
  await ensureProbationReview(existing);
  if (existing.userId) {
    await User.findOneAndUpdate({ _id: existing.userId, tenantId: req.tenantId }, { name: `${existing.firstName} ${existing.lastName || ''}`.trim(), email: existing.email, phone: existing.phone, ...(req.body.role ? { role: req.body.role } : {}) }, { new: true });
  }
  const employee = await Employee.findOne({ _id: existing._id, tenantId: req.tenantId }).populate('reportsTo', 'firstName lastName employeeCode').populate('userId', 'name email phone role status forcePasswordChange');
  res.json({ employee });
});

exports.resendLogin = asyncHandler(async (req, res) => {
  const employee = await Employee.findOne({ _id: req.params.id, tenantId: req.tenantId }).populate('userId');
  if (!employee) throw new ApiError(404, 'Employee not found');
  if (!employee.email) throw new ApiError(400, 'Employee email is required to create/resend login');
  let user = employee.userId;
  const temporaryPassword = generateTemporaryPassword();
  if (!user) {
    user = await User.create({ tenantId: req.tenantId, name: `${employee.firstName} ${employee.lastName || ''}`.trim(), email: employee.email, phone: employee.phone, password: temporaryPassword, role: 'EMPLOYEE', forcePasswordChange: true, tempPasswordSentAt: new Date() });
    employee.userId = user._id;
    await employee.save();
  } else {
    user.password = temporaryPassword;
    user.status = 'ACTIVE';
    user.forcePasswordChange = true;
    user.tempPasswordSentAt = new Date();
    user.phone = employee.phone || user.phone;
    await user.save();
  }
  const notificationLogs = await sendLoginWelcome({ tenantId: req.tenantId, employee, user, temporaryPassword });
  res.json({ message: 'Login details sent', notificationLogs, temporaryPassword: process.env.NODE_ENV === 'production' ? undefined : temporaryPassword });
});

exports.offboardEmployee = asyncHandler(async (req, res) => {
  const employee = await Employee.findOne({ _id: req.params.id, tenantId: req.tenantId });
  if (!employee) throw new ApiError(404, 'Employee not found');
  employee.status = 'OFFBOARDED';
  await employee.save();
  if (employee.userId) await User.findByIdAndUpdate(employee.userId, { status: 'DISABLED' });
  res.json({ employee });
});

exports.upsertAccessGrant = asyncHandler(async (req, res) => {
  const { viewerUserId, resource, canViewAll, employeeIds, notes } = req.body;
  const grant = await AccessGrant.findOneAndUpdate(
    { tenantId: req.tenantId, viewerUserId, resource },
    { canViewAll: Boolean(canViewAll), employeeIds: employeeIds || [], notes, createdBy: req.user._id },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  res.json({ grant });
});


exports.listUsers = asyncHandler(async (req, res) => {
  const users = await User.find({ tenantId: req.tenantId }).select('-password').sort('name email');
  res.json({ users });
});

exports.updateUserPermissions = asyncHandler(async (req, res) => {
  const { role, status, operationPermissions } = req.body;
  const user = await User.findOne({ _id: req.params.userId, tenantId: req.tenantId });
  if (!user) throw new ApiError(404, 'User not found');
  if (user.role === 'SUPER_ADMIN' && req.user.role !== 'SUPER_ADMIN') throw new ApiError(403, 'Only super admin can edit super admin permissions');
  if (role) user.role = role;
  if (status) user.status = status;
  if (operationPermissions) {
    user.operationPermissions = {
      allowAll: Boolean(operationPermissions.allowAll),
      modules: (operationPermissions.modules || []).map((m) => ({
        module: String(m.module || '').toUpperCase(),
        actions: (m.actions || []).map((a) => String(a).toUpperCase()).filter(Boolean)
      })).filter((m) => m.module && m.actions.length)
    };
  }
  await user.save();
  const obj = user.toObject();
  delete obj.password;
  res.json({ user: obj });
});

exports.listAccessGrants = asyncHandler(async (req, res) => {
  const grants = await AccessGrant.find({ tenantId: req.tenantId })
    .populate('viewerUserId', 'name email role')
    .populate('employeeIds', 'employeeCode firstName lastName')
    .sort('-updatedAt');
  res.json({ grants });
});

exports.deleteAccessGrant = asyncHandler(async (req, res) => {
  const grant = await AccessGrant.findOneAndDelete({ _id: req.params.grantId, tenantId: req.tenantId });
  if (!grant) throw new ApiError(404, 'Access grant not found');
  res.json({ deleted: true });
});

exports.deleteEmployee = asyncHandler(async (req, res) => {
  const employee = await Employee.findOne({ _id: req.params.id, tenantId: req.tenantId });
  if (!employee) throw new ApiError(404, 'Employee not found');
  if (employee.userId) await User.findOneAndUpdate({ _id: employee.userId, tenantId: req.tenantId }, { status: 'DISABLED' });
  await Employee.deleteOne({ _id: employee._id, tenantId: req.tenantId });
  res.json({ deleted: true });
});

exports.birthdays = asyncHandler(async (req, res) => {
  const month = Number(req.query.month || new Date().getMonth() + 1) - 1;
  const employees = await Employee.find({ tenantId: req.tenantId, status: { $ne: 'OFFBOARDED' } });
  const birthdays = employees.filter((e) => e.dateOfBirth && e.dateOfBirth.getMonth() === month)
    .map((e) => ({ id: e._id, employeeCode: e.employeeCode, name: `${e.firstName} ${e.lastName || ''}`.trim(), dateOfBirth: e.dateOfBirth }));
  res.json({ birthdays });
});

exports.downloadLetter = asyncHandler(async (req, res) => {
  const { id, type } = req.params;
  if (!['offer', 'joining'].includes(type)) throw new ApiError(400, 'Letter type must be offer or joining');
  const allowed = await getScopedEmployeeIds({ user: req.user, employee: req.employee, resource: 'EMPLOYEE_PROFILE' });
  if (!allowed.includes(String(id))) throw new ApiError(403, 'Employee is outside your scope');
  const employee = await Employee.findOne({ _id: id, tenantId: req.tenantId });
  if (!employee) throw new ApiError(404, 'Employee not found');
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${type}-letter-${employee.employeeCode}.pdf"`);
  await writeEmployeeLetterToStream({ tenantId: req.tenantId, employee, type, stream: res });
});
