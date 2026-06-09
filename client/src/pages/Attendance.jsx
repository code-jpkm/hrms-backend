import React, { useEffect, useMemo, useState } from 'react';
import { Card, Empty, ErrorBox, Field, Table } from '../components/Ui.jsx';
import { post } from '../api/client.js';
import { useApi } from '../hooks/useApi.js';
import { useAuth } from '../state/AuthContext.jsx';
import { hasAbility } from '../utils/permissions.js';

function statusClass(status) {
  return `cal-day ${String(status || '').toLowerCase()}`;
}

export default function Attendance() {
  const { user, employee } = useAuth();
  const canOverride = hasAbility(user, 'ATTENDANCE', 'OVERRIDE');
  const canImport = hasAbility(user, 'ATTENDANCE', 'IMPORT');
  const canEvaluate = hasAbility(user, 'ATTENDANCE', 'EVALUATE') || ['SUPER_ADMIN', 'HR_ADMIN', 'MANAGER'].includes(user?.role);
  const [range, setRange] = useState({ from: '', to: '' });
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [calendarEmployeeId, setCalendarEmployeeId] = useState(employee?._id || '');
  const query = `/attendance${range.from || range.to ? `?from=${range.from}&to=${range.to}` : ''}`;
  const { data, error, loading, reload } = useApi(query, [query]);
  const { data: employeesData } = useApi('/employees', []);
  const calendarQuery = `/attendance/calendar?month=${month}${calendarEmployeeId ? `&employeeId=${calendarEmployeeId}` : ''}`;
  const { data: calendar, error: calendarError, reload: reloadCalendar } = useApi(calendarQuery, [calendarQuery]);
  const [override, setOverride] = useState({ employeeId: '', date: '', checkIn: '', checkOut: '', status: 'PRESENT', dayPart: 'FULL', lopDays: 0, remarks: '', overrideCategory: 'SPECIAL' });
  const [biometric, setBiometric] = useState('[{"employeeCode":"FAC002","timestamp":"2026-05-30T09:30:00.000Z","deviceId":"FACTORY-ZK-01","locationName":"Factory"}]');
  const [submitError, setSubmitError] = useState(null);
  const employees = employeesData?.employees || [];

  useEffect(() => {
    if (!calendarEmployeeId && employees.length) setCalendarEmployeeId(employees[0]._id);
  }, [calendarEmployeeId, employees]);

  const blanks = useMemo(() => {
    const first = calendar?.days?.[0]?.weekday || 0;
    return Array.from({ length: first });
  }, [calendar]);

  async function mark(mode) {
    setSubmitError(null);
    try {
      const body = await new Promise((resolve) => navigator.geolocation ? navigator.geolocation.getCurrentPosition((pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }), () => resolve({ lat: 22.5726, lng: 88.3639 })) : resolve({ lat: 22.5726, lng: 88.3639 }));
      await post(`/attendance/mobile-check-${mode}`, body);
      reload(); reloadCalendar();
    } catch (err) { setSubmitError(err); }
  }

  async function submitOverride(e) {
    e.preventDefault();
    setSubmitError(null);
    try { await post('/attendance/override', override); reload(); reloadCalendar(); } catch (err) { setSubmitError(err); }
  }

  async function quickLopOverride(attendance) {
    const reason = window.prompt('Reason for LOP override / special approval?');
    if (!reason) return;
    const lopDays = Number(window.prompt('Final LOP days? Use 0 to waive deduction.', String(attendance.lopDays || 0)) || 0);
    const status = window.prompt('Optional status override: PRESENT / HALF_DAY / ABSENT / LEAVE / WFH. Leave blank to keep same.', attendance.status || '') || undefined;
    setSubmitError(null);
    try {
      await post('/attendance/lop-override', { attendanceId: attendance._id, lopDays, reason, category: 'SPECIAL', status });
      reload(); reloadCalendar();
    } catch (err) { setSubmitError(err); }
  }


  async function importLogs() {
    setSubmitError(null);
    try { await post('/attendance/import-biometric', { logs: JSON.parse(biometric) }); reload(); reloadCalendar(); } catch (err) { setSubmitError(err); }
  }

  async function evaluateMonth() {
    setSubmitError(null);
    try { await post('/attendance/evaluate-month', { month }); reload(); reloadCalendar(); } catch (err) { setSubmitError(err); }
  }

  return (
    <div className="page">
      <h1>Attendance</h1>
      <ErrorBox error={error || submitError || calendarError} />
      <div className="actions-row">
        <button className="primary" onClick={() => mark('in')}>Mobile Check-In</button>
        <button onClick={() => mark('out')}>Mobile Check-Out</button>
        {canEvaluate && <button onClick={evaluateMonth}>Apply deduction rules for this month</button>}
      </div>

      <Card title="Calendar attendance view">
        <div className="form-grid small-grid">
          <Field label="Month"><input type="month" value={month} onChange={(e) => setMonth(e.target.value)} /></Field>
          <Field label="Employee"><select value={calendarEmployeeId} onChange={(e) => setCalendarEmployeeId(e.target.value)}>{employees.map((emp) => <option key={emp._id} value={emp._id}>{emp.employeeCode} - {emp.firstName} {emp.lastName}</option>)}</select></Field>
        </div>
        <div className="calendar-legend">
          <span className="legend present">P Present</span><span className="legend absent">A Absent</span><span className="legend half_day">HD Half day</span><span className="legend leave">L Leave / HL Half leave</span><span className="legend wfh">WFH</span><span className="legend holiday">H Holiday</span>
        </div>
        <div className="attendance-calendar">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => <div key={d} className="cal-head">{d}</div>)}
          {blanks.map((_, i) => <div key={`b${i}`} className="cal-blank" />)}
          {(calendar?.days || []).map((day) => <div key={day.date} className={statusClass(day.status)} title={day.deductionReason || day.holidayName || day.status}>
            <div className="cal-date">{day.day}</div>
            <strong>{day.letter}</strong>
            <small>{day.lopDays ? `${day.lopDays} LOP` : day.lateMinutes ? `${day.lateMinutes}m late` : day.earlyLeaveMinutes ? `${day.earlyLeaveMinutes}m early` : day.holidayName || ''}</small>
          </div>)}
        </div>
      </Card>

      <Card title="Filter list">
        <div className="form-grid small-grid">
          <Field label="From"><input type="date" value={range.from} onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))} /></Field>
          <Field label="To"><input type="date" value={range.to} onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))} /></Field>
        </div>
      </Card>
      {canOverride && <Card title="Attendance override with remarks">
        <form className="form-grid" onSubmit={submitOverride}>
          <Field label="Employee"><select value={override.employeeId} onChange={(e) => setOverride((f) => ({ ...f, employeeId: e.target.value }))} required><option value="">Select</option>{employees.map((emp) => <option key={emp._id} value={emp._id}>{emp.employeeCode} - {emp.firstName} {emp.lastName}</option>)}</select></Field>
          <Field label="Date"><input type="date" value={override.date} onChange={(e) => setOverride((f) => ({ ...f, date: e.target.value }))} required /></Field>
          <Field label="Check in"><input type="datetime-local" value={override.checkIn} onChange={(e) => setOverride((f) => ({ ...f, checkIn: e.target.value }))} /></Field>
          <Field label="Check out"><input type="datetime-local" value={override.checkOut} onChange={(e) => setOverride((f) => ({ ...f, checkOut: e.target.value }))} /></Field>
          <Field label="Status"><select value={override.status} onChange={(e) => setOverride((f) => ({ ...f, status: e.target.value }))}><option>PRESENT</option><option>ABSENT</option><option>HALF_DAY</option><option>WFH</option><option>LEAVE</option></select></Field>
          <Field label="Day part"><select value={override.dayPart} onChange={(e) => setOverride((f) => ({ ...f, dayPart: e.target.value }))}><option>FULL</option><option>FIRST_HALF</option><option>SECOND_HALF</option></select></Field>
          <Field label="LOP days"><input type="number" step="0.5" value={override.lopDays} onChange={(e) => setOverride((f) => ({ ...f, lopDays: e.target.value }))} /></Field>
          <Field label="Override category"><select value={override.overrideCategory} onChange={(e) => setOverride((f) => ({ ...f, overrideCategory: e.target.value }))}><option>MEDICAL</option><option>SPECIAL</option><option>MANAGEMENT_APPROVAL</option><option>SYSTEM_CORRECTION</option><option>OTHER</option></select></Field>
          <Field label="Remarks"><input value={override.remarks} onChange={(e) => setOverride((f) => ({ ...f, remarks: e.target.value }))} required /></Field>
          <button className="primary">Save override</button>
        </form>
      </Card>}
      {canImport && <Card title="Biometric import">
        <textarea rows="5" value={biometric} onChange={(e) => setBiometric(e.target.value)} />
        <button onClick={importLogs}>Import biometric logs</button>
      </Card>}
      <Card title="Attendance records">
        {loading ? 'Loading...' : !data?.attendance?.length ? <Empty /> : <Table columns={['Date', 'Code', 'Employee', 'In', 'Out', 'Status', 'Late', 'Early', 'LOP', 'Remarks', 'Override']} rows={data.attendance} renderRow={(a) => (
          <tr key={a._id}><td>{new Date(a.date).toLocaleDateString()}</td><td>{a.employeeId?.employeeCode}</td><td>{a.employeeId?.firstName} {a.employeeId?.lastName}</td><td>{a.checkIn ? new Date(a.checkIn).toLocaleTimeString() : '-'}</td><td>{a.checkOut ? new Date(a.checkOut).toLocaleTimeString() : '-'}</td><td>{a.status}</td><td>{a.lateMinutes || 0}m</td><td>{a.earlyLeaveMinutes || 0}m</td><td>{a.lopDays || 0}</td><td>{a.overrideRemarks || a.deductionReason || '-'}</td><td>{canOverride ? <button onClick={() => quickLopOverride(a)}>LOP override</button> : '-'}</td></tr>
        )} />}
      </Card>
    </div>
  );
}
