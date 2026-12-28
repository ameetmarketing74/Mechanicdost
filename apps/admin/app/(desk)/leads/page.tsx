'use client';

import { dateTime, day } from '@md/web';
import { useState } from 'react';
import { Button, Page, Tabs, Tag, useDialog } from '@/components/ui';
import { send, useApi } from '@/lib/api';

const STAGES: [string, string][] = [['new', 'New'], ['contacted', 'Contacted'], ['interested', 'Interested'], ['onboarding', 'Joining'], ['won', 'Joined'], ['lost', 'Lost']];

export default function Leads() {
  const [kind, setKind] = useState(''), [selected, setSelected] = useState<string | null>(null);
  const { data, error, reload } = useApi<any[]>('admin/leads', 60);
  const ask = useDialog();
  const leads = data?.filter((l) => !kind || l.kind === kind);
  const lead = data?.find((l) => l.id === selected);
  return <Page title="Leads" error={error} actions={<button className="button" onClick={() => ask({ title: 'Add a lead', submit: 'Add lead', done: 'Lead added', fields: [{ name: 'kind', label: 'Type', type: 'select', options: [['mechanic', 'Mechanic'], ['fleet', 'Fleet']] }, { name: 'name', label: 'Name' }, { name: 'phone', label: 'Mobile number', type: 'tel' }, { name: 'city', label: 'City', optional: true }], onSubmit: (v) => send('POST', 'admin/leads', v).then(reload) })}>Add a lead</button>}>
    <Tabs value={kind} onChange={setKind} options={[['', 'All'], ['mechanic', 'Mechanics'], ['fleet', 'Fleets']]} />
    <div className={`leads ${lead ? 'with-panel' : ''}`}><div className="board">{STAGES.map(([stage, label]) => { const list = leads?.filter((l) => l.stage === stage) ?? []; return <section key={stage}><h2>{label} <b className="count">{list.length}</b></h2>
      {list.map((l) => <button key={l.id} className="lead" aria-pressed={l.id === selected} onClick={() => setSelected(l.id === selected ? null : l.id)}><strong>{l.name}</strong><span>{l.city ?? 'No city'}</span><div className="row tight"><Tag tone={l.kind === 'fleet' ? 'warn' : 'good'}>{l.kind === 'fleet' ? 'Fleet' : 'Mechanic'}</Tag>{l.next_due && <Tag tone={new Date(l.next_due) < new Date() ? 'bad' : 'quiet'}>Call {day(l.next_due)}</Tag>}</div></button>)}</section>; })}</div>
      {lead && <Panel key={lead.id} lead={lead} reload={reload} close={() => setSelected(null)} />}</div>
  </Page>;
}

function Panel({ lead, reload, close }: { lead: any; reload: () => Promise<void>; close: () => void }) {
  const { data, reload: again } = useApi<any[]>(`admin/leads/${lead.id}/activities`);
  const ask = useDialog();
  const both = async () => { await Promise.all([reload(), again()]); };
  const add = (v: Record<string, string>) => send('POST', `admin/leads/${lead.id}/activities`, { kind: v.kind, body: v.body, ...(v.dueAt && { dueAt: new Date(v.dueAt).toISOString() }) }).then(both);
  const details = Object.entries(lead.details ?? {}).filter(([, v]) => v);
  return <aside className="card lead-panel"><div className="card-head"><h2>{lead.name}</h2><button className="link" onClick={close}>Close</button></div>
    <p><a href={`tel:${lead.phone}`}>{lead.phone}</a><br />{lead.city}<br /><small>From {lead.source === 'staff' ? 'the team' : 'the website'}, {day(lead.created_at)}</small></p>
    {details.map(([k, v]) => <p key={k}><small>{k[0]!.toUpperCase() + k.slice(1)}</small><br />{String(v)}</p>)}
    <label className="field"><span>Stage</span><select value={lead.stage} onChange={(e) => send('PATCH', `admin/leads/${lead.id}`, { stage: e.target.value }).then(both)}>{STAGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
    <div className="row"><button className="button plain" onClick={() => ask({ title: 'Add a call or note', submit: 'Save', done: 'Saved', fields: [{ name: 'kind', label: 'Type', type: 'select', options: [['call', 'Call'], ['note', 'Note']] }, { name: 'body', label: 'What happened?', type: 'textarea' }], onSubmit: add })}>Add note</button>
      <button className="button plain" onClick={() => ask({ title: 'Plan a follow-up', submit: 'Save', done: 'Follow-up planned', fields: [{ name: 'body', label: 'What to do' }, { name: 'dueAt', label: 'When', type: 'datetime-local' }], onSubmit: (v) => add({ ...v, kind: 'task' }) })}>Plan follow-up</button></div>
    <ol className="timeline">{data?.map((a) => <li key={a.id}><span>{a.kind === 'stage' ? `Moved to ${STAGES.find(([v]) => v === a.body)?.[1] ?? a.body}` : a.body}<small>{a.author}{a.due_at && `, due ${dateTime(a.due_at)}`}</small>{a.kind === 'task' && !a.done_at && <Button kind="plain small" action={() => send('POST', `admin/activities/${a.id}/done`).then(both)} done="Done">Mark done</Button>}{a.done_at && <Tag tone="good">Done</Tag>}</span><time>{dateTime(a.created_at)}</time></li>)}</ol>
  </aside>;
}
