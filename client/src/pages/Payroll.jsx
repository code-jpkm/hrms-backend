import React, { useEffect, useState } from 'react';
import { Card, Empty, ErrorBox, Field, Table } from '../components/Ui.jsx';
import { api, post, remove } from '../api/client.js';
import { useApi } from '../hooks/useApi.js';
import { useAuth } from '../state/AuthContext.jsx';
import { hasAbility } from '../utils/permissions.js';

const defaultTemplate = {
  name: 'Custom Payslip Format',
  companyName: '',
  companyAddress: '',
  headerText: '',
  footerText: 'Computer generated payslip.',
  primaryColor: '#135799',
  showBankLast4: true,
  showPfEsiNumbers: true,
  showAttendanceSummary: true,
  earningsLabels: [{ key: 'basic', label: 'Basic' }, { key: 'hra', label: 'HRA' }, { key: 'conveyance', label: 'Conv.' }, { key: 'specialAllowance', label: 'Spl Allowance' }, { key: 'proratedGross', label: 'Gross Payable' }],
  deductionLabels: [{ key: 'pf', label: 'PF' }, { key: 'esi', label: 'ESI' }, { key: 'ptax', label: 'Professional Tax' }, { key: 'total', label: 'Total Deductions' }],
  customLines: []
};

export default function Payroll() {
  const { user } = useAuth();
  const canRunPayroll = hasAbility(user, 'PAYROLL', 'RUN');
  const canUpdateRules = hasAbility(user, 'PAYROLL', 'UPDATE_RULES');
  const canUpdateTemplate = hasAbility(user, 'PAYROLL', 'UPDATE_TEMPLATE');
  const canSharePayslips = hasAbility(user, 'PAYROLL', 'SHARE');
  const canAdjustPayslips = hasAbility(user, 'PAYROLL', 'ADJUST');
  const canUpdateSalaryMaster = hasAbility(user, 'PAYROLL', 'UPDATE_SALARY_MASTER');
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const { data: runs, error: runsError, reload: reloadRuns } = useApi('/payroll/runs', []);
  const { data: slips, error: slipsError, reload: reloadSlips } = useApi(`/payroll/slips?month=${month}`, [month]);
  const { data: templateData, error: templateError, reload: reloadTemplate } = useApi('/payroll/payslip-template', []);
  const { data: rulesData, error: rulesError, reload: reloadRules } = useApi('/payroll/rules', []);
  const { data: employeesData, error: employeesError } = useApi('/employees', []);
  const { data: salaryMastersData, error: salaryMastersError, reload: reloadSalaryMasters } = useApi(`/payroll/salary-masters?activeAt=${month}`, [month]);
  const [payRule, setPayRule] = useState({ name: 'Default Payroll Rule', pf: { enabled: true, employeePercent: 0.12, employerPercent: 0.12, wageCap: 15000, calculationBase: 'BASIC', applyWageCap: true }, esi: { enabled: true, employeePercent: 0.0075, employerPercent: 0.0325, grossCap: 21000, calculationBase: 'GROSS' }, ptax: { enabled: true, defaultAmount: 200, slabs: [] }, customEarnings: [], customDeductions: [], notes: '' });
  const [template, setTemplate] = useState(defaultTemplate);
  const [selected, setSelected] = useState([]);
  const [share, setShare] = useState({ email: true, whatsapp: true, message: '' });
  const [salaryMaster, setSalaryMaster] = useState({ employeeId: '', effectiveMonth: new Date().toISOString().slice(0, 7), earnings: { basic: 0, hra: 0, conveyance: 0, specialAllowance: 0, otherEarnings: 0 }, deductions: { pf: 0, esi: 0, ptax: 0, otherDeductions: 0 }, calculationMode: 'MANUAL', notes: '' });
  const [bulkSalaryText, setBulkSalaryText] = useState('');
  const [error, setError] = useState(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (templateData?.template) setTemplate({ ...defaultTemplate, ...templateData.template });
  }, [templateData]);

  useEffect(() => {
    if (rulesData?.rules?.[0]) setPayRule((r) => ({ ...r, ...rulesData.rules[0] }));
  }, [rulesData]);

  const employees = employeesData?.employees || [];
  const salaryMasters = salaryMastersData?.salaryMasters || [];
  const salaryGross = Number(salaryMaster.earnings.basic || 0) + Number(salaryMaster.earnings.hra || 0) + Number(salaryMaster.earnings.conveyance || 0) + Number(salaryMaster.earnings.specialAllowance || 0) + Number(salaryMaster.earnings.otherEarnings || 0);
  const salaryDeductions = Number(salaryMaster.deductions.pf || 0) + Number(salaryMaster.deductions.esi || 0) + Number(salaryMaster.deductions.ptax || 0) + Number(salaryMaster.deductions.otherDeductions || 0);
  const salaryNet = salaryGross - salaryDeductions;

  function setSalaryValue(group, key, value) {
    setSalaryMaster((s) => ({ ...s, [group]: { ...(s[group] || {}), [key]: Number(value || 0) } }));
  }

  function editSalaryMaster(master) {
    setSalaryMaster({
      employeeId: master.employeeId?._id || master.employeeId,
      effectiveMonth: master.effectiveMonth,
      earnings: { basic: master.earnings?.basic || 0, hra: master.earnings?.hra || 0, conveyance: master.earnings?.conveyance || 0, specialAllowance: master.earnings?.specialAllowance || 0, otherEarnings: master.earnings?.otherEarnings || 0 },
      deductions: { pf: master.deductions?.pf || 0, esi: master.deductions?.esi || 0, ptax: master.deductions?.ptax || 0, otherDeductions: master.deductions?.otherDeductions || 0 },
      calculationMode: master.calculationMode || 'MANUAL',
      notes: master.notes || ''
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function saveSalaryMaster() {
    setError(null); setMessage('');
    try {
      await post('/payroll/salary-masters', salaryMaster);
      setMessage('Salary master saved. New payroll generation will use this component-wise salary.');
      reloadSalaryMasters();
    } catch (err) { setError(err); }
  }

  async function deleteSalaryMaster(id) {
    if (!window.confirm('Delete this salary master?')) return;
    setError(null); setMessage('');
    try { await remove(`/payroll/salary-masters/${id}`); setMessage('Salary master deleted.'); reloadSalaryMasters(); } catch (err) { setError(err); }
  }

  function parseBulkSalaryText() {
    return bulkSalaryText.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
      const parts = line.split(',').map((p) => p.trim());
      return {
        employeeCode: parts[0],
        effectiveMonth: parts[8] || salaryMaster.effectiveMonth || month,
        earnings: { basic: Number(parts[1] || 0), hra: Number(parts[2] || 0), conveyance: Number(parts[3] || 0), specialAllowance: Number(parts[4] || 0), otherEarnings: Number(parts[9] || 0) },
        deductions: { pf: Number(parts[5] || 0), esi: Number(parts[6] || 0), ptax: Number(parts[7] || 0), otherDeductions: Number(parts[10] || 0) },
        calculationMode: 'MANUAL',
        notes: 'Bulk salary master upload'
      };
    });
  }

  async function bulkSaveSalaryMasters() {
    setError(null); setMessage('');
    try {
      const rows = parseBulkSalaryText();
      const res = await post('/payroll/salary-masters/bulk', { rows });
      setMessage(`Bulk salary master saved for ${res.saved || 0} employee(s).`);
      reloadSalaryMasters();
    } catch (err) { setError(err); }
  }

  async function runPayroll() {
    setError(null); setMessage('');
    try { await post('/payroll/run', { month }); setMessage('Salary sheet regenerated.'); reloadRuns(); reloadSlips(); } catch (err) { setError(err); }
  }

  async function downloadPdf(id) {
    const blob = await api(`/payroll/slips/${id}/pdf`);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `salary-slip-${month}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function downloadSalarySheet(runId, runMonth, format) {
    setError(null); setMessage('');
    try {
      const blob = await api(`/payroll/runs/${runId}/salary-sheet.${format}`);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `salary-sheet-${runMonth}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) { setError(err); }
  }


  function toggleSelected(id) {
    setSelected((ids) => ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
  }

  async function shareSelected() {
    setError(null); setMessage('');
    try {
      const res = await post('/payroll/slips/share', { salarySlipIds: selected, month, channels: { email: share.email, whatsapp: share.whatsapp }, message: share.message });
      setMessage(`Payslips shared manually for ${res.shared} employee(s).`);
      setSelected([]);
      reloadSlips();
    } catch (err) { setError(err); }
  }

  async function saveTemplate() {
    setError(null); setMessage('');
    try {
      await post('/payroll/payslip-template', template);
      setMessage('Payslip PDF format saved. Download/share will use the new format.');
      reloadTemplate();
    } catch (err) { setError(err); }
  }

  function setTemplateValue(key, value) { setTemplate((t) => ({ ...t, [key]: value })); }
  function setRule(path, value) {
    setPayRule((rule) => {
      const copy = { ...rule, pf: { ...(rule.pf || {}) }, esi: { ...(rule.esi || {}) }, ptax: { ...(rule.ptax || {}) } };
      const [a, b] = path.split('.');
      if (b) copy[a][b] = value;
      else copy[a] = value;
      return copy;
    });
  }
  async function savePayRule() {
    setError(null); setMessage('');
    try { await post('/payroll/rules', payRule); setMessage('PF/ESI/PTax/payroll rule saved.'); reloadRules(); } catch (err) { setError(err); }
  }
  async function adjustSlip(id) {
    const reason = window.prompt('Reason for manual salary adjustment / special override?');
    if (!reason) return;
    const earningsAdjustment = Number(window.prompt('Extra earning amount? Use 0 if none.', '0') || 0);
    const deductionAdjustment = Number(window.prompt('Extra deduction amount? Use 0 if none.', '0') || 0);
    setError(null); setMessage('');
    try { await post(`/payroll/slips/${id}/adjust`, { earningsAdjustment, deductionAdjustment, reason }); setMessage('Salary slip adjusted.'); reloadSlips(); } catch (err) { setError(err); }
  }

  return (
    <div className="page">
      <h1>Payroll</h1>
      <ErrorBox error={error || runsError || slipsError || templateError || rulesError || employeesError || salaryMastersError} />
      {message && <div className="success-box">{message}</div>}
      <Card title="Monthly payroll run">
        <div className="actions-row">
          <Field label="Month"><input type="month" value={month} onChange={(e) => setMonth(e.target.value)} /></Field>
          {canRunPayroll && <button className="primary" onClick={runPayroll}>Generate / remake salary sheet</button>}
        </div>
      </Card>
      {canUpdateSalaryMaster && <Card title="Salary Master - manual employee salary components">
        <p className="muted">Add or edit permanent salary master employee-wise. Payroll uses the salary master active for the selected month. Components: Basic, HRA, Conv., Spl Allowance, PF, ESI, P.Tax and Net.</p>
        <div className="form-grid">
          <Field label="Employee"><select value={salaryMaster.employeeId} onChange={(e) => setSalaryMaster((s) => ({ ...s, employeeId: e.target.value }))}><option value="">Select employee</option>{employees.map((e) => <option key={e._id} value={e._id}>{e.employeeCode} · {e.firstName} {e.lastName}</option>)}</select></Field>
          <Field label="Effective from month"><input type="month" value={salaryMaster.effectiveMonth} onChange={(e) => setSalaryMaster((s) => ({ ...s, effectiveMonth: e.target.value }))} /></Field>
          <Field label="Basic"><input type="number" value={salaryMaster.earnings.basic} onChange={(e) => setSalaryValue('earnings', 'basic', e.target.value)} /></Field>
          <Field label="HRA"><input type="number" value={salaryMaster.earnings.hra} onChange={(e) => setSalaryValue('earnings', 'hra', e.target.value)} /></Field>
          <Field label="Conv."><input type="number" value={salaryMaster.earnings.conveyance} onChange={(e) => setSalaryValue('earnings', 'conveyance', e.target.value)} /></Field>
          <Field label="Spl Allowance"><input type="number" value={salaryMaster.earnings.specialAllowance} onChange={(e) => setSalaryValue('earnings', 'specialAllowance', e.target.value)} /></Field>
          <Field label="Other Earnings"><input type="number" value={salaryMaster.earnings.otherEarnings} onChange={(e) => setSalaryValue('earnings', 'otherEarnings', e.target.value)} /></Field>
          <Field label="PF"><input type="number" value={salaryMaster.deductions.pf} onChange={(e) => setSalaryValue('deductions', 'pf', e.target.value)} /></Field>
          <Field label="ESI"><input type="number" value={salaryMaster.deductions.esi} onChange={(e) => setSalaryValue('deductions', 'esi', e.target.value)} /></Field>
          <Field label="P.Tax"><input type="number" value={salaryMaster.deductions.ptax} onChange={(e) => setSalaryValue('deductions', 'ptax', e.target.value)} /></Field>
          <Field label="Other Deduction"><input type="number" value={salaryMaster.deductions.otherDeductions} onChange={(e) => setSalaryValue('deductions', 'otherDeductions', e.target.value)} /></Field>
          <Field label="Deduction mode"><select value={salaryMaster.calculationMode} onChange={(e) => setSalaryMaster((s) => ({ ...s, calculationMode: e.target.value }))}><option value="MANUAL">Manual PF/ESI/P.Tax amounts</option><option value="RULE_BASED_DEDUCTIONS">Use payroll rule during generation</option></select></Field>
          <Field label="Notes"><input value={salaryMaster.notes} onChange={(e) => setSalaryMaster((s) => ({ ...s, notes: e.target.value }))} /></Field>
        </div>
        <div className="summary-strip"><strong>Gross:</strong> {salaryGross} <strong>Total Deduction:</strong> {salaryDeductions} <strong>Net:</strong> {salaryNet}</div>
        <button className="primary" onClick={saveSalaryMaster} disabled={!salaryMaster.employeeId}>Save salary master</button>
        <details className="details-block"><summary>Bulk add/update salary masters by CSV paste</summary>
          <p className="muted">One employee per line: employeeCode,basic,hra,conveyance,specialAllowance,pf,esi,ptax,effectiveMonth,otherEarnings,otherDeductions</p>
          <Field label="Bulk salary CSV"><textarea rows="5" placeholder="FAC002,15000,5000,1600,1400,1800,172.5,200,2026-07" value={bulkSalaryText} onChange={(e) => setBulkSalaryText(e.target.value)} /></Field>
          <button onClick={bulkSaveSalaryMasters} disabled={!bulkSalaryText.trim()}>Bulk save salary masters</button>
        </details>
        <h3>Active salary masters for {month}</h3>
        {!salaryMasters.length ? <Empty /> : <Table columns={['Employee', 'Effective', 'Basic', 'HRA', 'Conv.', 'Spl', 'Gross', 'PF', 'ESI', 'P.Tax', 'Net', 'Action']} rows={salaryMasters} renderRow={(m) => <tr key={m._id}><td>{m.employeeId?.employeeCode} {m.employeeId?.firstName}</td><td>{m.effectiveMonth}</td><td>{m.earnings?.basic}</td><td>{m.earnings?.hra}</td><td>{m.earnings?.conveyance}</td><td>{m.earnings?.specialAllowance}</td><td>{m.grossSalary}</td><td>{m.deductions?.pf}</td><td>{m.deductions?.esi}</td><td>{m.deductions?.ptax}</td><td>{m.netSalary}</td><td><button onClick={() => editSalaryMaster(m)}>Edit</button> <button onClick={() => deleteSalaryMaster(m._id)}>Delete</button></td></tr>} />}
      </Card>}
      {canUpdateRules && <Card title="PF / ESI / PTax / payroll deduction rule editor">
        <p className="muted">HR can change statutory calculation rules, wage caps and custom earnings/deductions any time. New payroll runs will use the active rule.</p>
        <div className="form-grid">
          <Field label="Rule name"><input value={payRule.name || ''} onChange={(e) => setRule('name', e.target.value)} /></Field>
          <label className="check"><input type="checkbox" checked={payRule.pf?.enabled !== false} onChange={(e) => setRule('pf.enabled', e.target.checked)} /> PF enabled</label>
          <Field label="PF employee percent"><input type="number" step="0.0001" value={payRule.pf?.employeePercent || 0} onChange={(e) => setRule('pf.employeePercent', Number(e.target.value))} /></Field>
          <Field label="PF employer percent"><input type="number" step="0.0001" value={payRule.pf?.employerPercent || 0} onChange={(e) => setRule('pf.employerPercent', Number(e.target.value))} /></Field>
          <Field label="PF wage cap"><input type="number" value={payRule.pf?.wageCap || 0} onChange={(e) => setRule('pf.wageCap', Number(e.target.value))} /></Field>
          <Field label="PF base"><select value={payRule.pf?.calculationBase || 'BASIC'} onChange={(e) => setRule('pf.calculationBase', e.target.value)}><option>BASIC</option><option>GROSS</option></select></Field>
          <label className="check"><input type="checkbox" checked={payRule.esi?.enabled !== false} onChange={(e) => setRule('esi.enabled', e.target.checked)} /> ESI enabled</label>
          <Field label="ESI employee percent"><input type="number" step="0.0001" value={payRule.esi?.employeePercent || 0} onChange={(e) => setRule('esi.employeePercent', Number(e.target.value))} /></Field>
          <Field label="ESI employer percent"><input type="number" step="0.0001" value={payRule.esi?.employerPercent || 0} onChange={(e) => setRule('esi.employerPercent', Number(e.target.value))} /></Field>
          <Field label="ESI gross cap"><input type="number" value={payRule.esi?.grossCap || 0} onChange={(e) => setRule('esi.grossCap', Number(e.target.value))} /></Field>
          <label className="check"><input type="checkbox" checked={payRule.ptax?.enabled !== false} onChange={(e) => setRule('ptax.enabled', e.target.checked)} /> PTax enabled</label>
          <Field label="Default PTax amount"><input type="number" value={payRule.ptax?.defaultAmount || 0} onChange={(e) => setRule('ptax.defaultAmount', Number(e.target.value))} /></Field>
          <Field label="Change reason / notes"><input value={payRule.notes || ''} onChange={(e) => setRule('notes', e.target.value)} /></Field>
        </div>
        <details className="details-block"><summary>Advanced custom earnings/deductions JSON</summary>
          <Field label="Custom earnings"><textarea rows="4" value={JSON.stringify(payRule.customEarnings || [], null, 2)} onChange={(e) => { try { setRule('customEarnings', JSON.parse(e.target.value)); } catch (_) {} }} /></Field>
          <Field label="Custom deductions"><textarea rows="4" value={JSON.stringify(payRule.customDeductions || [], null, 2)} onChange={(e) => { try { setRule('customDeductions', JSON.parse(e.target.value)); } catch (_) {} }} /></Field>
          <Field label="PTax slabs"><textarea rows="4" value={JSON.stringify(payRule.ptax?.slabs || [], null, 2)} onChange={(e) => { try { setRule('ptax.slabs', JSON.parse(e.target.value)); } catch (_) {} }} /></Field>
        </details>
        <button className="primary" onClick={savePayRule}>Save payroll rule</button>
      </Card>}
      {canUpdateTemplate && <Card title="Payslip PDF designer">
        <p className="muted">Modify this format any time, save it, then download or manually send selected payslips again.</p>
        <div className="form-grid">
          <Field label="Template name"><input value={template.name || ''} onChange={(e) => setTemplateValue('name', e.target.value)} /></Field>
          <Field label="Company name"><input value={template.companyName || ''} onChange={(e) => setTemplateValue('companyName', e.target.value)} /></Field>
          <Field label="Primary color"><input value={template.primaryColor || ''} onChange={(e) => setTemplateValue('primaryColor', e.target.value)} /></Field>
          <Field label="Company address"><textarea value={template.companyAddress || ''} onChange={(e) => setTemplateValue('companyAddress', e.target.value)} /></Field>
          <Field label="Header text"><textarea value={template.headerText || ''} onChange={(e) => setTemplateValue('headerText', e.target.value)} /></Field>
          <Field label="Footer text"><textarea value={template.footerText || ''} onChange={(e) => setTemplateValue('footerText', e.target.value)} /></Field>
          <label className="check"><input type="checkbox" checked={template.showBankLast4 !== false} onChange={(e) => setTemplateValue('showBankLast4', e.target.checked)} /> Show bank last 4</label>
          <label className="check"><input type="checkbox" checked={template.showPfEsiNumbers !== false} onChange={(e) => setTemplateValue('showPfEsiNumbers', e.target.checked)} /> Show PF/ESI numbers</label>
          <label className="check"><input type="checkbox" checked={template.showAttendanceSummary !== false} onChange={(e) => setTemplateValue('showAttendanceSummary', e.target.checked)} /> Show attendance summary</label>
        </div>
        <details className="details-block">
          <summary>Advanced: edit label JSON</summary>
          <Field label="Earning labels JSON"><textarea rows="5" value={JSON.stringify(template.earningsLabels || [], null, 2)} onChange={(e) => { try { setTemplateValue('earningsLabels', JSON.parse(e.target.value)); } catch (_) {} }} /></Field>
          <Field label="Deduction labels JSON"><textarea rows="5" value={JSON.stringify(template.deductionLabels || [], null, 2)} onChange={(e) => { try { setTemplateValue('deductionLabels', JSON.parse(e.target.value)); } catch (_) {} }} /></Field>
          <Field label="Custom lines JSON"><textarea rows="4" value={JSON.stringify(template.customLines || [], null, 2)} onChange={(e) => { try { setTemplateValue('customLines', JSON.parse(e.target.value)); } catch (_) {} }} /></Field>
        </details>
        <button className="primary" onClick={saveTemplate}>Save PDF format</button>
      </Card>}
      <div className="grid-2">
        <Card title="Payroll runs">
          {!runs?.runs?.length ? <Empty /> : runs.runs.map((r) => <div className="row" key={r._id}><div><strong>{r.month}</strong><span>Employees {r.summary?.employeeCount || 0} · Net {r.summary?.netTotal || 0}</span></div><div className="actions-row mini"><button onClick={() => downloadSalarySheet(r._id, r.month, 'csv')}>Download CSV</button><button onClick={() => downloadSalarySheet(r._id, r.month, 'pdf')}>Download PDF</button></div></div>)}
        </Card>
        {canSharePayslips && <Card title="Manual payslip sharing">
          <p className="muted">Select employees below; payslips are sent only after you click this button.</p>
          <label className="check"><input type="checkbox" checked={share.email} onChange={(e) => setShare((s) => ({ ...s, email: e.target.checked }))} /> Send by email with PDF attachment</label>
          <label className="check"><input type="checkbox" checked={share.whatsapp} onChange={(e) => setShare((s) => ({ ...s, whatsapp: e.target.checked }))} /> Send WhatsApp with secure PDF link</label>
          <Field label="Optional message"><textarea value={share.message} onChange={(e) => setShare((s) => ({ ...s, message: e.target.value }))} /></Field>
          <button className="primary" onClick={shareSelected} disabled={!selected.length}>Share selected payslips ({selected.length})</button>
        </Card>}
      </div>
      <Card title="Salary slips">
        {!slips?.slips?.length ? <Empty /> : <Table columns={['Select', 'Employee', 'Month', 'Basic', 'HRA', 'Conv.', 'Spl', 'Gross', 'Deductions', 'Net', 'Adjustment', 'Last shared', 'Download']} rows={slips.slips} renderRow={(s) => <tr key={s._id}><td>{canSharePayslips ? <input type="checkbox" checked={selected.includes(s._id)} onChange={() => toggleSelected(s._id)} /> : '-'}</td><td>{s.employeeId?.employeeCode} {s.employeeId?.firstName}</td><td>{s.month}</td><td>{s.earnings?.basic}</td><td>{s.earnings?.hra}</td><td>{s.earnings?.conveyance}</td><td>{s.earnings?.specialAllowance}</td><td>{s.earnings?.proratedGross}</td><td>{s.deductions?.total}</td><td>{s.netPay}</td><td>{canAdjustPayslips ? <button onClick={() => adjustSlip(s._id)}>Adjust</button> : '-'}</td><td>{s.lastSharedAt ? new Date(s.lastSharedAt).toLocaleString() : '-'}</td><td><button onClick={() => downloadPdf(s._id)}>PDF</button></td></tr>} />}
      </Card>
    </div>
  );
}
