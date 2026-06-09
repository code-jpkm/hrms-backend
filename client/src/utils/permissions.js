export function isAdmin(user) {
  return ['SUPER_ADMIN', 'HR_ADMIN'].includes(user?.role);
}

export function normalize(value) {
  return String(value || '').toUpperCase();
}

export function hasAbility(user, moduleName, action = 'READ', roleFallbacks = []) {
  if (!user) return false;
  if (user.role === 'SUPER_ADMIN') return true;
  if (roleFallbacks.includes(user.role)) return true;
  if (user.role === 'HR_ADMIN') return true;
  const permissions = user.operationPermissions || {};
  if (permissions.allowAll) return true;
  const targetModule = normalize(moduleName);
  const targetAction = normalize(action);
  return (permissions.modules || []).some((entry) => {
    if (normalize(entry.module) !== targetModule) return false;
    const actions = (entry.actions || []).map(normalize);
    return actions.includes('ALL') || actions.includes('MANAGE') || actions.includes(targetAction);
  });
}

export function hasAnyAbility(user, checks = []) {
  if (!checks?.length) return true;
  return checks.some((check) => hasAbility(user, check.module, check.action || 'READ', check.roles || []));
}

export function canApplyOnBehalf(user) {
  return isAdmin(user) || hasAbility(user, 'LEAVE', 'APPLY_ON_BEHALF') || hasAbility(user, 'REGULARIZATION', 'APPLY_ON_BEHALF') || hasAbility(user, 'PERMISSIONS', 'APPLY_ON_BEHALF') || hasAbility(user, 'ATTENDANCE', 'APPLY_ON_BEHALF');
}

export const pageAccess = {
  '/': [],
  '/attendance': [],
  '/leave': [],
  '/permissions': [],
  '/regularization': [],
  '/holidays': [],
  '/birthdays': [],
  '/account': [],
  '/employees': [{ module: 'EMPLOYEES', action: 'READ' }, { module: 'EMPLOYEES', action: 'CREATE' }, { module: 'EMPLOYEES', action: 'UPDATE' }, { module: 'EMPLOYEES', action: 'DELETE' }],
  '/payroll': [{ module: 'PAYROLL', action: 'READ' }, { module: 'PAYROLL', action: 'RUN' }, { module: 'PAYROLL', action: 'UPDATE_SALARY_MASTER' }, { module: 'PAYROLL', action: 'SHARE' }],
  '/shifts': [{ module: 'SHIFTS', action: 'READ' }, { module: 'SHIFTS', action: 'MANAGE' }],
  '/attendance-rules': [{ module: 'ATTENDANCE_RULES', action: 'READ' }, { module: 'ATTENDANCE_RULES', action: 'MANAGE' }],
  '/ai': [{ module: 'AI', action: 'COMMAND' }, { module: 'AI', action: 'READ' }],
  '/hierarchy': [{ module: 'HIERARCHY', action: 'READ' }, { module: 'HIERARCHY', action: 'MANAGE' }],
  '/probation': [{ module: 'PROBATION', action: 'READ' }, { module: 'PROBATION', action: 'MANAGE' }],
  '/biometric': [{ module: 'BIOMETRIC', action: 'READ' }, { module: 'BIOMETRIC', action: 'MANAGE' }, { module: 'BIOMETRIC', action: 'SYNC' }],
  '/settings': [{ module: 'COMPANY_SETTINGS', action: 'READ' }, { module: 'COMPANY_SETTINGS', action: 'MANAGE' }],
  '/access': [{ module: 'ACCESS', action: 'READ' }, { module: 'ACCESS', action: 'MANAGE' }]
};

export function canAccessPath(user, path) {
  const checks = pageAccess[path] || [];
  return !checks.length || hasAnyAbility(user, checks);
}
