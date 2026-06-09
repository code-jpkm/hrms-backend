import React, { useState } from 'react';
import { Card, ErrorBox, Field } from '../components/Ui.jsx';
import { post } from '../api/client.js';
import { useAuth } from '../state/AuthContext.jsx';

export default function Account() {
  const { user, reload } = useAuth();
  const [form, setForm] = useState({ currentPassword: '', newPassword: '' });
  const [message, setMessage] = useState('');
  const [error, setError] = useState(null);

  async function submit(e) {
    e.preventDefault();
    setError(null);
    setMessage('');
    try {
      const res = await post('/auth/change-password', form);
      setMessage(res.message || 'Password changed.');
      setForm({ currentPassword: '', newPassword: '' });
      reload();
    } catch (err) { setError(err); }
  }

  return (
    <div className="page">
      <h1>My Account</h1>
      <ErrorBox error={error} />
      {message && <div className="success-box">{message}</div>}
      {user?.forcePasswordChange && <div className="error-box">You are using a temporary password. Please change it now.</div>}
      <Card title="Change password">
        <form className="form-grid" onSubmit={submit}>
          <Field label="Current password"><input type="password" value={form.currentPassword} onChange={(e) => setForm((f) => ({ ...f, currentPassword: e.target.value }))} required /></Field>
          <Field label="New password"><input type="password" value={form.newPassword} onChange={(e) => setForm((f) => ({ ...f, newPassword: e.target.value }))} required minLength="8" /></Field>
          <button className="primary">Change password</button>
        </form>
      </Card>
    </div>
  );
}
