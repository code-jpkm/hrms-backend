import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ErrorBox, Field } from '../components/Ui.jsx';
import { post } from '../api/client.js';

export default function ResetPassword() {
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const [email, setEmail] = useState(params.get('email') || '');
  const [token, setToken] = useState(params.get('token') || '');
  const [newPassword, setNewPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState(null);
  const navigate = useNavigate();

  async function submit(e) {
    e.preventDefault();
    setError(null);
    setMessage('');
    try {
      const res = await post('/auth/reset-password', { email, token, newPassword });
      setMessage(res.message || 'Password reset successfully.');
      setTimeout(() => navigate('/login'), 1200);
    } catch (err) { setError(err); }
  }

  return (
    <div className="login-screen">
      <form className="login-card" onSubmit={submit}>
        <h1>Reset password</h1>
        <ErrorBox error={error} />
        {message && <div className="success-box">{message}</div>}
        <Field label="Email"><input value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
        <Field label="Reset token"><input value={token} onChange={(e) => setToken(e.target.value)} required /></Field>
        <Field label="New password"><input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required minLength="8" /></Field>
        <button className="primary" type="submit">Reset password</button>
        <p><Link to="/login">Back to login</Link></p>
      </form>
    </div>
  );
}
