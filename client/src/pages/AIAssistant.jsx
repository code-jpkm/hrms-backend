import React, { useState } from 'react';
import { Card, Empty, ErrorBox, Field, Table } from '../components/Ui.jsx';
import { post } from '../api/client.js';
import { useApi } from '../hooks/useApi.js';

const examples = [
  'Assign emp code FAC001 from 2026-07-01 to 2026-07-31 shift Night',
  'Set late grace 15 minutes, 3 grace days, 3 permission forms, lop 0.5',
  'Add 2 comp off to FAC001 reason worked on Sunday',
  'Set PF employee 12%, PF employer 12%, PF wage cap 15000, ESI employee 0.75%, ESI employer 3.25%, ESI gross cap 21000, PTAX 200',
  'Change payslip PDF company name to Sayantan Industries, footer to Computer generated payslip, hide PF ESI, color #135799',
  'Create leave policy leave type COMP_OFF monthly 0 yearly 12 carry forward'
];

export default function AIAssistant() {
  const [prompt, setPrompt] = useState(examples[0]);
  const [execute, setExecute] = useState(true);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const { data: logs, error: logsError, reload } = useApi('/ai/logs', []);

  async function run(e) {
    e.preventDefault();
    setError(null); setResult(null);
    try {
      const res = await post('/ai/command', { prompt, execute });
      setResult(res);
      reload();
    } catch (err) { setError(err); }
  }

  return <div className="page">
    <h1>HR AI Command Center</h1>
    <p className="muted">HR/Admin can type natural commands. The assistant executes controlled HRMS actions and records an audit log. Turn off execute for a dry run.</p>
    <ErrorBox error={error || logsError} />
    <Card title="Tell AI what to do">
      <form onSubmit={run} className="ai-form">
        <Field label="Prompt"><textarea rows="5" value={prompt} onChange={(e) => setPrompt(e.target.value)} /></Field>
        <label className="check"><input type="checkbox" checked={execute} onChange={(e) => setExecute(e.target.checked)} /> Execute immediately</label>
        <button className="primary">Run AI command</button>
      </form>
      <div className="example-grid">
        {examples.map((x) => <button type="button" key={x} onClick={() => setPrompt(x)}>{x}</button>)}
      </div>
    </Card>
    {result && <Card title="AI result">
      <div className={`pill ${result.status === 'FAILED' ? 'danger-pill' : ''}`}>{result.intent}</div>
      <pre className="json-box">{JSON.stringify(result, null, 2)}</pre>
    </Card>}
    <Card title="Recent AI audit logs">
      {!logs?.logs?.length ? <Empty /> : <Table columns={['Time', 'User', 'Intent', 'Status', 'Prompt']} rows={logs.logs} renderRow={(l) => <tr key={l._id}><td>{new Date(l.createdAt).toLocaleString()}</td><td>{l.createdBy?.name || '-'}</td><td>{l.intent}</td><td>{l.status}</td><td>{l.prompt}</td></tr>} />}
    </Card>
  </div>;
}
