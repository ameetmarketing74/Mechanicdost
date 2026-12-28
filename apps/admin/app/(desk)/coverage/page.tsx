'use client';

import { JobMap } from '@md/web/map';
import { Bars } from '@/components/bars';
import { Button, Card, Page, Table, Tag } from '@/components/ui';
import { send, useApi } from '@/lib/api';
import { useMe } from '@/lib/me';

const NEEDED = 5; // approved mechanics per stretch before a night promise is realistic

export default function Coverage() {
  const { data, error, reload } = useApi('admin/coverage');
  const { role } = useMe();
  const color = (s: any) => (s.night_mechanics >= NEEDED ? '#0B7A4B' : s.night_mechanics > 0 ? '#E08A00' : '#D92D20');
  return <Page title="Coverage" error={error}>
    <Card title="Highway stretches"><JobMap height={400} markers={[]} lines={(data?.segments ?? []).map((s: any) => ({ id: s.id, color: color(s), path: s.path.map(([lng, lat]: number[]) => [lat, lng]) }))} />
      <p className="legend"><i style={{ background: '#0B7A4B' }} />{NEEDED} or more night mechanics <i style={{ background: '#E08A00' }} />1 to {NEEDED - 1} <i style={{ background: '#D92D20' }} />None</p></Card>
    <Table head={['Stretch', 'Length', 'Mechanics', 'At night', 'SOS in 30 days', 'Usual arrival', 'Website', '']} rows={data?.segments} empty="No stretches yet.">{(s) => <tr key={s.id}><td><strong>{s.name_en}</strong><br /><small>{s.highway}</small></td><td className="num">{s.km} km</td><td className="num">{s.mechanics}</td><td className="num"><span style={{ color: color(s), fontWeight: 600 }}>{s.night_mechanics}</span></td><td className="num">{s.jobs}</td><td className="num">{s.minutes === null ? '–' : `${s.minutes} min`}</td>
      <td><Tag tone={s.live ? 'good' : 'quiet'}>{s.live ? 'Shown as live' : 'Hidden'}</Tag></td><td>{role === 'admin' && <Button kind="plain small" action={() => send('PATCH', `admin/coverage/${s.id}`, { live: !s.live }).then(reload)} done="Saved">{s.live ? 'Hide' : 'Show as live'}</Button>}</td></tr>}</Table>
    <Card title="SOS requests by hour, last 30 days"><Bars label="SOS requests by hour" every={3} data={(data?.hours ?? []).map((h: any) => ({ key: String(h.hour), label: `${h.hour % 12 || 12} ${h.hour < 12 ? 'AM' : 'PM'}`, value: h.jobs }))} /></Card>
  </Page>;
}
