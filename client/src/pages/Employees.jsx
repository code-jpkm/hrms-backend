import React, { useState } from 'react';
import { Card, Empty, ErrorBox, Field, Table } from '../components/Ui.jsx';
import { api, post, patch, remove } from '../api/client.js';
import { useApi } from '../hooks/useApi.js';
import { useAuth } from '../state/AuthContext.jsx';
import { hasAbility } from '../utils/permissions.js';

function initialForm() {
  return {
    employeeCode: '', firstName: '', lastName: '', email: '', phone: '', role: 'EMPLOYEE', reportsTo: '', department: '', designation: '', employeeCategory: 'SALARIED', employmentType: 'FRESHER', previousExperienceYears: 0, previousCompany: '', dateOfJoining: '', dateOfBirth: '',
    biometric: { code: '', deviceUserId: '' }, canUseGeofencing: false, canUseAnywhereAttendance: false, createLogin: true, sendWelcome: true,
    personalDetails: { gender: '', bloodGroup: '', currentAddress: '', permanentAddress: '' },
    emergencyContact: { name: '', relation: '', phone: '' },
    bankDetails: { bankName: '', accountNumber: '', ifsc: '', salaryBankName: '', salaryAccountNumber: '', salaryIfsc: '' },
    statutory: { aadharNumber: '', pan: '', pfNumber: '', uan: '', esiNumber: '', ptaxNumber: '' },
    salary: { basic: 0, hra: 0, allowances: 0, gross: 0 },
    probation: { enabled: true, months: 6 }
  };
}

export default function Employees() {
  const { user } = useAuth();
  const canCreate = hasAbility(user, 'EMPLOYEES', 'CREATE');
  const canUpdate = hasAbility(user, 'EMPLOYEES', 'UPDATE');
  const canDelete = hasAbility(user, 'EMPLOYEES', 'DELETE');
  const canManageLogin = hasAbility(user, 'EMPLOYEES', 'MANAGE_LOGIN');
  const { data, error, loading, reload } = useApi('/employees', []);
  const [form, setForm] = useState(initialForm());
  const [editingId, setEditingId] = useState(null);
  const canEditForm = editingId ? canUpdate : canCreate;
  const [submitError, setSubmitError] = useState(null);
  const [message, setMessage] = useState('');
  function set(key, value) { setForm((f) => ({ ...f, [key]: value })); }
  function setNested(group, key, value) { setForm((f) => ({ ...f, [group]: { ...(f[group] || {}), [key]: value } })); }
  const employeeOptions = (data?.employees || []).filter((e) => e._id !== editingId);

  async function saveEmployee(e) {
    e.preventDefault();
    setSubmitError(null); setMessage('');
    try {
      if (editingId) {
        const updateBody = { ...form };
        delete updateBody._id; delete updateBody.userId; delete updateBody.createdAt; delete updateBody.updatedAt; delete updateBody.__v;
        await patch(`/employees/${editingId}`, updateBody);
        setMessage('Employee updated.');
      } else {
        const res = await post('/employees', form);
        setMessage(`Employee created${res.temporaryPassword ? ` · Temp password: ${res.temporaryPassword}` : ''}`);
      }
      setEditingId(null);
      setForm(initialForm());
      reload();
    } catch (err) { setSubmitError(err); }
  }

  function startEdit(emp) {
    setEditingId(emp._id);
    setForm({
      ...initialForm(),
      ...emp,
      role: emp.userId?.role || emp.role || 'EMPLOYEE',
      reportsTo: emp.reportsTo?._id || emp.reportsTo || '',
      dateOfJoining: emp.dateOfJoining ? String(emp.dateOfJoining).slice(0, 10) : '',
      dateOfBirth: emp.dateOfBirth ? String(emp.dateOfBirth).slice(0, 10) : '',
      probation: { ...initialForm().probation, ...(emp.probation || {}) },
      biometric: { ...initialForm().biometric, ...(emp.biometric || {}) },
      personalDetails: { ...initialForm().personalDetails, ...(emp.personalDetails || {}) },
      emergencyContact: { ...initialForm().emergencyContact, ...(emp.emergencyContact || {}) },
      bankDetails: { ...initialForm().bankDetails, ...(emp.bankDetails || {}) },
      statutory: { ...initialForm().statutory, ...(emp.statutory || {}) },
      salary: { ...initialForm().salary, ...(emp.salary || {}) },
      createLogin: false,
      sendWelcome: false
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function cancelEdit() {
    setEditingId(null);
    setForm(initialForm());
  }

  async function offboard(id) {
    if (!window.confirm('Offboard this employee and disable login?')) return;
    setSubmitError(null); setMessage('');
    try { await post(`/employees/${id}/offboard`, {}); setMessage('Employee offboarded and login disabled.'); reload(); } catch (err) { setSubmitError(err); }
  }

  async function deleteEmployee(id) {
    if (!window.confirm('Hard delete this employee? Offboarding is safer for production records.')) return;
    setSubmitError(null); setMessage('');
    try { await remove(`/employees/${id}`); setMessage('Employee deleted.'); reload(); } catch (err) { setSubmitError(err); }
  }

  async function resendLogin(id) {
    setSubmitError(null); setMessage('');
    try { const res = await post(`/employees/${id}/resend-login`, {}); setMessage(`${res.message}${res.temporaryPassword ? ` · Temp password: ${res.temporaryPassword}` : ''}`); reload(); } catch (err) { setSubmitError(err); }
  }

  async function downloadLetter(id, type, code) {
    try {
      const blob = await api(`/employees/${id}/letters/${type}/download`);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `${type}-letter-${code}.pdf`; a.click(); URL.revokeObjectURL(url);
    } catch (err) { setSubmitError(err); }
  }

  return <div className="page">
    <h1>Employees / Onboarding / Offboarding</h1>
    <ErrorBox error={error || submitError} />
    {message && <div className="success-box">{message}</div>}
    {canEditForm && <Card title={editingId ? 'Edit employee details' : 'Create employee + self-service login + detailed onboarding'}>
      <form className="form-grid" onSubmit={saveEmployee}>
        <Field label="Code"><input value={form.employeeCode} onChange={(e) => set('employeeCode', e.target.value)} required /></Field>
        <Field label="First name"><input value={form.firstName} onChange={(e) => set('firstName', e.target.value)} required /></Field>
        <Field label="Last name"><input value={form.lastName} onChange={(e) => set('lastName', e.target.value)} /></Field>
        <Field label="Mail ID / Login email"><input type="email" value={form.email} onChange={(e) => set('email', e.target.value)} placeholder="employee@company.com" required={form.createLogin !== false} /></Field>
        <Field label="WhatsApp / Phone"><input value={form.phone} onChange={(e) => set('phone', e.target.value)} placeholder="919999999999" /></Field>
        <Field label="Login role"><select value={form.role} onChange={(e) => set('role', e.target.value)}><option>EMPLOYEE</option><option>MANAGER</option><option>HR_ADMIN</option></select></Field>
        <Field label="Reporting to / Manager"><select value={form.reportsTo || ''} onChange={(e) => set('reportsTo', e.target.value)}><option value="">No reporting manager / top level</option>{employeeOptions.map((emp) => <option key={emp._id} value={emp._id}>{emp.employeeCode} · {emp.firstName} {emp.lastName}</option>)}</select></Field>
        <Field label="Department"><input value={form.department} onChange={(e) => set('department', e.target.value)} /></Field>
        <Field label="Designation"><input value={form.designation} onChange={(e) => set('designation', e.target.value)} /></Field>
        <Field label="Category"><select value={form.employeeCategory} onChange={(e) => set('employeeCategory', e.target.value)}><option>SALARIED</option><option>WAGES</option></select></Field>
        <Field label="Fresher / Experienced"><select value={form.employmentType} onChange={(e) => set('employmentType', e.target.value)}><option>FRESHER</option><option>EXPERIENCED</option></select></Field>
        <Field label="Experience years"><input type="number" value={form.previousExperienceYears} onChange={(e) => set('previousExperienceYears', Number(e.target.value))} /></Field>
        <Field label="Previous company"><input value={form.previousCompany} onChange={(e) => set('previousCompany', e.target.value)} /></Field>
        <Field label="Joining date"><input type="date" value={form.dateOfJoining} onChange={(e) => set('dateOfJoining', e.target.value)} /></Field>
        <Field label="Birth date"><input type="date" value={form.dateOfBirth} onChange={(e) => set('dateOfBirth', e.target.value)} /></Field>
        <Field label="Biometric code"><input value={form.biometric.code} onChange={(e) => setNested('biometric', 'code', e.target.value)} placeholder="same as ESSL enroll no" /></Field>
        <Field label="Device user ID"><input value={form.biometric.deviceUserId} onChange={(e) => setNested('biometric', 'deviceUserId', e.target.value)} /></Field>
        <Field label="Aadhar"><input value={form.statutory.aadharNumber} onChange={(e) => setNested('statutory', 'aadharNumber', e.target.value)} /></Field>
        <Field label="PAN"><input value={form.statutory.pan} onChange={(e) => setNested('statutory', 'pan', e.target.value)} /></Field>
        <Field label="PF/UAN"><input value={form.statutory.uan} onChange={(e) => setNested('statutory', 'uan', e.target.value)} /></Field>
        <Field label="ESIC number"><input value={form.statutory.esiNumber} onChange={(e) => setNested('statutory', 'esiNumber', e.target.value)} /></Field>
        <Field label="Bank name"><input value={form.bankDetails.bankName} onChange={(e) => setNested('bankDetails', 'bankName', e.target.value)} /></Field>
        <Field label="Bank account"><input value={form.bankDetails.accountNumber} onChange={(e) => setNested('bankDetails', 'accountNumber', e.target.value)} /></Field>
        <Field label="IFSC"><input value={form.bankDetails.ifsc} onChange={(e) => setNested('bankDetails', 'ifsc', e.target.value)} /></Field>
        <Field label="Emergency contact"><input value={form.emergencyContact.name} onChange={(e) => setNested('emergencyContact', 'name', e.target.value)} /></Field>
        <Field label="Emergency phone"><input value={form.emergencyContact.phone} onChange={(e) => setNested('emergencyContact', 'phone', e.target.value)} /></Field>
        <Field label="Gross salary"><input type="number" value={form.salary.gross} onChange={(e) => setNested('salary', 'gross', Number(e.target.value))} /></Field>
        <label className="check"><input type="checkbox" checked={form.probation.enabled} onChange={(e) => setNested('probation', 'enabled', e.target.checked)} /> 6 months probation enabled</label>
        <label className="check"><input type="checkbox" checked={form.canUseGeofencing} onChange={(e) => set('canUseGeofencing', e.target.checked)} /> Geofencing enabled</label>
        <label className="check"><input type="checkbox" checked={form.canUseAnywhereAttendance} onChange={(e) => set('canUseAnywhereAttendance', e.target.checked)} /> Anywhere attendance</label>
        <label className="check"><input type="checkbox" checked={form.createLogin} onChange={(e) => set('createLogin', e.target.checked)} /> Create login (requires Mail ID)</label>
        <label className="check"><input type="checkbox" checked={form.sendWelcome} onChange={(e) => set('sendWelcome', e.target.checked)} /> Send email + WhatsApp login</label>
        <Field label="Current address"><textarea value={form.personalDetails.currentAddress} onChange={(e) => setNested('personalDetails', 'currentAddress', e.target.value)} /></Field>
        <Field label="Permanent address"><textarea value={form.personalDetails.permanentAddress} onChange={(e) => setNested('personalDetails', 'permanentAddress', e.target.value)} /></Field>
        <button className="primary">{editingId ? 'Update Employee' : 'Add Employee'}</button>
        {editingId && <button type="button" onClick={cancelEdit}>Cancel edit</button>}
      </form>
    </Card>}
    {!canEditForm && editingId && <div className="info-box">You do not have permission to edit employee records.</div>}
    <Card title="Employee list">
      {loading ? 'Loading...' : !data?.employees?.length ? <Empty /> : <Table columns={['ID', 'Code', 'Name', 'Mail ID', 'Reports To', 'Type', 'Department', 'Probation', 'Geo', 'Login', 'Letters', 'Actions']} rows={data.employees} renderRow={(e) => (
        <tr key={e._id}><td className="mono small">{e._id}</td><td>{e.employeeCode}</td><td>{e.firstName} {e.lastName}</td><td>{e.email || e.userId?.email || '-'}</td><td>{e.reportsTo ? `${e.reportsTo.employeeCode} · ${e.reportsTo.firstName} ${e.reportsTo.lastName || ''}` : 'Top level'}</td><td>{e.employeeCategory}/{e.employmentType}</td><td>{e.department}</td><td>{e.probation?.status || '-'}</td><td>{e.canUseGeofencing ? 'Yes' : 'No'} / {e.canUseAnywhereAttendance ? 'Anywhere' : 'No'}</td><td>{e.userId ? `${e.userId.role}/${e.userId.status}` : 'No login'}</td><td><button onClick={() => downloadLetter(e._id, 'offer', e.employeeCode)}>Offer</button><button onClick={() => downloadLetter(e._id, 'joining', e.employeeCode)}>Joining</button></td><td className="action-cell">{canUpdate && <button onClick={() => startEdit(e)}>Edit</button>}{canManageLogin && <button onClick={() => resendLogin(e._id)}>Resend login</button>}{canDelete && <button onClick={() => offboard(e._id)}>Offboard</button>}{canDelete && <button onClick={() => deleteEmployee(e._id)}>Delete</button>}{!canUpdate && !canManageLogin && !canDelete && <span className="muted small">No actions</span>}</td></tr>
      )} />}
    </Card>
  </div>;
}
