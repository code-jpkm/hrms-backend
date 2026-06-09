import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../state/AuthContext.jsx';
import { ErrorBox, Field } from '../components/Ui.jsx';

export default function Login() {
  const [email, setEmail] = useState('hr@demo.com');
  const [password, setPassword] = useState('password123');
  const [error, setError] = useState(null);
  const { login } = useAuth();
  const navigate = useNavigate();

  async function submit(e) {
    e.preventDefault();
    setError(null);
    try {
      await login(email, password);
      navigate('/');
    } catch (err) {
      setError(err);
    }
  }

  return (
    <div className="login-screen">
      <form className="login-card" onSubmit={submit}>
        <h1>HRMS Full System</h1>
        <p>Attendance · Leave · Payroll · Shifts · Holidays · Geofencing · Reports</p>
        <ErrorBox error={error} />
        <Field label="Email"><input value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label="Password"><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <button className="primary" type="submit">Login</button>
        <p><Link to="/forgot-password">Forgot password?</Link></p>
        <div className="demo-box">
          <strong>Demo:</strong> super@demo.com, hr@demo.com, manager@demo.com, employee@demo.com, partha@demo.com, sayantan@demo.com<br />
          Password: password123
        </div>
      </form>
    </div>
  );
}
