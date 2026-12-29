'use client';

import { faultName, money } from '@md/web';
import { Bars } from '@/components/bars';
import { Card, Page, Table } from '@/components/ui';
import { useApi } from '@/lib/api';

const monthName = (m: string) => new Date(`${m}-15`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });

export default function Reports() {
  const { data, error } = useApi('admin/reports');
  if (!data) return <Page title="Reports" error={error}><p className="empty">Loading</p></Page>;
  const { months, faults, mechanics } = data, repeat = data.customers ? Math.round((data.repeat_customers / data.customers) * 100) : 0;
  return <Page title="Reports" error={error}>
    <div className="grid two">
      <Card title="Billed through the app, last 6 months, in rupees"><Bars label="Billed per month in rupees" data={months.map((m: any) => ({ key: m.month, label: monthName(m.month), value: Math.round(m.billed_paise / 100), note: `${monthName(m.month)}: ${money(m.billed_paise)}` }))} /></Card>
      <Card title="Repeat customers, last 90 days"><div className="pair"><div><b>{repeat}%</b>came back for another job</div><div><b>{data.customers}</b>customers with a finished job</div></div><p className="muted">A fleet counts as one customer.</p></Card>
    </div>
    <Card title="Month by month"><Table head={['Month', 'Requests', 'Completed', 'Cancelled', 'Free warranty repairs', 'Billed', 'Commission']} rows={[...months].reverse()} empty="No jobs yet.">{(m) => <tr key={m.month}><td>{monthName(m.month)}</td><td className="num">{m.jobs}</td><td className="num">{m.completed}</td><td className="num">{m.cancelled}</td><td className="num">{m.warranty}</td><td className="num">{money(m.billed_paise)}</td><td className="num">{money(m.commission_paise)}</td></tr>}</Table></Card>
    <div className="grid two">
      <Card title="Faults, last 90 days"><Table head={['Fault', 'Requests', 'Completed', 'Average bill']} rows={faults} empty="No jobs yet.">{(f) => <tr key={f.fault}><td>{faultName(f.fault)}</td><td className="num">{f.jobs}</td><td className="num">{f.completed}</td><td className="num">{f.average_paise ? money(Math.round(f.average_paise / 100) * 100) : '–'}</td></tr>}</Table></Card>
      <Card title="Top mechanics, last 90 days"><Table head={['Mechanic', 'Jobs', 'Billed', 'Reach', 'Complaints']} rows={mechanics} empty="No finished jobs yet.">{(m) => <tr key={m.id}><td>{m.name}<br /><small>{m.rating_avg > 0 ? `★ ${Number(m.rating_avg).toFixed(1)}` : 'No ratings yet'}</small></td><td className="num">{m.jobs}</td><td className="num">{money(m.billed_paise)}</td><td className="num">{m.minutes === null ? '–' : `${m.minutes} min`}</td><td className="num">{m.disputes}</td></tr>}</Table></Card>
    </div>
  </Page>;
}
