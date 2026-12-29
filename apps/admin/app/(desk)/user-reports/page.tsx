'use client';

import { dateTime } from '@md/web';
import Link from 'next/link';
import { useState } from 'react';
import { Card, MediaList, Page, Tabs, Tag, useDialog } from '@/components/ui';
import { send, useApi } from '@/lib/api';
import { useMe } from '@/lib/me';
import { MEDIA, REPORT } from '@/lib/names';

export default function UserReports() {
  const [tab, setTab] = useState<'open' | 'resolved'>('open');
  const { data, error, reload } = useApi<any[]>('admin/user-reports', 30);
  const { role } = useMe();
  const ask = useDialog();
  const rows = data?.filter((r) => r.status === tab);
  const decide = (r: any) => ask({
    title: `Decide on ${r.reported ?? 'this person'}`, submit: 'Close the report', done: 'Report closed', text: 'Only our team sees this decision. Call both people first if you are not sure.',
    fields: [
      { name: 'resolution', label: 'What you found and did', type: 'textarea' },
      ...(r.message_id && !r.removed_at ? [{ name: 'remove', label: 'Hide the message in both apps', type: 'checkbox' as const, value: true }] : []),
      ...(role === 'admin' && !r.blocked_at && !r.deleted_at ? [{ name: 'block', label: 'Also close this account, so they cannot sign in', type: 'checkbox' as const }] : []),
    ],
    onSubmit: (v) => send('POST', `admin/user-reports/${r.id}`, { resolution: v.resolution, removeMessage: v.remove === 'on', blockUser: v.block === 'on' }).then(reload),
  });
  return <Page title="User reports" error={error}>
    <div className="row filters"><Tabs value={tab} onChange={setTab} options={[['open', `Open ${data?.filter((r) => r.status === 'open').length ?? ''}`], ['resolved', 'Closed']]} /></div>
    {rows?.length === 0 && <p className="empty">{tab === 'open' ? 'No open reports. Drivers, owners and mechanics can report a person or a message from the chat of a job.' : 'No closed reports yet.'}</p>}
    <div className="stack">{rows?.map((r) => <Card key={r.id} title={REPORT[r.reason]} actions={<>{r.blocked_at && <Tag tone="bad">Account closed</Tag>}{r.removed_at && <Tag tone="quiet">Message hidden</Tag>}<Tag tone={r.status === 'open' ? 'bad' : 'good'}>{r.status === 'open' ? 'Open' : 'Closed'}</Tag></>}>
      {r.body && <blockquote>{r.body}</blockquote>}
      {r.media_id && <MediaList items={[{ id: r.media_id, content_type: r.content_type, kind: 'voice_note' }]} names={MEDIA} />}
      <dl className="facts">
        <div><dt>Reported</dt><dd>{r.reported ?? 'Deleted account'}{r.reported_is_mechanic ? ', mechanic' : ', customer'}{!r.deleted_at && <><br /><a href={`tel:${r.reported_phone}`}>{r.reported_phone}</a></>}</dd></div>
        <div><dt>Reported by</dt><dd>{r.reporter ?? 'Deleted account'}{r.reporter_phone?.startsWith('+') && <><br /><a href={`tel:${r.reporter_phone}`}>{r.reporter_phone}</a></>}</dd></div>
        <div><dt>About</dt><dd>{r.message_id ? 'One message' : 'The person'}</dd></div>
        <div><dt>Job</dt><dd><Link href={`/jobs/${r.job_id}`}>{r.number}</Link></dd></div>
        <div><dt>Date</dt><dd>{dateTime(r.created_at)}</dd></div>
        <div><dt>History</dt><dd>Reported by {r.reporters} {r.reporters === 1 ? 'person' : 'people'}, blocked by {r.blocked_by}</dd></div>
      </dl>
      {r.note && <p>{r.note}</p>}
      {r.status === 'open' ? <div className="row"><Link className="button plain" href={`/jobs/${r.job_id}`}>See the whole chat</Link><button className="button" onClick={() => decide(r)}>Decide</button></div>
        : <p className="muted">{r.resolution}{r.resolved_by_name && ` (${r.resolved_by_name})`}</p>}</Card>)}</div>
  </Page>;
}
