import React from 'react';
import { Card, ErrorBox, Stat } from '../components/Ui.jsx';
import { useApi } from '../hooks/useApi.js';

export default function Dashboard() {
  const { data, error, loading } = useApi('/dashboard/summary', []);
  if (loading) return <div>Loading dashboard...</div>;
  return (
    <div className="page">
      <h1>Dashboard</h1>
      <ErrorBox error={error} />
      <div className="stats-grid">
        <Stat label="Active employees in scope" value={data?.employeeCount || 0} />
        <Stat label="Present / WFH today" value={data?.attendanceToday || 0} />
        <Stat label="Pending leaves" value={data?.pendingLeaves || 0} />
        <Stat label="Pending regularizations" value={data?.pendingRegularizations || 0} />
      </div>
      <div className="grid-2">
        <Card title="Upcoming holidays">
          {(data?.upcomingHolidays || []).map((h) => <div className="row" key={h._id}><strong>{h.name}</strong><span>{new Date(h.date).toLocaleDateString()}</span></div>)}
        </Card>
        <Card title="Payroll runs">
          {(data?.payrollRuns || []).map((r) => <div className="row" key={r._id}><strong>{r.month}</strong><span>Net: {r.summary?.netTotal || 0}</span></div>)}
        </Card>
        <Card title="Birthdays today">
          {(data?.birthdaysToday || []).length ? data.birthdaysToday.map((e) => <div className="row" key={e._id}><strong>{e.firstName} {e.lastName}</strong><span>{e.department}</span></div>) : <p className="muted">No birthdays today.</p>}
        </Card>
      </div>
    </div>
  );
}
