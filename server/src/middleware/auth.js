const jwt = require('jsonwebtoken');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/apiError');
const { jwtSecret } = require('../config/env');
const User = require('../models/User');
const Employee = require('../models/Employee');

const auth = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) throw new ApiError(401, 'Missing authorization token');
  let payload;
  try {
    payload = jwt.verify(token, jwtSecret);
  } catch (error) {
    throw new ApiError(401, 'Invalid or expired token');
  }
  const user = await User.findById(payload.sub);
  if (!user || user.status !== 'ACTIVE') throw new ApiError(401, 'User not active');
  const employee = await Employee.findOne({ userId: user._id, tenantId: user.tenantId });
  req.user = user;
  req.employee = employee;
  req.tenantId = user.tenantId;
  next();
});


function hasAbility(user, moduleName, action) {
  if (!user) return false;
  if (['SUPER_ADMIN', 'HR_ADMIN'].includes(user.role)) return true;
  const normalizedModule = String(moduleName || '').toUpperCase();
  const normalizedAction = String(action || '').toUpperCase();
  const permissions = user.operationPermissions || {};
  if (permissions.allowAll) return true;
  const modules = permissions.modules || [];
  return modules.some((entry) => {
    if (String(entry.module || '').toUpperCase() !== normalizedModule) return false;
    const actions = (entry.actions || []).map((a) => String(a).toUpperCase());
    return actions.includes('ALL') || actions.includes('MANAGE') || actions.includes(normalizedAction);
  });
}

function requireRoles(...roles) {
  return (req, res, next) => {
    if (roles.includes(req.user.role)) return next();
    if (hasAbility(req.user, 'SYSTEM', 'MANAGE')) return next();
    return next(new ApiError(403, 'You do not have permission for this action'));
  };
}

function requireAbility(moduleName, action, ...roleFallbacks) {
  return (req, res, next) => {
    if (req.user.role === 'SUPER_ADMIN') return next();
    if (roleFallbacks.includes(req.user.role)) return next();
    if (hasAbility(req.user, moduleName, action)) return next();
    return next(new ApiError(403, `Missing permission: ${String(moduleName).toUpperCase()}:${String(action).toUpperCase()}`));
  };
}

module.exports = { auth, requireRoles, requireAbility, hasAbility };

