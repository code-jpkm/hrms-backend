import React, { useState } from 'react';
import { Card, Empty, ErrorBox, Field, Table } from '../components/Ui.jsx';
import { post } from '../api/client.js';
import { useApi } from '../hooks/useApi.js';
import { useAuth } from '../state/AuthContext.jsx';
import { canApplyOnBehalf, hasAbility } from '../utils/permissions.js';

export default function Regularization() {
  const { user } = useAuth();
  const allowOnBehalf = canApplyOnBehalf(user);
  const canApproveRegularization = hasAbility(user, 'REGULARIZATION', 'APPROVE') || ['SUPER_ADMIN', 'HR_ADMIN'].includes(user?.role);
  const { data, error, reload } = useApi('/regularizations', []);
  const { data: employees } = useApi('/employees', []);
  const [form, setForm] = useState({ employeeId: '', date: '', requestedCheckIn: '', requestedCheckOut: '', reason: '' });
  const [submitError, setSubmitError] = useState(null);

  async function apply(e) {
    e.preventDefault();
    setSubmitError(null);
    try { await post('/regularizations/apply', form); reload(); } catch (err) { setSubmitError(err); }
  }

  async function decide(id, status) {
    setSubmitError(null);
    try { await post(`/regularizations/${id}/decision`, { status, remarks: status }); reload(); } catch (err) { setSubmitError(err); }
  }

  return (
    <div className="page">
      <h1>Regularization</h1>
      <ErrorBox error={error || submitError} />
      <Card title="Apply regularization — approval is HR/Admin only">
        <form className="form-grid" onSubmit={apply}>
          {allowOnBehalf && <Field label="Apply on behalf"><select value={form.employeeId || ''} onChange={(e) => setForm((f) => ({ ...f, employeeId: e.target.value }))}><option value="">Myself</option>{(employees?.employees || []).map((emp) => <option key={emp._id} value={emp._id}>{emp.employeeCode} · {emp.firstName} {emp.lastName}</option>)}</select></Field>}
          <Field label="Date"><input type="date" value={form.date} onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} required /></Field>
          <Field label="Requested check-in"><input type="datetime-local" value={form.requestedCheckIn} onChange={(e) => setForm((f) => ({ ...f, requestedCheckIn: e.target.value }))} /></Field>
          <Field label="Requested check-out"><input type="datetime-local" value={form.requestedCheckOut} onChange={(e) => setForm((f) => ({ ...f, requestedCheckOut: e.target.value }))} /></Field>
          <Field label="Reason"><input value={form.reason} onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))} /></Field>
          <button className="primary">Apply</button>
        </form>
      </Card>
      <Card title="Regularization requests">
        {!data?.requests?.length ? <Empty /> : <Table columns={['Employee', 'Date', 'In', 'Out', 'Reason', 'Applied By', 'Status', 'Action']} rows={data.requests} renderRow={(r) => <tr key={r._id}><td>{r.employeeId?.employeeCode}</td><td>{new Date(r.date).toLocaleDateString()}</td><td>{r.requestedCheckIn ? new Date(r.requestedCheckIn).toLocaleString() : '-'}</td><td>{r.requestedCheckOut ? new Date(r.requestedCheckOut).toLocaleString() : '-'}</td><td>{r.reason}</td><td>{r.appliedOnBehalf ? 'HR/Admin on behalf' : 'Self'}</td><td>{r.status}</td><td>{canApproveRegularization && r.status === 'PENDING' && <><button onClick={() => decide(r._id, 'APPROVED')}>Approve</button><button onClick={() => decide(r._id, 'REJECTED')}>Reject</button></>}</td></tr>} />}
      </Card>
    </div>
  );
}
