import React, { useState } from 'react';
import { Card, Empty, ErrorBox } from '../components/Ui.jsx';
import { post } from '../api/client.js';
import { useApi } from '../hooks/useApi.js';
import { useAuth } from '../state/AuthContext.jsx';
import { hasAbility } from '../utils/permissions.js';

function TreeNode({ node, onDragStart, onDropNode, canManage }) {
  return <div className="org-node" draggable={canManage} onDragStart={(e) => canManage && onDragStart(e, node._id)} onDragOver={(e) => canManage && e.preventDefault()} onDrop={(e) => canManage && onDropNode(e, node._id)}>
    <strong>{node.employeeCode} · {node.firstName} {node.lastName}</strong>
    <span>{node.designation || 'Employee'} · {node.department || '-'}</span>
    {node.children?.length ? <div className="org-children">{node.children.map((child) => <TreeNode key={child._id} node={child} onDragStart={onDragStart} onDropNode={onDropNode} canManage={canManage} />)}</div> : null}
  </div>;
}

export default function Hierarchy() {
  const { user } = useAuth();
  const canManageHierarchy = hasAbility(user, 'HIERARCHY', 'MANAGE');
  const { data, error, reload } = useApi('/hierarchy', []);
  const [submitError, setSubmitError] = useState(null);
  const [message, setMessage] = useState('');
  const [draggedId, setDraggedId] = useState(null);
  function onDragStart(e, id) { setDraggedId(id); e.dataTransfer.setData('text/plain', id); }
  async function onDropNode(e, managerId) {
    e.preventDefault();
    const employeeId = draggedId || e.dataTransfer.getData('text/plain');
    if (!employeeId || employeeId === managerId) return;
    setSubmitError(null); setMessage('');
    try { await post('/hierarchy/manager', { employeeId, reportsTo: managerId }); setMessage('Reporting manager updated.'); reload(); } catch (err) { setSubmitError(err); }
  }
  async function makeRoot(employeeId) {
    setSubmitError(null); setMessage('');
    try { await post('/hierarchy/manager', { employeeId, reportsTo: '' }); setMessage('Employee moved to root level.'); reload(); } catch (err) { setSubmitError(err); }
  }
  return <div className="page">
    <h1>Drag & Drop Organization Hierarchy</h1>
    <ErrorBox error={error || submitError} />
    {message && <div className="success-box">{message}</div>}
    <Card title="Organization structure">
      <p className="muted small">{canManageHierarchy ? 'Drag an employee card and drop it on another employee to make that person the reporting manager.' : 'Read-only hierarchy view.'} Leave approvals flow to the upper one in this hierarchy.</p>
      <div className="org-root" onDragOver={(e) => canManageHierarchy && e.preventDefault()} onDrop={(e) => { if (!canManageHierarchy) return; const id = draggedId || e.dataTransfer.getData('text/plain'); if (id) makeRoot(id); }}>
        {!data?.tree?.length ? <Empty /> : data.tree.map((node) => <TreeNode key={node._id} node={node} onDragStart={onDragStart} onDropNode={onDropNode} canManage={canManageHierarchy} />)}
      </div>
    </Card>
  </div>;
}
