import React, { useState } from 'react';
import { Card, Empty, ErrorBox, Table } from '../components/Ui.jsx';
import { useApi } from '../hooks/useApi.js';

export default function Birthdays() {
  const [month, setMonth] = useState(new Date().getMonth() + 1);
  const { data, error } = useApi(`/employees/birthdays?month=${month}`, [month]);
  return (
    <div className="page">
      <h1>Birthday Check</h1>
      <ErrorBox error={error} />
      <Card title="Birthdays" actions={<select value={month} onChange={(e) => setMonth(e.target.value)}>{Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={i + 1}>{new Date(2020, i, 1).toLocaleString(undefined, { month: 'long' })}</option>)}</select>}>
        {!data?.birthdays?.length ? <Empty /> : <Table columns={['Code', 'Name', 'Birthday']} rows={data.birthdays} renderRow={(b) => <tr key={b.id}><td>{b.employeeCode}</td><td>{b.name}</td><td>{new Date(b.dateOfBirth).toLocaleDateString()}</td></tr>} />}
      </Card>
    </div>
  );
}
