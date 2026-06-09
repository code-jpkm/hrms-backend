import React, { useEffect, useMemo, useState } from 'react';
import { Card, Empty, ErrorBox, Field, Table } from '../components/Ui.jsx';
import { patch, post, remove } from '../api/client.js';
import { useApi } from '../hooks/useApi.js';

const MODULES = [
  ['EMPLOYEES', ['CREATE', 'READ', 'UPDATE', 'DELETE', 'MANAGE_LOGIN']],
  ['ATTENDANCE', ['READ', 'IMPORT', 'OVERRIDE', 'EVALUATE', 'MANAGE']],
  ['ATTENDANCE_RULES', ['READ', 'MANAGE']],
  ['LEAVE', ['READ', 'MANAGE', 'APPROVE', 'APPLY_ON_BEHALF']],
  ['PERMISSIONS', ['READ', 'APPLY', 'APPROVE', 'MANAGE']],
  ['REGULARIZATION', ['READ', 'APPROVE', 'MANAGE', 'APPLY_ON_BEHALF']],
  ['SHIFTS', ['READ', 'MANAGE']],
  ['PAYROLL', ['READ', 'RUN', 'UPDATE_SALARY_MASTER', 'UPDATE_RULES', 'UPDATE_TEMPLATE', 'ADJUST', 'SHARE', 'MANAGE']],
  ['HOLIDAYS', ['READ', 'CREATE', 'DELETE', 'MANAGE']],
  ['BIOMETRIC', ['READ', 'MANAGE', 'SYNC']],
  ['COMPANY_SETTINGS', ['READ', 'MANAGE']],
  ['HIERARCHY', ['READ', 'MANAGE']],
  ['PROBATION', ['READ', 'MANAGE', 'APPROVE']],
  ['AI', ['COMMAND', 'READ']],
  ['ACCESS', ['READ', 'MANAGE', 'DELETE']],
  ['SYSTEM', ['MANAGE']]
];

const DATA_RESOURCES = ['ATTENDANCE', 'SALARY', 'EMPLOYEE_PROFILE', 'LEAVE'];

function normalizePermissions(user) {
  return {
    allowAll: Boolean(user?.operationPermissions?.allowAll),
    modules: user?.operationPermissions?.modules || []
  };
}

function hasAction(perms, moduleName, action) {
  const found = (perms.modules || []).find((m) => String(m.module).toUpperCase() === moduleName);
  return Boolean(found?.actions?.map((a) => String(a).toUpperCase()).includes(action));
}

export default function AdminAccess() {
  const { data: usersData, error: usersError, reload: reloadUsers } = useApi('/employees/users', []);
  const { data: employeesData, error: employeesError } = useApi('/employees', []);
  const { data: grantsData, error: grantsError, reload: reloadGrants } = useApi('/employees/access-grants', []);
  const users = usersData?.users || [];
  const employees = employeesData?.employees || [];
  const [selectedUserId, setSelectedUserId] = useState('');
  const selectedUser = useMemo(() => users.find((u) => u._id === selectedUserId), [users, selectedUserId]);
  const [role, setRole] = useState('EMPLOYEE');
  const [status, setStatus] = useState('ACTIVE');
  const [perms, setPerms] = useState({ allowAll: false, modules: [] });
  const [dataGrant, setDataGrant] = useState({ viewerUserId: '', resource: 'ATTENDANCE', canViewAll: false, employeeIds: [], notes: '' });
  const [message, setMessage] = useState('');
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!selectedUserId && users.length) setSelectedUserId(users[0]._id);
  }, [users, selectedUserId]);

  useEffect(() => {
    if (!selectedUser) return;
    setRole(selectedUser.role || 'EMPLOYEE');
    setStatus(selectedUser.status || 'ACTIVE');
    setPerms(normalizePermissions(selectedUser));
    setDataGrant((g) => ({ ...g, viewerUserId: selectedUser._id }));
  }, [selectedUser]);

  function toggleAction(moduleName, action) {
    setPerms((p) => {
      const modules = [...(p.modules || [])];
      let idx = modules.findIndex((m) => String(m.module).toUpperCase() === moduleName);
      if (idx === -1) { modules.push({ module: moduleName, actions: [] }); idx = modules.length - 1; }
      const actions = new Set((modules[idx].actions || []).map((a) => String(a).toUpperCase()));
      actions.has(action) ? actions.delete(action) : actions.add(action);
      modules[idx] = { module: moduleName, actions: Array.from(actions) };
      return { ...p, modules: modules.filter((m) => m.actions.length) };
    });
  }

  async function saveOperationPermissions(e) {
    e.preventDefault();
    setError(null); setMessage('');
    try {
      await patch(`/employees/users/${selectedUserId}/permissions`, { role, status, operationPermissions: perms });
      setMessage('User role and operation permissions saved. The user may need to log out and log in again.');
      reloadUsers();
    } catch (err) { setError(err); }
  }

  function toggleEmployee(id) {
    setDataGrant((g) => ({ ...g, employeeIds: g.employeeIds.includes(id) ? g.employeeIds.filter((x) => x !== id) : [...g.employeeIds, id] }));
  }

  async function saveDataGrant(e) {
    e.preventDefault();
    setError(null); setMessage('');
    try {
      await post('/employees/access-grants', dataGrant);
      setMessage('Employee visibility grant saved.');
      reloadGrants();
    } catch (err) { setError(err); }
  }

  async function deleteGrant(id) {
    if (!window.confirm('Delete this access grant?')) return;
    setError(null); setMessage('');
    try { await remove(`/employees/access-grants/${id}`); setMessage('Access grant deleted.'); reloadGrants(); } catch (err) { setError(err); }
  }

  return (
    <div className="page">
      <h1>Access Control / CRUD Permissions</h1>
      <ErrorBox error={error || usersError || employeesError || grantsError} />
      {message && <div className="success-box">{message}</div>}

      <Card title="User operation permissions">
        <p className="muted">Super Admin and HR can decide who can create, read, update, delete, approve, run payroll, override attendance, manage PDFs, and use AI.</p>
        <form onSubmit={saveOperationPermissions}>
          <div className="form-grid small-grid">
            <Field label="User"><select value={selectedUserId} onChange={(e) => setSelectedUserId(e.target.value)}>{users.map((u) => <option key={u._id} value={u._id}>{u.name} · {u.email} · {u.role}</option>)}</select></Field>
            <Field label="Role"><select value={role} onChange={(e) => setRole(e.target.value)}><option>EMPLOYEE</option><option>MANAGER</option><option>HR_ADMIN</option><option>SUPER_ADMIN</option></select></Field>
            <Field label="Status"><select value={status} onChange={(e) => setStatus(e.target.value)}><option>ACTIVE</option><option>DISABLED</option></select></Field>
            <label className="check"><input type="checkbox" checked={perms.allowAll} onChange={(e) => setPerms((p) => ({ ...p, allowAll: e.target.checked }))} /> Allow all operations</label>
          </div>
          <div className="permission-matrix">
            {MODULES.map(([moduleName, actions]) => (
              <div className="permission-card" key={moduleName}>
                <strong>{moduleName}</strong>
                <div className="permission-actions">
                  {actions.map((action) => <label className="check compact" key={`${moduleName}-${action}`}><input type="checkbox" checked={hasAction(perms, moduleName, action)} onChange={() => toggleAction(moduleName, action)} /> {action}</label>)}
                </div>
              </div>
            ))}
          </div>
          <button className="primary">Save operation permissions</button>
        </form>
      </Card>

      <Card title="Employee data visibility grants">
        <p className="muted">This controls whose attendance, salary, profile, and leave data a user can see. Salary is hidden unless SALARY access is granted or the user is HR/Admin.</p>
        <form onSubmit={saveDataGrant}>
          <div className="form-grid small-grid">
            <Field label="Viewer"><select value={dataGrant.viewerUserId} onChange={(e) => setDataGrant((g) => ({ ...g, viewerUserId: e.target.value }))}>{users.map((u) => <option key={u._id} value={u._id}>{u.name} · {u.email}</option>)}</select></Field>
            <Field label="Resource"><select value={dataGrant.resource} onChange={(e) => setDataGrant((g) => ({ ...g, resource: e.target.value }))}>{DATA_RESOURCES.map((r) => <option key={r}>{r}</option>)}</select></Field>
            <label className="check"><input type="checkbox" checked={dataGrant.canViewAll} onChange={(e) => setDataGrant((g) => ({ ...g, canViewAll: e.target.checked }))} /> Can view all employees for this resource</label>
            <Field label="Notes"><input value={dataGrant.notes} onChange={(e) => setDataGrant((g) => ({ ...g, notes: e.target.value }))} /></Field>
          </div>
          {!dataGrant.canViewAll && <div className="employee-checkbox-list">
            {employees.map((emp) => <label className="check compact" key={emp._id}><input type="checkbox" checked={dataGrant.employeeIds.includes(emp._id)} onChange={() => toggleEmployee(emp._id)} /> {emp.employeeCode} - {emp.firstName} {emp.lastName}</label>)}
          </div>}
          <button className="primary">Save visibility grant</button>
        </form>
      </Card>

      <Card title="Existing data grants">
        {!grantsData?.grants?.length ? <Empty /> : <Table columns={['Viewer', 'Resource', 'Scope', 'Employees', 'Action']} rows={grantsData.grants} renderRow={(g) => (
          <tr key={g._id}>
            <td>{g.viewerUserId?.name}<br /><small>{g.viewerUserId?.email}</small></td>
            <td>{g.resource}</td>
            <td>{g.canViewAll ? 'All employees' : 'Selected employees'}</td>
            <td>{g.canViewAll ? '-' : (g.employeeIds || []).map((e) => e.employeeCode).join(', ')}</td>
            <td><button onClick={() => deleteGrant(g._id)}>Delete</button></td>
          </tr>
        )} />}
      </Card>
    </div>
  );
}
