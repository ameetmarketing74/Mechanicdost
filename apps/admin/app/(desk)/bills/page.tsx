'use client';

import { day, money, plate } from '@md/web';
import Link from 'next/link';
import { useState } from 'react';
import { Page, Search, Table, Tabs, Tag } from '@/components/ui';
import { useApi } from '@/lib/api';
import { useMe } from '@/lib/me';
import { SENT_AS } from '@/lib/names';

const thisMonth = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }).slice(0, 7);

export default function Bills() {
  const [q, setQ] = useState(''), [status, setStatus] = useState<'' | 'due' | 'paid'>(''), [month, setMonth] = useState(thisMonth);
  const { data, error } = useApi<any[]>(`admin/bills?q=${encodeURIComponent(q)}&status=${status}`, 60);
  const { role } = useMe();
  return <Page title="Bills" error={error} actions={['admin', 'finance'].includes(role) && <>
    <input type="month" aria-label="Month to download" style={{ width: 180 }} value={month} max={thisMonth()} onChange={(e) => setMonth(e.target.value || thisMonth())} />
    <a className="button plain" href={`/api/admin/bills.csv?month=${month}`} download={`bills-${month}.csv`}>Download for accounts</a></>}>
    <p className="muted">Bills mechanics made for app jobs. The mechanic is the seller, and the customer pays them directly.</p>
    <div className="row filters"><Search value={q} onChange={setQ} label="Bill number, truck, customer or mechanic" /><Tabs value={status} onChange={setStatus} options={[['', 'All'], ['due', 'Due'], ['paid', 'Paid']]} /></div>
    <Table head={['Bill', 'Truck', 'Customer', 'Mechanic', 'Total', 'Status', 'Warranty', 'Date']} rows={data} empty="No bills match.">{(b) => <tr key={b.id}>
      <td><a href={b.link} target="_blank" rel="noreferrer">{b.number}</a><br /><small>Job <Link href={`/jobs/${b.job_id}`}>{b.job_number}</Link></small></td><td>{plate(b.registration)}</td><td>{b.buyer_name ?? '–'}</td><td>{b.mechanic_name}<br /><small>{b.garage_name}</small></td>
      <td className="num">{money(b.total_paise)}{b.discount_paise > 0 && <><br /><small>{money(b.discount_paise)} off</small></>}{b.gst_bps > 0 && <><br /><small>GST {b.gst_bps / 100}%</small></>}</td>
      <td><Tag tone={b.paid_at ? 'good' : 'warn'}>{b.paid_at ? `Paid by ${b.paid_method === 'upi' ? 'UPI' : 'cash'}` : 'Due'}</Tag>{b.sent_as && <><br /><small>{b.settled_at ? 'Owner has settled' : SENT_AS[b.sent_as]}</small></>}</td>
      <td>{b.warranty_days ? `${b.warranty_days} days` : '–'}</td><td>{day(b.issued_at)}</td></tr>}</Table>
  </Page>;
}
