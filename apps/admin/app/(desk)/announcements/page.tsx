'use client';

import { day } from '@md/web';
import { Button, Page, Table, Tag, useDialog } from '@/components/ui';
import { send, useApi } from '@/lib/api';

const AUDIENCE: Record<string, string> = { all: 'Both apps', driver: 'Drivers and owners', mechanic: 'Mechanics' };

export default function Announcements() {
  const { data, error, reload } = useApi<any[]>('admin/announcements');
  const ask = useDialog();
  const create = () => ask({
    title: 'New announcement', text: 'It appears at the top of the app home screen until it ends or the person closes it.', submit: 'Show in the app', done: 'Announcement is live',
    fields: [{ name: 'audience', label: 'Who sees it', type: 'select', options: Object.entries(AUDIENCE) }, { name: 'titleHi', label: 'Title in Hindi' }, { name: 'bodyHi', label: 'Message in Hindi', type: 'textarea' }, { name: 'titleEn', label: 'Title in English' }, { name: 'bodyEn', label: 'Message in English', type: 'textarea' }, { name: 'days', label: 'Days to show it', type: 'number', value: 7, min: 1 }],
    onSubmit: (v) => send('POST', 'admin/announcements', { ...v, days: Number(v.days) }).then(reload),
  });
  return <Page title="Announcements" error={error} actions={<button className="button" onClick={create}>New announcement</button>}>
    <Table head={['Announcement', 'Who sees it', 'Status', 'By', '']} rows={data} empty="No announcements yet. Use one for fog, a road closure or a holiday.">{(a) => <tr key={a.id}>
      <td><strong>{a.title_en}</strong><br />{a.body_en}<br /><small lang="hi">{a.title_hi}</small></td><td>{AUDIENCE[a.audience]}</td><td><Tag tone={a.live ? 'good' : 'quiet'}>{a.live ? 'Live' : 'Ended'}</Tag><br /><small>{a.live ? 'Until' : 'Ended'} {day(a.ends_at)}</small></td><td>{a.author ?? '–'}</td>
      <td>{a.live && <Button kind="plain" done="Announcement ended" action={() => send('POST', `admin/announcements/${a.id}/end`, {}).then(reload)}>End now</Button>}</td></tr>}</Table>
  </Page>;
}
