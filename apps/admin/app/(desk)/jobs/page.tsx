'use client';

import { dateTime, faultName, money, plate } from '@md/web';
import Link from 'next/link';
import { useState } from 'react';
import { Page, Search, Table, Tag } from '@/components/ui';
import { useApi } from '@/lib/api';
import { STATUS } from '@/lib/names';

export default function Jobs() {
  const [q, setQ] = useState(''), [status, setStatus] = useState('');
  const { data, error } = useApi<any[]>(`admin/jobs?q=${encodeURIComponent(q)}&status=${status}`, 20);
  return <Page title="Jobs" error={error} actions={<Link className="button" href="/jobs/new">New job for a caller</Link>}>
    <div className="row filters"><Search value={q} onChange={setQ} label="Truck number, job number, name or phone" />
      <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Every status</option>{Object.entries(STATUS).map(([v, [l]]) => <option key={v} value={v}>{l}</option>)}</select></div>
    <Table head={['Job', 'Truck', 'Fault', 'Driver', 'Mechanic', 'Status', 'Bill', 'Created']} rows={data} empty="No jobs match.">{(j) => <tr key={j.id}>
      <td><Link href={`/jobs/${j.id}`}>{j.number}</Link></td><td>{plate(j.registration)}</td><td>{faultName(j.fault)}</td><td>{j.driver_name ?? '–'}</td><td>{j.mechanic_name ?? '–'}</td>
      <td><Tag tone={STATUS[j.status]![1]}>{STATUS[j.status]![0]}</Tag></td><td className="num">{j.total_paise ? money(j.total_paise) : '–'}</td><td>{dateTime(j.created_at)}</td></tr>}</Table>
  </Page>;
}
