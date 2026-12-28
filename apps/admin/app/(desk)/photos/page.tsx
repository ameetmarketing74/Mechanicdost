'use client';

import { day, faultName, plate } from '@md/web';
import Link from 'next/link';
import { Button, Card, MediaList, Page, Tag, useDialog } from '@/components/ui';
import { send, useApi } from '@/lib/api';
import { MEDIA } from '@/lib/names';

export default function Photos() {
  const { data, error, reload } = useApi<any[]>('admin/audits');
  const ask = useDialog();
  return <Page title="Photo audit" error={error}><p className="muted">Check that the photos show the fault, the part, its bill and the finished work. Jobs not checked yet come first.</p>
    {data?.length === 0 && <p className="empty">Finished jobs appear here.</p>}
    <div className="grid two">{data?.map((j) => <Card key={j.id} title={<><Link href={`/jobs/${j.id}`}>Job {j.number}</Link></>} actions={j.result && <Tag tone={j.result === 'ok' ? 'good' : 'bad'}>{j.result === 'ok' ? 'Looks right' : 'Problem'}</Tag>}>
      <p>{faultName(j.fault)}, {plate(j.registration)}<br /><small>{j.mechanic_name}, {day(j.completed_at)}</small></p><MediaList items={j.photos} names={MEDIA} />{j.note && <p className="muted">{j.note}</p>}
      {!j.result && <div className="row"><Button action={() => send('POST', `admin/audits/${j.id}`, { result: 'ok' }).then(reload)} done="Marked as right">Looks right</Button><button className="button plain danger-text" onClick={() => ask({ title: `What is wrong with job ${j.number}?`, submit: 'Save', done: 'Problem noted', fields: [{ name: 'note', label: 'Problem', type: 'textarea' }], onSubmit: (v) => send('POST', `admin/audits/${j.id}`, { result: 'issue', ...v }).then(reload) })}>There is a problem</button></div>}</Card>)}</div>
  </Page>;
}
