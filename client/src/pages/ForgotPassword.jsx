import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ErrorBox, Field } from '../components/Ui.jsx';
import { post } from '../api/client.js';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState(null);

  async function submit(e) {
    e.preventDefault();
    setError(null);
    setMessage('');
    try {
      const res = await post('/auth/forgot-password', { email });
      setMessage(res.message || 'Reset link sent if the email exists.');
    } catch (err) { setError(err); }
  }

  return (
    <div className="login-screen">
      <form className="login-card" onSubmit={submit}>
        <h1>Forgot password</h1>
        <p>Enter your HRMS email. A reset link will be sent by email and WhatsApp if configured.</p>
        <ErrorBox error={error} />
        {message && <div className="success-box">{message}</div>}
        <Field label="Email"><input value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
        <button className="primary" type="submit">Send reset link</button>
        <p><Link to="/login">Back to login</Link></p>
      </form>
    </div>
  );
}
