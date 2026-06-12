import React, { useState } from 'react';
import { Card, Empty, ErrorBox, Field, Table } from '../components/Ui.jsx';
import { post } from '../api/client.js';
import { useApi } from '../hooks/useApi.js';
import { useAuth } from '../state/AuthContext.jsx';
import { hasAbility } from '../utils/permissions.js';

const sampleBulk = JSON.stringify({ shifts: [
  { name: 'General 09:30-18:30', startTime: '09:30', endTime: '18:30', graceMinutes: 15, fullDayMinutes: 480, halfDayMinutes: 240 },
  { name: 'Night 20:00-08:00', startTime: '20:00', endTime: '08:00', crossesMidnight: true, fullDayMinutes: 480, halfDayMinutes: 240 },
  { name: '24 Hour 20:00-20:00', startTime: '20:00', endTime: '20:00', durationMinutes: 1440, crossesMidnight: true, fullDayMinutes: 960, halfDayMinutes: 480 }
] }, null, 2);

export default function Shifts() {
  const { user } = useAuth();
  const canManageShifts = hasAbility(user, 'SHIFTS', 'MANAGE');
  const { data: shifts, error: shiftError, reload: reloadShifts } = useApi('/shifts', []);
  const { data: assignments, error: assignError, reload: reloadAssignments } = useApi('/shifts/assignments', []);
  const { data: employees, error: employeeError } = useApi('/employees', []);
  const [form, setForm] = useState({ name: '', startTime: '09:30', endTime: '18:30', durationMinutes: 0, crossesMidnight: false, graceMinutes: 10, allowedEarlyInMinutes: 120, allowedLateOutMinutes: 120, fullDayMinutes: 480, halfDayMinutes: 240 });
  const [bulk, setBulk] = useState(sampleBulk);
  const [assign, setAssign] = useState({ shiftId: '', fromDate: '', toDate: '', recalculateAttendance: true, forceRecalculate: false });
  const [reprocessForm, setReprocessForm] = useState({ fromDate: '', toDate: '', reason: 'Manual shift correction reprocess', force: false });
  const [employeeSearch, setEmployeeSearch] = useState('');
  const [selectedEmployeeIds, setSelectedEmployeeIds] = useState([]);
  const [error, setError] = useState(null);
  const [message, setMessage] = useState('');

  async function create(e) {
    e.preventDefault(); setError(null); setMessage('');
    try { await post('/shifts', form); setMessage('Shift created.'); reloadShifts(); } catch (err) { setError(err); }
  }
  async function bulkCreate() {
    setError(null); setMessage('');
    try { const res = await post('/shifts/bulk', JSON.parse(bulk)); setMessage(`${res.count} shift(s) saved.`); reloadShifts(); } catch (err) { setError(err); }
  }
  const filteredEmployees = (employees?.employees || []).filter((emp) => {
    const q = employeeSearch.trim().toLowerCase();
    if (!q) return true;
    return `${emp.employeeCode} ${emp.firstName} ${emp.lastName || ''} ${emp.department || ''}`.toLowerCase().includes(q);
  });
  function toggleEmployee(id) {
    setSelectedEmployeeIds((ids) => ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
  }
  function selectVisibleEmployees() {
    setSelectedEmployeeIds((ids) => Array.from(new Set([...ids, ...filteredEmployees.map((emp) => emp._id)])));
  }
  async function assignShift(e) {
    e.preventDefault(); setError(null); setMessage('');
    try {
      const res = await post('/shifts/assign', { ...assign, employeeIds: selectedEmployeeIds });
      const recalcText = res.reprocess ? ` Attendance recalculated: ${res.reprocess.updated} updated, ${res.reprocess.created} created, ${res.reprocess.markedAbsent} marked absent, ${res.reprocess.protectedSkipped} protected skipped.` : '';
      setMessage(`${res.count || selectedEmployeeIds.length} employee(s) assigned to shift.${recalcText}`);
      setSelectedEmployeeIds([]);
      reloadAssignments();
    } catch (err) { setError(err); }
  }

  async function reprocessAttendance() {
    setError(null); setMessage('');
    try {
      const res = await post('/shifts/reprocess-attendance', { ...reprocessForm, employeeIds: selectedEmployeeIds });
      const r = res.reprocess || {};
      setMessage(`Attendance reprocessed for ${r.count || 0} employee(s): ${r.updated || 0} updated, ${r.created || 0} created, ${r.markedAbsent || 0} marked absent, ${r.protectedSkipped || 0} protected skipped.`);
    } catch (err) { setError(err); }
  }

  return (
    <div className="page">
      <h1>Shift Assignment & Check</h1>
      <ErrorBox error={error || shiftError || assignError || employeeError} />
      {message && <div className="success-box">{message}</div>}
      {canManageShifts && <div className="grid-2">
        <Card title="Create shift, including overnight / 24-hour">
          <form className="form-grid" onSubmit={create}>
            <Field label="Name"><input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} required /></Field>
            <Field label="Start"><input type="time" value={form.startTime} onChange={(e) => setForm((f) => ({ ...f, startTime: e.target.value }))} /></Field>
            <Field label="End"><input type="time" value={form.endTime} onChange={(e) => setForm((f) => ({ ...f, endTime: e.target.value }))} /></Field>
            <Field label="Duration minutes"><input type="number" value={form.durationMinutes} onChange={(e) => setForm((f) => ({ ...f, durationMinutes: Number(e.target.value) }))} placeholder="0 = auto" /></Field>
            <Field label="Grace"><input type="number" value={form.graceMinutes} onChange={(e) => setForm((f) => ({ ...f, graceMinutes: Number(e.target.value) }))} /></Field>
            <Field label="Early window"><input type="number" value={form.allowedEarlyInMinutes} onChange={(e) => setForm((f) => ({ ...f, allowedEarlyInMinutes: Number(e.target.value) }))} /></Field>
            <Field label="Late-out window"><input type="number" value={form.allowedLateOutMinutes} onChange={(e) => setForm((f) => ({ ...f, allowedLateOutMinutes: Number(e.target.value) }))} /></Field>
            <Field label="Full-day min"><input type="number" value={form.fullDayMinutes} onChange={(e) => setForm((f) => ({ ...f, fullDayMinutes: Number(e.target.value) }))} /></Field>
            <Field label="Half-day min"><input type="number" value={form.halfDayMinutes} onChange={(e) => setForm((f) => ({ ...f, halfDayMinutes: Number(e.target.value) }))} /></Field>
            <label className="check"><input type="checkbox" checked={form.crossesMidnight} onChange={(e) => setForm((f) => ({ ...f, crossesMidnight: e.target.checked }))} /> Crosses midnight</label>
            <button className="primary">Create</button>
          </form>
        </Card>
        <Card title="Bulk assign shift with searchable employee multi-select">
          <form className="form-grid" onSubmit={assignShift}>
            <Field label="Search employee"><input value={employeeSearch} onChange={(e) => setEmployeeSearch(e.target.value)} placeholder="Search by code, name or department" /></Field>
            <Field label="Shift"><select value={assign.shiftId} onChange={(e) => setAssign((f) => ({ ...f, shiftId: e.target.value }))} required><option value="">Select</option>{(shifts?.shifts || []).map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}</select></Field>
            <Field label="From"><input type="date" value={assign.fromDate} onChange={(e) => setAssign((f) => ({ ...f, fromDate: e.target.value }))} required /></Field>
            <Field label="To"><input type="date" value={assign.toDate} onChange={(e) => setAssign((f) => ({ ...f, toDate: e.target.value }))} required /></Field>
            <label className="check"><input type="checkbox" checked={assign.recalculateAttendance} onChange={(e) => setAssign((f) => ({ ...f, recalculateAttendance: e.target.checked }))} /> Recalculate attendance for this date range immediately</label>
            <label className="check"><input type="checkbox" checked={assign.forceRecalculate} onChange={(e) => setAssign((f) => ({ ...f, forceRecalculate: e.target.checked }))} /> Force recalc even if attendance has leave/WFH/override</label>
            <div className="actions-row"><button type="button" onClick={selectVisibleEmployees}>Select visible</button><button type="button" onClick={() => setSelectedEmployeeIds([])}>Clear</button></div>
            <button className="primary" disabled={!selectedEmployeeIds.length}>Assign {selectedEmployeeIds.length || ''} employee(s)</button>
          </form>
          <div className="muted small" style={{ marginTop: 10 }}>Selected: {selectedEmployeeIds.length}. Search, tick multiple employees, then assign the same shift in bulk. When recalculation is on, HRMS rebuilds attendance from raw fingerprint punches so wrong shift assignments do not create false LOP.</div>
          <div className="employee-checkbox-list">
            {!filteredEmployees.length ? <span className="muted small">No employee found.</span> : filteredEmployees.map((emp) => (
              <label className="check compact" key={emp._id}>
                <input type="checkbox" checked={selectedEmployeeIds.includes(emp._id)} onChange={() => toggleEmployee(emp._id)} />
                {emp.employeeCode} · {emp.firstName} {emp.lastName} <span className="muted">{emp.department || ''}</span>
              </label>
            ))}
          </div>
        </Card>
        <Card title="Manual attendance reprocess after shift correction">
          <div className="form-grid">
            <Field label="From"><input type="date" value={reprocessForm.fromDate} onChange={(e) => setReprocessForm((f) => ({ ...f, fromDate: e.target.value }))} /></Field>
            <Field label="To"><input type="date" value={reprocessForm.toDate} onChange={(e) => setReprocessForm((f) => ({ ...f, toDate: e.target.value }))} /></Field>
            <Field label="Reason"><input value={reprocessForm.reason} onChange={(e) => setReprocessForm((f) => ({ ...f, reason: e.target.value }))} /></Field>
            <label className="check"><input type="checkbox" checked={reprocessForm.force} onChange={(e) => setReprocessForm((f) => ({ ...f, force: e.target.checked }))} /> Force protected attendance also</label>
            <button type="button" className="primary" disabled={!selectedEmployeeIds.length || !reprocessForm.fromDate || !reprocessForm.toDate} onClick={reprocessAttendance}>Reprocess selected employee attendance</button>
          </div>
          <p className="muted small">Use this when a past shift assignment was corrected after duty. Select employee(s) above, choose the date range, and HRMS will re-read raw punches and recalculate late, early leave and LOP.</p>
        </Card>
      </div>}
      {canManageShifts && <Card title="Bulk create 50–60 shifts from JSON">
        <textarea rows="9" value={bulk} onChange={(e) => setBulk(e.target.value)} />
        <button onClick={bulkCreate}>Save bulk shifts</button>
      </Card>}
      <Card title="Shifts">
        {!shifts?.shifts?.length ? <Empty /> : <Table columns={['Name', 'Start', 'End', 'Duration', 'Overnight', 'Full/Half', 'Grace']} rows={shifts.shifts} renderRow={(s) => <tr key={s._id}><td>{s.name}</td><td>{s.startTime}</td><td>{s.endTime}</td><td>{s.durationMinutes} min</td><td>{s.crossesMidnight ? 'Yes' : 'No'}</td><td>{s.fullDayMinutes}/{s.halfDayMinutes}</td><td>{s.graceMinutes}</td></tr>} />}
      </Card>
      <Card title="Assignments">
        {!assignments?.assignments?.length ? <Empty /> : <Table columns={['Employee', 'Shift', 'From', 'To']} rows={assignments.assignments} renderRow={(a) => <tr key={a._id}><td>{a.employeeId?.employeeCode} {a.employeeId?.firstName}</td><td>{a.shiftId?.name}</td><td>{a.fromDate ? new Date(a.fromDate).toLocaleDateString() : '-'}</td><td>{a.toDate ? new Date(a.toDate).toLocaleDateString() : '-'}</td></tr>} />}
      </Card>
    </div>
  );
}
