import React, { useEffect, useState } from 'react';
import { Card, Empty, ErrorBox, Field, Table } from '../components/Ui.jsx';
import { post } from '../api/client.js';
import { useApi } from '../hooks/useApi.js';
import { useAuth } from '../state/AuthContext.jsx';
import { hasAbility } from '../utils/permissions.js';

export default function AttendanceRules() {
  const { user } = useAuth();
  const canManageRules = hasAbility(user, 'ATTENDANCE_RULES', 'MANAGE');
  const canEvaluateRules = hasAbility(user, 'ATTENDANCE_RULES', 'APPROVE') || ['SUPER_ADMIN', 'HR_ADMIN', 'MANAGER'].includes(user?.role);
  const { data, error, reload } = useApi('/attendance-policy', []);
  const [form, setForm] = useState({ lateGraceMinutes: 15, lateGraceDaysPerMonth: 3, lateLopAfterGraceDays: 0.5, permissionLimitPerMonth: 3, earlyLeaveAllowedMinutes: 10, earlyLeaveHalfDayAfterMinutes: 90, earlyLeaveLopDays: 0.5, customRules: [] });
  const [custom, setCustom] = useState({ name: '', condition: 'LATE_IN_MINUTES_GT', thresholdMinutes: 0, lopDays: 0.5, priority: 100, active: true });
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [submitError, setSubmitError] = useState(null);
  const [message, setMessage] = useState('');
  useEffect(() => { if (data?.policy) setForm((f) => ({ ...f, ...data.policy, customRules: data.policy.customRules || [] })); }, [data]);
  function set(key, value) { setForm((f) => ({ ...f, [key]: value })); }
  function addCustomRule() {
    if (!custom.name) return;
    setForm((f) => ({ ...f, customRules: [...(f.customRules || []), custom] }));
    setCustom({ name: '', condition: 'LATE_IN_MINUTES_GT', thresholdMinutes: 0, lopDays: 0.5, priority: 100, active: true });
  }
  function removeCustomRule(i) { setForm((f) => ({ ...f, customRules: (f.customRules || []).filter((_, idx) => idx !== i) })); }
  async function save(e) {
    e.preventDefault(); setSubmitError(null); setMessage('');
    try { await post('/attendance-policy', form); setMessage('Attendance deduction rules saved.'); reload(); } catch (err) { setSubmitError(err); }
  }
  async function evaluate() {
    setSubmitError(null); setMessage('');
    try { const res = await post('/attendance-policy/evaluate-month', { month }); setMessage(`Rules applied to ${res.evaluated} attendance records.`); } catch (err) { setSubmitError(err); }
  }
  return <div className="page">
    <h1>Rules Studio</h1>
    <ErrorBox error={error || submitError} />
    {message && <div className="success-box">{message}</div>}
    <Card title="Late-in / early-leave policy">
      <form className="form-grid" onSubmit={save}>
        <Field label="Late grace minutes"><input type="number" value={form.lateGraceMinutes || 0} onChange={(e) => set('lateGraceMinutes', Number(e.target.value))} /></Field>
        <Field label="Grace days per month"><input type="number" value={form.lateGraceDaysPerMonth || 0} onChange={(e) => set('lateGraceDaysPerMonth', Number(e.target.value))} /></Field>
        <Field label="LOP after grace days"><input type="number" step="0.5" value={form.lateLopAfterGraceDays || 0} onChange={(e) => set('lateLopAfterGraceDays', Number(e.target.value))} /></Field>
        <Field label="Combined permissions/month"><input type="number" value={form.permissionLimitPerMonth || 0} onChange={(e) => set('permissionLimitPerMonth', Number(e.target.value))} /></Field>
        <Field label="Early leave free minutes"><input type="number" value={form.earlyLeaveAllowedMinutes || 0} onChange={(e) => set('earlyLeaveAllowedMinutes', Number(e.target.value))} /></Field>
        <Field label="Early leave permission after minutes"><input type="number" value={form.earlyLeavePermissionRequiredAfterMinutes || 0} onChange={(e) => set('earlyLeavePermissionRequiredAfterMinutes', Number(e.target.value))} /></Field>
        <Field label="Early leave half day after minutes"><input type="number" value={form.earlyLeaveHalfDayAfterMinutes || 0} onChange={(e) => set('earlyLeaveHalfDayAfterMinutes', Number(e.target.value))} /></Field>
        <Field label="Early leave LOP"><input type="number" step="0.5" value={form.earlyLeaveLopDays || 0} onChange={(e) => set('earlyLeaveLopDays', Number(e.target.value))} /></Field>
        {canManageRules && <button className="primary">Save all rules</button>}
      </form>
      <p className="muted small">Every value here is HR-editable. HR/Admin can also override calculated LOP from Attendance.</p>
    </Card>
    {canManageRules && <Card title="Add custom deduction rule">
      <div className="form-grid">
        <Field label="Rule name"><input value={custom.name} onChange={(e) => setCustom((c) => ({ ...c, name: e.target.value }))} placeholder="Example: More than 30m late = 0.5 LOP" /></Field>
        <Field label="Condition"><select value={custom.condition} onChange={(e) => setCustom((c) => ({ ...c, condition: e.target.value }))}><option>LATE_IN_MINUTES_GT</option><option>EARLY_LEAVE_MINUTES_GT</option><option>HALF_DAY</option><option>MANUAL</option></select></Field>
        <Field label="Threshold minutes"><input type="number" value={custom.thresholdMinutes} onChange={(e) => setCustom((c) => ({ ...c, thresholdMinutes: Number(e.target.value) }))} /></Field>
        <Field label="LOP days"><input type="number" step="0.5" value={custom.lopDays} onChange={(e) => setCustom((c) => ({ ...c, lopDays: Number(e.target.value) }))} /></Field>
        <Field label="Priority"><input type="number" value={custom.priority} onChange={(e) => setCustom((c) => ({ ...c, priority: Number(e.target.value) }))} /></Field>
        <button type="button" onClick={addCustomRule}>Add to unsaved list</button>
      </div>
      {!form.customRules?.length ? <Empty>No custom rules added.</Empty> : <Table columns={['Name', 'Condition', 'Threshold', 'LOP', 'Priority', 'Remove']} rows={form.customRules} renderRow={(r, i) => <tr key={`${r.name}-${i}`}><td>{r.name}</td><td>{r.condition}</td><td>{r.thresholdMinutes}</td><td>{r.lopDays}</td><td>{r.priority}</td><td><button onClick={() => removeCustomRule(i)}>Remove</button></td></tr>} />}
    </Card>}
    {canEvaluateRules && <Card title="Apply rules to a month">
      <div className="actions-row"><Field label="Month"><input type="month" value={month} onChange={(e) => setMonth(e.target.value)} /></Field><button onClick={evaluate}>Recalculate attendance deductions</button></div>
    </Card>}
  </div>;
}
