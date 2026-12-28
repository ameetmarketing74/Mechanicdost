'use client';

import { dateTime, money, plate } from '@md/web';
import Link from 'next/link';
import { Card, Page, Tag, useDialog } from '@/components/ui';
import { send, useApi } from '@/lib/api';
import { DISPUTE } from '@/lib/names';

export default function Disputes() {
  const { data, error, reload } = useApi<any[]>('admin/disputes', 30);
  const ask = useDialog();
  return <Page title="Disputes" error={error}>{data?.length === 0 && <p className="empty">No complaints. Drivers and mechanics can raise one from a finished job.</p>}
    <div className="stack">{data?.map((d) => <Card key={d.id} title={DISPUTE[d.kind]} actions={<Tag tone={d.status === 'open' ? 'bad' : 'good'}>{d.status === 'open' ? 'Open' : 'Resolved'}</Tag>}>
      <blockquote>{d.description}</blockquote>
      <dl className="facts"><div><dt>Job</dt><dd><Link href={`/jobs/${d.job_id}`}>{d.number}</Link>, {plate(d.registration)}</dd></div><div><dt>Raised by</dt><dd>{d.raised_by_name}</dd></div><div><dt>Mechanic</dt><dd>{d.mechanic_name ?? '–'}</dd></div><div><dt>Bill</dt><dd>{d.total_paise ? money(d.total_paise) : '–'}</dd></div><div><dt>Date</dt><dd>{dateTime(d.created_at)}</dd></div>{d.adjustment_paise > 0 && <div><dt>Money back</dt><dd>{money(d.adjustment_paise)}</dd></div>}</dl>
      {d.status === 'open' ? <div className="row"><Link className="button plain" href={`/jobs/${d.job_id}`}>See photos and messages</Link><button className="button" onClick={() => ask({ title: 'Resolve this complaint', submit: 'Resolve', done: 'Resolved', text: 'Both sides see this answer on the job.', fields: [{ name: 'resolution', label: 'Decision', type: 'textarea' }, { name: 'amount', label: 'Money back to the customer, in rupees', type: 'number', min: 0, optional: true, hint: 'Recorded here only. Arrange the payment yourself.' }], onSubmit: (v) => send('POST', `admin/disputes/${d.id}`, { resolution: v.resolution, adjustmentPaise: Math.round(Number(v.amount ?? 0) * 100) }).then(reload) })}>Resolve</button></div> : <p className="muted">{d.resolution}</p>}</Card>)}</div>
  </Page>;
}
