import React, { useState } from 'react';
import { Card, Empty, ErrorBox, Field, Table } from '../components/Ui.jsx';
import { post, remove } from '../api/client.js';
import { useApi } from '../hooks/useApi.js';
import { useAuth } from '../state/AuthContext.jsx';
import { hasAbility } from '../utils/permissions.js';

export default function Holidays() {
  const { user } = useAuth();
  const canManageHolidays = hasAbility(user, 'HOLIDAYS', 'MANAGE');
  const [year, setYear] = useState(new Date().getFullYear());
  const { data, error, reload } = useApi(`/holidays?year=${year}`, [year]);
  const [form, setForm] = useState({ name: '', date: '', location: 'ALL', optional: false });
  const [submitError, setSubmitError] = useState(null);

  async function create(e) {
    e.preventDefault();
    setSubmitError(null);
    try { await post('/holidays', form); setForm({ name: '', date: '', location: 'ALL', optional: false }); reload(); } catch (err) { setSubmitError(err); }
  }

  async function deleteHoliday(id) {
    if (!window.confirm('Delete this holiday?')) return;
    setSubmitError(null);
    try { await remove(`/holidays/${id}`); reload(); } catch (err) { setSubmitError(err); }
  }

  return (
    <div className="page">
      <h1>Holiday List</h1>
      <ErrorBox error={error || submitError} />
      {canManageHolidays && <Card title="Add holiday">
        <form className="form-grid" onSubmit={create}>
          <Field label="Name"><input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} required /></Field>
          <Field label="Date"><input type="date" value={form.date} onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} required /></Field>
          <Field label="Location"><input value={form.location} onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))} /></Field>
          <label className="check"><input type="checkbox" checked={form.optional} onChange={(e) => setForm((f) => ({ ...f, optional: e.target.checked }))} /> Optional</label>
          <button className="primary">Add</button>
        </form>
      </Card>}
      <Card title="Holidays" actions={<input type="number" value={year} onChange={(e) => setYear(e.target.value)} />}>
        {!data?.holidays?.length ? <Empty /> : <Table columns={canManageHolidays ? ['Date', 'Name', 'Location', 'Optional', 'Action'] : ['Date', 'Name', 'Location', 'Optional']} rows={data.holidays} renderRow={(h) => <tr key={h._id}><td>{new Date(h.date).toLocaleDateString()}</td><td>{h.name}</td><td>{h.location}</td><td>{h.optional ? 'Yes' : 'No'}</td>{canManageHolidays && <td><button onClick={() => deleteHoliday(h._id)}>Delete</button></td>}</tr>} />}
      </Card>
    </div>
  );
}
