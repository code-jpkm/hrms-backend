import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './state/AuthContext.jsx';
import Layout from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import ForgotPassword from './pages/ForgotPassword.jsx';
import ResetPassword from './pages/ResetPassword.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Employees from './pages/Employees.jsx';
import Attendance from './pages/Attendance.jsx';
import Leave from './pages/Leave.jsx';
import Regularization from './pages/Regularization.jsx';
import Payroll from './pages/Payroll.jsx';
import Holidays from './pages/Holidays.jsx';
import Shifts from './pages/Shifts.jsx';
import AdminAccess from './pages/AdminAccess.jsx';
import Birthdays from './pages/Birthdays.jsx';
import Biometric from './pages/Biometric.jsx';
import Account from './pages/Account.jsx';
import AttendanceRules from './pages/AttendanceRules.jsx';
import Permissions from './pages/Permissions.jsx';
import Hierarchy from './pages/Hierarchy.jsx';
import Probation from './pages/Probation.jsx';
import AIAssistant from './pages/AIAssistant.jsx';
import CompanySettings from './pages/CompanySettings.jsx';
import { canAccessPath } from './utils/permissions.js';

function Protected({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="center-screen">Loading...</div>;
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

function PageGuard({ path, children }) {
  const { user } = useAuth();
  if (!canAccessPath(user, path)) {
    return <div className="page"><h1>Access denied</h1><div className="card"><p>You do not have permission to open this module.</p></div></div>;
  }
  return children;
}

function Guarded({ path, children }) {
  return <PageGuard path={path}>{children}</PageGuard>;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/" element={<Protected><Layout /></Protected>}>
        <Route index element={<Dashboard />} />
        <Route path="employees" element={<Guarded path="/employees"><Employees /></Guarded>} />
        <Route path="attendance" element={<Guarded path="/attendance"><Attendance /></Guarded>} />
        <Route path="attendance-rules" element={<Guarded path="/attendance-rules"><AttendanceRules /></Guarded>} />
        <Route path="permissions" element={<Guarded path="/permissions"><Permissions /></Guarded>} />
        <Route path="hierarchy" element={<Guarded path="/hierarchy"><Hierarchy /></Guarded>} />
        <Route path="probation" element={<Guarded path="/probation"><Probation /></Guarded>} />
        <Route path="ai" element={<Guarded path="/ai"><AIAssistant /></Guarded>} />
        <Route path="leave" element={<Guarded path="/leave"><Leave /></Guarded>} />
        <Route path="regularization" element={<Guarded path="/regularization"><Regularization /></Guarded>} />
        <Route path="payroll" element={<Guarded path="/payroll"><Payroll /></Guarded>} />
        <Route path="holidays" element={<Guarded path="/holidays"><Holidays /></Guarded>} />
        <Route path="shifts" element={<Guarded path="/shifts"><Shifts /></Guarded>} />
        <Route path="access" element={<Guarded path="/access"><AdminAccess /></Guarded>} />
        <Route path="birthdays" element={<Guarded path="/birthdays"><Birthdays /></Guarded>} />
        <Route path="biometric" element={<Guarded path="/biometric"><Biometric /></Guarded>} />
        <Route path="settings" element={<Guarded path="/settings"><CompanySettings /></Guarded>} />
        <Route path="account" element={<Account />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
