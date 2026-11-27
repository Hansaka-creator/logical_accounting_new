'use client';

import { useState } from 'react';
import type { MissedRow } from '@/lib/missed';

export default function MissedForm({ rows, action, filter }: { rows: MissedRow[]; action: (f: FormData) => void | Promise<void>; filter: string }) {
  const requestable = rows.filter((r) => r.status !== 'pending');
  const [sel, setSel] = useState<string[]>([]);
  const key = (r: MissedRow) => `${r.quizId}|${r.date}`;
  const allOn = requestable.length > 0 && sel.length === requestable.length;

  return (
    <form action={action}>
      {rows.length === 0 ? (
        <div className="empty-list">
          <strong>{filter === 'requested' ? 'No pending requests' : 'No missed quizzes'}</strong>
          <p>{filter === 'requested' ? 'When you request a missed quiz it will be listed here until your teacher responds.' : 'You are all caught up. Missed quizzes appear here when a past quiz was not attempted.'}</p>
        </div>
      ) : (
        <>
          <div className="list-toolbar">
            <label className="check">
              <input type="checkbox" checked={allOn} onChange={(e) => setSel(e.target.checked ? requestable.map(key) : [])} disabled={requestable.length === 0} />
              Select all ({requestable.length})
            </label>
            <div className="toolbar-actions">
              <button className="btn small" type="submit" name="mode" value="selected" disabled={sel.length === 0}>Request selected{sel.length ? ` (${sel.length})` : ''}</button>
              <button className="btn small ghost" type="submit" name="mode" value="all" disabled={requestable.length === 0}>Request all</button>
            </div>
          </div>
          <ul className="rows">
            {rows.map((r) => (
              <li key={key(r)}>
                <div className="row-main">
                  {r.status !== 'pending' && (
                    <input type="checkbox" name="pair" value={key(r)} checked={sel.includes(key(r))}
                      onChange={(e) => setSel((s) => (e.target.checked ? [...s, key(r)] : s.filter((x) => x !== key(r))))} aria-label={`Select quiz ${r.number}`} />
                  )}
                  <span className="num">Quiz {String(r.number).padStart(2, '0')}</span>
                  <span className="title">{r.title}</span>
                  <span className="muted">{r.date}</span>
                </div>
                <div className="row-end">
                  {r.status === 'pending' && <span className="chip warn">Request pending</span>}
                  {r.status === 'rejected' && <span className="chip bad">Request declined</span>}
                  {r.status === 'expired' && <span className="chip">Grant ended</span>}
                  {r.status !== 'pending' && <button className="btn small ghost" type="submit" name="single" value={key(r)}>{r.status === 'none' ? 'Request' : 'Request again'}</button>}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </form>
  );
}
