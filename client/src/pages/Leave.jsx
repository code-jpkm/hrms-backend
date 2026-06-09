import React, { useMemo, useState } from 'react';
import { Card, Empty, ErrorBox, Field, Table } from '../components/Ui.jsx';
import { api, post } from '../api/client.js';
import { useApi } from '../hooks/useApi.js';
import { useAuth } from '../state/AuthContext.jsx';
import { canApplyOnBehalf, hasAbility } from '../utils/permissions.js';

export default function Leave() {
  const { user, employee } = useAuth();
  const allowOnBehalf = canApplyOnBehalf(user);
  const canManageLeave = hasAbility(user, 'LEAVE', 'MANAGE');
  const canApproveLeave = hasAbility(user, 'LEAVE', 'APPROVE') || ['SUPER_ADMIN', 'HR_ADMIN', 'MANAGER'].includes(user?.role);
  const { data: balances, error: balanceError, reload: reloadBalances } = useApi('/leaves/balances', []);
  const { data: requests, error: requestError, reload: reloadRequests } = useApi('/leaves/requests', []);
  const { data: policies, error: policyError, reload: reloadPolicies } = useApi('/leaves/policies', []);
  const { data: grants, error: grantError, reload: reloadGrants } = useApi('/leaves/grants', []);
  const { data: employees } = useApi('/employees', []);
  const employeeList = employees?.employees || [];
  const [form, setForm] = useState({ employeeId: '', requestType: 'LEAVE', leaveType: 'EL', fromDate: '', toDate: '', dayPart: 'FULL', reason: '' });
  const [manual, setManual] = useState({ employeeId: '', employeeCode: '', leaveType: 'COMP_OFF', days: 1, grantType: 'COMP_OFF', remarks: '' });
  const [policy, setPolicy] = useState({ leaveType: 'COMP_OFF', monthlyAccrual: 0, yearlyLimit: 12, carryForward: true, requiresApproval: true, active: true });
  const [lookup, setLookup] = useState({ employeeId: '', search: '' });
  const [lookupBalances, setLookupBalances] = useState(null);
  const [error, setError] = useState(null);
  const [message, setMessage] = useState('');
  function set(key, value) { setForm((f) => ({ ...f, [key]: value })); }

  const filteredEmployees = useMemo(() => {
    const q = lookup.search.trim().toLowerCase();
    if (!q) return employeeList;
    return employeeList.filter((emp) => `${emp.employeeCode} ${emp.firstName} ${emp.lastName || ''} ${emp.department || ''}`.toLowerCase().includes(q));
  }, [employeeList, lookup.search]);

  async function apply(e) {
    e.preventDefault(); setError(null); setMessage('');
    try { await post('/leaves/apply', form); setMessage('Request submitted.'); reloadRequests(); reloadBalances(); } catch (err) { setError(err); }
  }

  async function manualAdd(e) {
    e.preventDefault(); setError(null); setMessage('');
    try {
      await post('/leaves/manual-add', manual.employeeId ? { ...manual, employeeCode: undefined } : manual);
      setMessage('Extra leave/comp off granted.'); reloadBalances(); reloadGrants();
      if (lookup.employeeId) loadLookupBalance(lookup.employeeId);
    } catch (err) { setError(err); }
  }

  async function savePolicy(e) {
    e.preventDefault(); setError(null); setMessage('');
    try { await post('/leaves/policies', policy); setMessage('Leave type/rule saved.'); reloadPolicies(); } catch (err) { setError(err); }
  }

  async function decide(id, status) {
    setError(null); setMessage('');
    try { await post(`/leaves/${id}/decision`, { status, remarks: status }); setMessage(`Request ${status.toLowerCase()}.`); reloadRequests(); reloadBalances(); if (lookup.employeeId) loadLookupBalance(lookup.employeeId); } catch (err) { setError(err); }
  }

  async function loadLookupBalance(id = lookup.employeeId) {
    if (!id) return;
    setError(null); setMessage('');
    try {
      const data = await api(`/leaves/balances?employeeId=${encodeURIComponent(id)}`);
      setLookupBalances(data.balances || []);
    } catch (err) { setError(err); }
  }

  const lookupEmployee = employeeList.find((emp) => emp._id === lookup.employeeId);

  return (
    <div className="page">
      <h1>Leave / WFH / Comp Off</h1>
      <ErrorBox error={error || balanceError || requestError || policyError || grantError} />
      {message && <div className="success-box">{message}</div>}
      <div className="grid-2">
        <Card title="Apply leave or WFH">
          <form className="form-grid" onSubmit={apply}>
            {allowOnBehalf && <Field label="Apply on behalf"><select value={form.employeeId || ''} onChange={(e) => set('employeeId', e.target.value)}><option value="">Myself</option>{employeeList.map((emp) => <option key={emp._id} value={emp._id}>{emp.employeeCode} · {emp.firstName} {emp.lastName}</option>)}</select></Field>}
            <Field label="Type"><select value={form.requestType} onChange={(e) => set('requestType', e.target.value)}><option>LEAVE</option><option>WFH</option></select></Field>
            <Field label="Leave type"><select value={form.leaveType} onChange={(e) => set('leaveType', e.target.value)}><option>EL</option><option>COMP_OFF</option><option>CL</option><option>SL</option>{(policies?.policies || []).map((p) => <option key={p._id}>{p.leaveType}</option>)}</select></Field>
            <Field label="From"><input type="date" value={form.fromDate} onChange={(e) => set('fromDate', e.target.value)} required /></Field>
            <Field label="To"><input type="date" value={form.toDate} onChange={(e) => set('toDate', e.target.value)} required /></Field>
            <Field label="Day part"><select value={form.dayPart} onChange={(e) => set('dayPart', e.target.value)}><option>FULL</option><option>FIRST_HALF</option><option>SECOND_HALF</option></select></Field>
            <Field label="Reason"><input value={form.reason} onChange={(e) => set('reason', e.target.value)} /></Field>
            <button className="primary">Apply</button>
          </form>
        </Card>
        {canManageLeave && <Card title="HR extra leave grant / comp off">
          <form className="form-grid" onSubmit={manualAdd}>
            <Field label="Employee"><select value={manual.employeeId || ''} onChange={(e) => setManual((m) => ({ ...m, employeeId: e.target.value, employeeCode: '' }))}><option value="">Select employee or enter code below</option>{employeeList.map((emp) => <option key={emp._id} value={emp._id}>{emp.employeeCode} · {emp.firstName} {emp.lastName}</option>)}</select></Field>
            <Field label="Employee code fallback"><input value={manual.employeeCode} onChange={(e) => setManual((m) => ({ ...m, employeeCode: e.target.value.toUpperCase(), employeeId: '' }))} placeholder="FAC001 / OFC001" required={!manual.employeeId} /></Field>
            <Field label="Leave type"><input value={manual.leaveType} onChange={(e) => setManual((m) => ({ ...m, leaveType: e.target.value.toUpperCase() }))} /></Field>
            <Field label="Days"><input type="number" step="0.5" value={manual.days} onChange={(e) => setManual((m) => ({ ...m, days: e.target.value }))} /></Field>
            <Field label="Grant type"><select value={manual.grantType} onChange={(e) => setManual((m) => ({ ...m, grantType: e.target.value }))}><option>COMP_OFF</option><option>MANUAL</option><option>ADJUSTMENT</option><option>SPECIAL</option><option>OPENING_BALANCE</option></select></Field>
            <Field label="Reason"><input value={manual.remarks} onChange={(e) => setManual((m) => ({ ...m, remarks: e.target.value }))} required /></Field>
            <button>Add leave grant</button>
          </form>
        </Card>}
      </div>
      {canManageLeave && <Card title="Leave type / accrual rule creator">
        <form className="form-grid" onSubmit={savePolicy}>
          <Field label="Leave type"><input value={policy.leaveType} onChange={(e) => setPolicy((p) => ({ ...p, leaveType: e.target.value.toUpperCase() }))} /></Field>
          <Field label="Monthly accrual"><input type="number" step="0.5" value={policy.monthlyAccrual} onChange={(e) => setPolicy((p) => ({ ...p, monthlyAccrual: Number(e.target.value) }))} /></Field>
          <Field label="Yearly limit"><input type="number" step="0.5" value={policy.yearlyLimit} onChange={(e) => setPolicy((p) => ({ ...p, yearlyLimit: Number(e.target.value) }))} /></Field>
          <label className="check"><input type="checkbox" checked={policy.carryForward} onChange={(e) => setPolicy((p) => ({ ...p, carryForward: e.target.checked }))} /> Carry forward</label>
          <label className="check"><input type="checkbox" checked={policy.requiresApproval} onChange={(e) => setPolicy((p) => ({ ...p, requiresApproval: e.target.checked }))} /> Requires approval</label>
          <button className="primary">Save leave type/rule</button>
        </form>
        <p className="muted small">HR can add EL, CL, SL, COMP_OFF or any new leave type and later grant extra balance manually.</p>
      </Card>}

      <Card title="My leave balance">
        <p className="muted small">{employee?.employeeCode ? `${employee.employeeCode} · ` : ''}Your remaining leave is shown below.</p>
        {!balances?.balances?.length ? <Empty /> : <Table columns={['Leave Type', 'Accrued', 'Manual/Grant', 'Used', 'Available']} rows={balances.balances} renderRow={(b) => <tr key={b._id}><td>{b.leaveType}</td><td>{b.accrued}</td><td>{b.manualAdjusted}</td><td>{b.used}</td><td><strong>{b.available}</strong></td></tr>} />}
      </Card>

      {canManageLeave && <Card title="HR/Admin leave balance lookup">
        <div className="lookup-title">
          <p className="muted small">Search/select any employee to check remaining EL, CL, SL, COMP_OFF or other leave types.</p>
        </div>
        <div className="form-grid">
          <Field label="Search employee"><input value={lookup.search} onChange={(e) => setLookup((l) => ({ ...l, search: e.target.value }))} placeholder="Search code/name/department" /></Field>
          <Field label="Employee"><select value={lookup.employeeId} onChange={(e) => { setLookup((l) => ({ ...l, employeeId: e.target.value })); setLookupBalances(null); }}><option value="">Select employee</option>{filteredEmployees.map((emp) => <option key={emp._id} value={emp._id}>{emp.employeeCode} · {emp.firstName} {emp.lastName}</option>)}</select></Field>
          <button type="button" className="primary" onClick={() => loadLookupBalance()} disabled={!lookup.employeeId}>Check balance</button>
        </div>
        {lookupEmployee && <p className="muted small">Selected: <strong>{lookupEmployee.employeeCode} · {lookupEmployee.firstName} {lookupEmployee.lastName}</strong></p>}
        {lookupBalances && (!lookupBalances.length ? <Empty>No balances found for this employee.</Empty> : <Table columns={['Leave Type', 'Accrued', 'Manual/Grant', 'Used', 'Available']} rows={lookupBalances} renderRow={(b) => <tr key={b._id}><td>{b.leaveType}</td><td>{b.accrued}</td><td>{b.manualAdjusted}</td><td>{b.used}</td><td><strong>{b.available}</strong></td></tr>} />)}
      </Card>}

      <Card title="Leave policies">
        {!policies?.policies?.length ? <Empty /> : <Table columns={['Type', 'Monthly', 'Yearly', 'Carry', 'Approval', 'Active']} rows={policies.policies} renderRow={(p) => <tr key={p._id}><td>{p.leaveType}</td><td>{p.monthlyAccrual}</td><td>{p.yearlyLimit}</td><td>{p.carryForward ? 'Yes' : 'No'}</td><td>{p.requiresApproval ? 'Yes' : 'No'}</td><td>{p.active ? 'Yes' : 'No'}</td></tr>} />}
      </Card>
      {canManageLeave && <Card title="Recent leave grants">
        {!grants?.grants?.length ? <Empty /> : <Table columns={['Employee', 'Type', 'Days', 'Grant', 'Reason', 'Date']} rows={grants.grants} renderRow={(g) => <tr key={g._id}><td>{g.employeeId?.employeeCode}</td><td>{g.leaveType}</td><td>{g.days}</td><td>{g.grantType}</td><td>{g.reason || '-'}</td><td>{new Date(g.createdAt).toLocaleString()}</td></tr>} />}
      </Card>}
      <Card title="Requests">
        {!requests?.requests?.length ? <Empty /> : <Table columns={['Employee', 'Type', 'From', 'To', 'Day Part', 'Days', 'Applied By', 'Status', 'Approver', 'Action']} rows={requests.requests} renderRow={(r) => <tr key={r._id}><td>{r.employeeId?.employeeCode}</td><td>{r.requestType} / {r.leaveType}</td><td>{new Date(r.fromDate).toLocaleDateString()}</td><td>{new Date(r.toDate).toLocaleDateString()}</td><td>{r.dayPart}</td><td>{r.days}</td><td>{r.appliedOnBehalf ? 'HR/Admin on behalf' : 'Self'}</td><td>{r.status}</td><td>{r.approverEmployeeId?.employeeCode || '-'}</td><td>{canApproveLeave && r.status === 'PENDING' && <><button onClick={() => decide(r._id, 'APPROVED')}>Approve</button><button onClick={() => decide(r._id, 'REJECTED')}>Reject</button></>}</td></tr>} />}
      </Card>
    </div>
  );
}
