const Employee = require('../models/Employee');
const AccessGrant = require('../models/AccessGrant');

async function descendantIds(managerEmployeeId, tenantId) {
  if (!managerEmployeeId) return [];
  const result = [];
  const queue = [String(managerEmployeeId)];
  while (queue.length) {
    const current = queue.shift();
    const children = await Employee.find({ tenantId, reportsTo: current }).select('_id');
    for (const child of children) {
      const id = String(child._id);
      if (!result.includes(id)) {
        result.push(id);
        queue.push(id);
      }
    }
  }
  return result;
}

function mapResource(resource) {
  const key = String(resource || '').toUpperCase();
  if (key === 'PAYROLL') return 'SALARY';
  return key;
}

async function getScopedEmployeeIds({ user, employee, resource }) {
  const tenantId = user.tenantId;
  const normalized = mapResource(resource);
  if (['SUPER_ADMIN', 'HR_ADMIN'].includes(user.role)) {
    const employees = await Employee.find({ tenantId }).select('_id');
    return employees.map((e) => String(e._id));
  }

  const grant = await AccessGrant.findOne({ tenantId, viewerUserId: user._id, resource: normalized });
  if (grant?.canViewAll) {
    const employees = await Employee.find({ tenantId }).select('_id');
    return employees.map((e) => String(e._id));
  }

  const ids = new Set();
  if (employee?._id) ids.add(String(employee._id));
  if (user.role === 'MANAGER' && employee?._id) {
    const descendants = await descendantIds(employee._id, tenantId);
    descendants.forEach((id) => ids.add(String(id)));
  }
  if (grant?.employeeIds?.length) {
    grant.employeeIds.forEach((id) => ids.add(String(id)));
  }
  return Array.from(ids);
}

async function assertEmployeeVisible({ req, employeeId, resource }) {
  const allowed = await getScopedEmployeeIds({ user: req.user, employee: req.employee, resource });
  return allowed.includes(String(employeeId));
}

module.exports = { getScopedEmployeeIds, assertEmployeeVisible, descendantIds };
