'use client';

import { day, plate } from '@md/web';
import { Page, Table, Tag } from '@/components/ui';
import { useApi } from '@/lib/api';
import { PAPERS } from '@/lib/names';

export default function Papers() {
  const { data, error } = useApi<any[]>('admin/papers');
  return <Page title="Truck papers" error={error}>
    <p className="muted">Papers that have expired or expire in the next 45 days. The app reminds the driver and owner by itself. A call from you can help with the renewal.</p>
    <Table head={['Truck', 'Paper', 'Expires', 'Contact']} rows={data} empty="No papers expire in the next 45 days.">{(p) => <tr key={p.id}>
      <td><strong>{plate(p.registration)}</strong><br /><small>{p.make} {p.model}</small></td><td>{PAPERS[p.kind]}</td>
      <td><Tag tone={p.days_left < 0 ? 'bad' : p.days_left <= 7 ? 'warn' : 'quiet'}>{p.days_left < 0 ? 'Expired' : p.days_left === 0 ? 'Expires today' : `${p.days_left} days left`}</Tag><br /><small>{day(p.expires_on)}</small></td>
      <td>{p.fleet ?? p.contact}{p.fleet && p.contact && <small className="block">{p.contact}</small>}{p.phone && <a className="block" href={`tel:${p.phone}`}>{p.phone}</a>}</td></tr>}</Table>
  </Page>;
}
