import React from 'react';

export function Card({ title, children, actions }) {
  return (
    <section className="card">
      <div className="card-head">
        <h2>{title}</h2>
        <div>{actions}</div>
      </div>
      {children}
    </section>
  );
}

export function Stat({ label, value }) {
  return <div className="stat"><div>{value}</div><span>{label}</span></div>;
}

export function ErrorBox({ error }) {
  if (!error) return null;
  return <div className="error-box">{String(error.message || error)}</div>;
}

export function Empty({ children = 'No data found.' }) {
  return <div className="empty">{children}</div>;
}

export function Table({ columns, rows, renderRow }) {
  return (
    <div className="table-wrap">
      <table>
        <thead><tr>{columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
        <tbody>{rows.map(renderRow)}</tbody>
      </table>
    </div>
  );
}

export function Field({ label, children }) {
  return <label className="field"><span>{label}</span>{children}</label>;
}
