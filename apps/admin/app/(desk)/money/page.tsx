'use client';

import { dateTime, day, money } from '@md/web';
import Link from 'next/link';
import { useState } from 'react';
import { Page, Table, Tabs, Tag, useDialog } from '@/components/ui';
import { send, useApi } from '@/lib/api';

export default function Money() {
  const [tab, setTab] = useState<'dues' | 'payments'>('dues');
  const { data, error, reload } = useApi('admin/money');
  const ask = useDialog();
  const total = data?.dues.reduce((sum: number, d: any) => sum + Math.max(0, d.due_paise), 0);
  const entry = (d: any, kind: 'settlement' | 'adjustment') => ask({
    title: kind === 'settlement' ? `Money received from ${d.name}` : `Correct ${d.name}'s balance`, submit: 'Save', done: 'Saved',
    text: kind === 'settlement' ? `${money(d.due_paise)} is due now.` : 'Use a minus sign to lower what they owe.',
    fields: [{ name: 'amount', label: 'Amount in rupees', type: 'number', value: kind === 'settlement' && d.due_paise > 0 ? d.due_paise / 100 : undefined }, { name: 'note', label: kind === 'settlement' ? 'UPI or bank reference' : 'Reason' }],
    onSubmit: (v) => send('POST', `admin/money/${d.mechanic_id}`, { kind, amountPaise: Math.round(Number(v.amount) * 100), note: v.note }).then(reload),
  });
  return <Page title="Payments" error={error}>
    <p className="muted">Customers pay mechanics directly. The commission below is what mechanics owe the company.</p>
    <div className="row filters"><Tabs value={tab} onChange={setTab} options={[['dues', 'Commission due'], ['payments', 'Customer payments']]} />{tab === 'dues' && data && <strong className="push">{money(total)} due in total</strong>}</div>
    {tab === 'dues' ? <Table head={['Mechanic', 'Due', 'Last entry', '']} rows={data?.dues} empty="No commission yet. It appears when a mechanic confirms a payment.">{(d) => <tr key={d.mechanic_id}><td><strong>{d.name}</strong><br /><a href={`tel:${d.phone}`}>{d.phone}</a></td><td className="num"><strong>{money(d.due_paise)}</strong></td><td>{day(d.last_entry)}</td><td><div className="actions"><button className="link" onClick={() => entry(d, 'settlement')}>Record money received</button><button className="link" onClick={() => entry(d, 'adjustment')}>Correct balance</button></div></td></tr>}</Table>
      : <Table head={['Job', 'Mechanic', 'Amount', 'Method', 'Confirmed by', 'Date']} rows={data?.payments} empty="No payments yet.">{(p) => <tr key={p.id}><td><Link href={`/jobs/${p.job_id}`}>{p.number}</Link></td><td>{p.mechanic_name}</td><td className="num">{money(p.amount_paise)}{p.kind === 'visit_fee' && <><br /><small>Visit fee</small></>}</td><td>{p.method === 'upi' ? 'UPI' : 'Cash'}</td><td><div className="row tight">{p.payer_confirmed_at && <Tag tone="good">Customer</Tag>}{p.mechanic_confirmed_at && <Tag tone="good">Mechanic</Tag>}</div></td><td>{dateTime(p.created_at)}</td></tr>}</Table>}
  </Page>;
}
