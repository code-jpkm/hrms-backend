import React from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../state/AuthContext.jsx';
import { canAccessPath } from '../utils/permissions.js';

const links = [
  ['/', 'Dashboard'],
  ['/employees', 'Employees'],
  ['/attendance', 'Attendance'],
  ['/leave', 'Leave & WFH'],
  ['/permissions', 'Permissions'],
  ['/regularization', 'Regularization'],
  ['/payroll', 'Payroll'],
  ['/holidays', 'Holidays'],
  ['/shifts', 'Shifts'],
  ['/attendance-rules', 'Rules Studio'],
  ['/ai', 'HR AI'],
  ['/hierarchy', 'Hierarchy'],
  ['/probation', 'Probation'],
  ['/birthdays', 'Birthdays'],
  ['/biometric', 'Biometric Devices'],
  ['/settings', 'Company Settings'],
  ['/access', 'Access Control'],
  ['/account', 'My Account']
];

export default function Layout() {
  const { user, employee, logout } = useAuth();
  const visibleLinks = links.filter(([to]) => canAccessPath(user, to));
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">HRMS</div>
        <p className="muted small">Full System Architecture</p>
        <nav>
          {visibleLinks.map(([to, label]) => <NavLink key={to} to={to} end={to === '/'}>{label}</NavLink>)}
        </nav>
      </aside>
      <main className="main">
        <header className="topbar">
          <div>
            <strong>{user?.name}</strong>
            <span className="pill">{user?.role}</span>
            {employee?.employeeCode && <span className="pill muted-pill">{employee.employeeCode}</span>}
            {user?.forcePasswordChange && <span className="pill danger-pill">Change password</span>}
          </div>
          <button onClick={logout}>Logout</button>
        </header>
        <Outlet />
      </main>
    </div>
  );
}
