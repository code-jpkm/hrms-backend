import React, { useMemo, useState } from 'react';
import { Card, Empty, ErrorBox, Field, Table } from '../components/Ui.jsx';
import { patch, post } from '../api/client.js';
import { useApi } from '../hooks/useApi.js';
import { useAuth } from '../state/AuthContext.jsx';
import { hasAbility } from '../utils/permissions.js';

const defaultDeviceForm = {
  name: 'Factory ESSL',
  vendor: 'ESSL',
  deviceId: 'FACTORY-ZK-01',
  locationName: 'Factory',
  ip: '192.168.1.201',
  port: 4370,
  mode: 'PUSH',
  apiUrl: '',
  apiToken: 'factory_device_token',
  syncEveryMinutes: 5,
  timezoneOffsetMinutes: 330,
  enabled: true,
  notes: ''
};

const cleanDevicePayload = (form) => ({
  ...form,
  port: Number(form.port || 4370),
  syncEveryMinutes: Number(form.syncEveryMinutes || 5),
  timezoneOffsetMinutes: Number(form.timezoneOffsetMinutes || 330),
  enabled: Boolean(form.enabled)
});

export default function Biometric() {
  const { user } = useAuth();
  const canManageBiometric = hasAbility(user, 'BIOMETRIC', 'MANAGE');
  const canSyncBiometric = hasAbility(user, 'BIOMETRIC', 'SYNC');
  const { data: devices, error: devicesError, reload: reloadDevices } = useApi('/biometric/devices', []);
  const { data: punches, error: punchesError, reload: reloadPunches } = useApi('/biometric/raw-punches?limit=100', []);
  const [form, setForm] = useState(defaultDeviceForm);
  const [editingId, setEditingId] = useState(null);
  const [error, setError] = useState(null);
  const [message, setMessage] = useState('');

  const editingDevice = useMemo(() => devices?.devices?.find((d) => d._id === editingId), [devices, editingId]);

  function set(key, value) { setForm((f) => ({ ...f, [key]: value })); }

  function resetForm(next = defaultDeviceForm) {
    setEditingId(null);
    setForm(next);
    setError(null);
    setMessage('');
  }

  function editDevice(device) {
    setError(null);
    setMessage(`Editing ${device.name}. Save after changing token, location, mode, IP, or status.`);
    setEditingId(device._id);
    setForm({
      name: device.name || '',
      vendor: device.vendor || 'ESSL',
      deviceId: device.deviceId || '',
      locationName: device.locationName || '',
      ip: device.ip || '',
      port: device.port || 4370,
      mode: device.mode || 'PUSH',
      apiUrl: device.apiUrl || '',
      apiToken: device.apiToken || '',
      syncEveryMinutes: device.syncEveryMinutes || 5,
      timezoneOffsetMinutes: device.timezoneOffsetMinutes ?? 330,
      enabled: device.enabled !== false,
      notes: device.notes || ''
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function saveDevice(e) {
    e.preventDefault();
    setError(null);
    setMessage('');
    try {
      const payload = cleanDevicePayload(form);
      if (editingId) {
        await patch(`/biometric/devices/${editingId}`, payload);
        setMessage(`${payload.name} updated. If you changed API Token, update the matching bridge .env HRMS_PUSH_TOKEN too.`);
      } else {
        await post('/biometric/devices', payload);
        setMessage(payload.mode === 'PUSH' ? 'Device saved. Now run the matching factory/office bridge; it will push punches every 5 minutes.' : 'Device saved. Auto-sync runs every 5 minutes when server is running.');
      }
      reloadDevices();
      if (!editingId) resetForm(defaultDeviceForm);
    } catch (err) { setError(err); }
  }

  async function syncAll() {
    setError(null);
    setMessage('');
    try {
      const res = await post('/biometric/sync', {});
      setMessage(`Sync completed for ${res.results?.length || 0} device(s).`);
      reloadDevices();
      reloadPunches();
    } catch (err) { setError(err); }
  }

  async function syncOne(id) {
    setError(null);
    setMessage('');
    try {
      const res = await post(`/biometric/devices/${id}/sync`, {});
      setMessage(`Imported ${res.result?.imported || 0} punch(es).`);
      reloadDevices();
      reloadPunches();
    } catch (err) { setError(err); }
  }

  async function testOne(id) {
    setError(null);
    setMessage('');
    try {
      const res = await post(`/biometric/devices/${id}/test`, {});
      setMessage(`${res.message || 'Connection tested'} · sample punches: ${res.sampleCount ?? 0}`);
    } catch (err) { setError(err); }
  }

  async function toggle(device) {
    setError(null);
    setMessage('');
    try {
      await patch(`/biometric/devices/${device._id}`, { enabled: !device.enabled });
      setMessage(`${device.name} ${device.enabled ? 'disabled' : 'enabled'}.`);
      reloadDevices();
    } catch (err) { setError(err); }
  }

  function fillFactoryPreset() {
    setForm((f) => ({ ...f, name: 'Factory ESSL Machine', deviceId: 'FACTORY-ZK-01', locationName: 'Factory', mode: 'PUSH', apiToken: f.apiToken || 'factory_device_token', ip: f.ip || '192.168.1.201', port: f.port || 4370 }));
  }

  function fillOfficePreset() {
    setForm((f) => ({ ...f, name: 'Office ESSL Machine', deviceId: 'OFFICE-ZK-01', locationName: 'Office', mode: 'PUSH', apiToken: f.apiToken || 'office_device_token', ip: f.ip || '192.168.1.202', port: f.port || 4370 }));
  }

  return (
    <div className="page">
      <h1>ESSL / Biometric Devices</h1>
      <ErrorBox error={error || devicesError || punchesError} />
      {message && <div className="success-box">{message}</div>}
      {canManageBiometric && <Card title={editingId ? `Edit biometric device${editingDevice ? `: ${editingDevice.name}` : ''}` : 'Add factory / office machine'}>
        <p className="muted">For factory and office in different locations, use <b>PUSH</b> mode. Run <b>factory-biometric-bridge</b> on the factory desktop and <b>office-biometric-bridge</b> on the office desktop. Each bridge reads the local fingerprint machine and pushes punches to HRMS every 5 minutes. API Token here must match <b>HRMS_PUSH_TOKEN</b> in that bridge .env.</p>
        <div className="row-actions" style={{ marginBottom: 12 }}>
          <button type="button" onClick={fillFactoryPreset}>Factory preset</button>
          <button type="button" onClick={fillOfficePreset}>Office preset</button>
          {editingId && <button type="button" onClick={() => resetForm()}>Cancel edit / Add new</button>}
        </div>
        <form className="form-grid" onSubmit={saveDevice}>
          <Field label="Name"><input value={form.name} onChange={(e) => set('name', e.target.value)} required /></Field>
          <Field label="Device ID"><input value={form.deviceId} onChange={(e) => set('deviceId', e.target.value)} required placeholder="FACTORY-ZK-01 / OFFICE-ZK-01" /></Field>
          <Field label="Location"><input value={form.locationName} onChange={(e) => set('locationName', e.target.value)} required /></Field>
          <Field label="Vendor"><select value={form.vendor} onChange={(e) => set('vendor', e.target.value)}><option>ESSL</option><option>ZKTECO</option><option>OTHER</option></select></Field>
          <Field label="Mode"><select value={form.mode} onChange={(e) => set('mode', e.target.value)}><option>PUSH</option><option>HTTP_PULL</option><option>ZKTECO_DIRECT</option><option>MANUAL_JSON</option><option>MOCK</option></select></Field>
          <Field label="Machine IP"><input value={form.ip} onChange={(e) => set('ip', e.target.value)} placeholder="Local machine IP, used by bridge/direct mode" /></Field>
          <Field label="Port"><input type="number" value={form.port} onChange={(e) => set('port', Number(e.target.value))} /></Field>
          <Field label="API URL"><input value={form.apiUrl} onChange={(e) => set('apiUrl', e.target.value)} placeholder={form.mode === 'PUSH' ? 'Not needed in PUSH mode' : 'http://BRIDGE-IP:8090/attendance'} /></Field>
          <Field label="API Token / HRMS_PUSH_TOKEN"><input value={form.apiToken} onChange={(e) => set('apiToken', e.target.value)} required={form.mode === 'PUSH'} placeholder="must match bridge .env HRMS_PUSH_TOKEN" /></Field>
          <Field label="Sync minutes"><input type="number" min="1" value={form.syncEveryMinutes} onChange={(e) => set('syncEveryMinutes', Number(e.target.value))} /></Field>
          <Field label="Timezone offset minutes"><input type="number" value={form.timezoneOffsetMinutes} onChange={(e) => set('timezoneOffsetMinutes', Number(e.target.value))} /></Field>
          <Field label="Notes"><input value={form.notes} onChange={(e) => set('notes', e.target.value)} placeholder="Optional remarks" /></Field>
          <label className="check"><input type="checkbox" checked={form.enabled} onChange={(e) => set('enabled', e.target.checked)} /> Enabled</label>
          <button className="primary">{editingId ? 'Update device' : 'Save device'}</button>
        </form>
        {editingId && <p className="muted" style={{ marginTop: 10 }}>After changing <b>Device ID</b> or <b>API Token</b>, also update the matching factory/office bridge <code>.env</code> so bridge values match HRMS values exactly.</p>}
      </Card>}
      <Card title="Configured devices" actions={canSyncBiometric ? <button onClick={syncAll}>Sync non-push devices</button> : null}>
        {!devices?.devices?.length ? <Empty /> : <Table columns={['Name', 'Device', 'Location', 'Mode', 'Status', 'Last sync', 'Imported', 'Action']} rows={devices.devices} renderRow={(d) => (
          <tr key={d._id}>
            <td>{d.name}</td><td>{d.deviceId}</td><td>{d.locationName}</td><td>{d.mode}</td><td>{d.status}{d.lastError ? `: ${d.lastError}` : ''}</td><td>{d.lastSyncAt ? new Date(d.lastSyncAt).toLocaleString() : '-'}</td><td>{d.lastImportedCount || 0}</td><td>{canManageBiometric && <button onClick={() => editDevice(d)}>Edit</button>} {canSyncBiometric && <button onClick={() => testOne(d._id)}>Test</button>} {canSyncBiometric && d.mode !== 'PUSH' && <button onClick={() => syncOne(d._id)}>Sync</button>} {d.mode === 'PUSH' && <span className="muted">Bridge pushes</span>} {canManageBiometric && <button onClick={() => toggle(d)}>{d.enabled ? 'Disable' : 'Enable'}</button>}{!canSyncBiometric && !canManageBiometric && '-'}</td>
          </tr>
        )} />}
      </Card>
      <Card title="Raw punch audit">
        {!punches?.punches?.length ? <Empty /> : <Table columns={['Time', 'Device', 'Location', 'Employee', 'Imported', 'Reason']} rows={punches.punches} renderRow={(p) => (
          <tr key={p._id}><td>{new Date(p.timestamp).toLocaleString()}</td><td>{p.deviceId}</td><td>{p.locationName}</td><td>{p.employeeId?.employeeCode || p.employeeCode || p.deviceUserId}</td><td>{p.imported ? 'Yes' : 'No'}</td><td>{p.skippedReason || '-'}</td></tr>
        )} />}
      </Card>
    </div>
  );
}
