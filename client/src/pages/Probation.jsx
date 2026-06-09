import React, { useState } from 'react';
import { Card, Empty, ErrorBox, Field, Table } from '../components/Ui.jsx';
import { post } from '../api/client.js';
import { useApi } from '../hooks/useApi.js';
import { useAuth } from '../state/AuthContext.jsx';
import { hasAbility } from '../utils/permissions.js';

export default function Probation() {
  const { user } = useAuth();
  const canManageProbation = hasAbility(user, 'PROBATION', 'MANAGE');
  const { data, error, reload } = useApi('/probation', []);
  const [form, setForm] = useState({ extensionMonths: 1, remarks: '' });
  const [submitError, setSubmitError] = useState(null);
  const [message, setMessage] = useState('');
  async function runReminders() {
    setSubmitError(null); setMessage('');
    try { const res = await post('/probation/run-reminders', {}); setMessage(`Probation reminder run done. Created/reviewed ${res.created}, reminded ${res.reminded}.`); reload(); } catch (err) { setSubmitError(err); }
  }
  async function decide(id, action) {
    setSubmitError(null); setMessage('');
    try { await post(`/probation/${id}/decision`, { action, extensionMonths: form.extensionMonths, remarks: form.remarks }); setMessage(action === 'CONFIRM' ? 'Employee confirmed.' : 'Probation extended.'); reload(); } catch (err) { setSubmitError(err); }
  }
  return <div className="page">
    <h1>Probation Confirmation</h1>
    <ErrorBox error={error || submitError} />
    {message && <div className="success-box">{message}</div>}
    <Card title="6-month probation automation">
      <p className="muted small">System checks employees whose probation is due, sends email/WhatsApp to their reporting manager, and manager can confirm or extend probation.</p>
      <div className="actions-row">{canManageProbation && <button className="primary" onClick={runReminders}>Run reminders now</button>}<Field label="Extension months"><input type="number" value={form.extensionMonths} onChange={(e) => setForm((f) => ({ ...f, extensionMonths: Number(e.target.value) }))} /></Field><Field label="Remarks"><input value={form.remarks} onChange={(e) => setForm((f) => ({ ...f, remarks: e.target.value }))} /></Field></div>
    </Card>
    <Card title="Pending reviews">
      {!data?.reviews?.length ? <Empty /> : <Table columns={['Employee', 'Department', 'Due date', 'Manager', 'Status', 'Actions']} rows={data.reviews} renderRow={(r) => <tr key={r._id}>
        <td>{r.employeeId?.employeeCode} {r.employeeId?.firstName} {r.employeeId?.lastName}</td><td>{r.employeeId?.department}</td><td>{new Date(r.dueDate).toLocaleDateString()}</td><td>{r.managerEmployeeId?.employeeCode || '-'}</td><td>{r.status}</td><td>{r.status === 'PENDING_MANAGER' && <><button onClick={() => decide(r._id, 'CONFIRM')}>Confirm</button><button onClick={() => decide(r._id, 'EXTEND')}>Extend</button></>}</td>
      </tr>} />}
    </Card>
  </div>;
}
