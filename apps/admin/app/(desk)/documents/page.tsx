'use client';

import { dateTime } from '@md/web';
import { Button, Card, Page, useDialog } from '@/components/ui';
import { send, useApi } from '@/lib/api';
import { DOCUMENTS } from '@/lib/names';

export default function Documents() {
  const { data, error, reload } = useApi<any[]>('admin/documents', 30);
  const ask = useDialog();
  return <Page title="ID review" error={error}>
    <p className="muted">A mechanic can go online after one photo ID and one address proof are approved.</p>
    {data?.length === 0 && <p className="empty">Nothing is waiting for review.</p>}
    <div className="grid three">{data?.map((d) => <Card key={d.id} title={DOCUMENTS[d.kind]}>
      <a href={`/api/media/${d.media_id}`} target="_blank" rel="noreferrer"><img className="document" src={`/api/media/${d.media_id}`} alt={`${DOCUMENTS[d.kind]} of ${d.name}`} /></a>
      <p><strong>{d.name}</strong><br />{d.garage_name}<br /><small>Sent {dateTime(d.created_at)}</small></p>
      <div className="row"><Button action={() => send('POST', `admin/documents/${d.id}`, { approve: true }).then(reload)} done="Approved">Approve</Button>
        <button className="button plain danger-text" onClick={() => ask({ title: `Refuse this ${DOCUMENTS[d.kind]}?`, text: 'The mechanic sees the reason and can send a new photo.', submit: 'Refuse', danger: true, done: 'Refused', fields: [{ name: 'reason', label: 'Reason', type: 'textarea', placeholder: 'The photo is not clear. Please send a new one.' }], onSubmit: (v) => send('POST', `admin/documents/${d.id}`, { approve: false, ...v }).then(reload) })}>Refuse</button></div></Card>)}</div>
  </Page>;
}
