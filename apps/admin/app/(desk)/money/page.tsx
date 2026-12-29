'use client';

import { dateTime, day, money } from '@md/web';
import Link from 'next/link';
import { useState } from 'react';
import { Page, Table, Tabs, Tag, useDialog } from '@/components/ui';
import { send, useApi } from '@/lib/api';

export default function Money() {
  const [tab, setTab] = useState<'dues' | 'online' | 'payments'>('dues');
  const { data, error, reload } = useApi('admin/money');
  const online = useApi('admin/online', 60);
  const ask = useDialog();
  const total = data?.dues.reduce((sum: number, d: any) => sum + Math.max(0, d.due_paise), 0);
  const owed = data?.dues.reduce((sum: number, d: any) => sum + Math.max(0, -d.due_paise), 0);
  const review = online.data?.orders.filter((o: any) => o.needs_review && !o.refund_status).length ?? 0;
  const payout = (d: any) => ask({
    title: `Pay ${d.name}`, submit: 'Save', done: 'Payout recorded', text: `${money(-d.due_paise)} is owed. Send the money first${d.upi_id ? `, to ${d.upi_id}` : ''}, then record it here. This page does not send money.`,
    fields: [{ name: 'amount', label: 'Amount sent, in rupees', type: 'number', value: -d.due_paise / 100, min: 1 }, { name: 'note', label: 'UPI or bank reference' }],
    onSubmit: (v) => send('POST', `admin/money/${d.mechanic_id}`, { kind: 'payout', amountPaise: Math.round(Number(v.amount) * 100), note: v.note }).then(reload),
  });
  const vendor = (d: any) => ask({ title: `Cashfree vendor ID for ${d.name}`, submit: 'Save', done: 'Saved', text: 'Add the mechanic as a vendor in the Cashfree dashboard first. New online payments then send their share to them. Leave it empty to stop.', fields: [{ name: 'vendorId', label: 'Vendor ID', value: d.gateway_vendor_id ?? '', optional: true }], onSubmit: (v) => send('PUT', `admin/mechanics/${d.mechanic_id}/vendor`, { vendorId: v.vendorId ?? null }).then(reload) });
  const refund = (o: any) => ask({ title: `Refund ${money(o.amount_paise)}?`, text: `The full amount goes back to the person who paid for job ${o.number}. This cannot be undone.${o.needs_review ? '' : ' The mechanic is told, and their share is taken off what the company owes them.'}`, submit: 'Refund', danger: true, done: 'Refund started', fields: [{ name: 'note', label: 'Reason, seen by the payer' }], onSubmit: (v) => send('POST', `admin/online/${o.id}/refund`, { note: v.note }).then(() => Promise.all([online.reload(), reload()])) });
  const entry = (d: any, kind: 'settlement' | 'adjustment') => ask({
    title: kind === 'settlement' ? `Money received from ${d.name}` : `Correct ${d.name}'s balance`, submit: 'Save', done: 'Saved',
    text: kind === 'settlement' ? `${money(d.due_paise)} is due now.` : 'Use a minus sign to lower what they owe.',
    fields: [{ name: 'amount', label: 'Amount in rupees', type: 'number', value: kind === 'settlement' && d.due_paise > 0 ? d.due_paise / 100 : undefined }, { name: 'note', label: kind === 'settlement' ? 'UPI or bank reference' : 'Reason' }],
    onSubmit: (v) => send('POST', `admin/money/${d.mechanic_id}`, { kind, amountPaise: Math.round(Number(v.amount) * 100), note: v.note }).then(reload),
  });
  return <Page title="Payments" error={error}>
    <p className="muted">A customer who pays online pays the company, which owes the mechanic the rest after commission. A customer who pays cash or UPI pays the mechanic, who then owes the commission.</p>
    <div className="row filters"><Tabs value={tab} onChange={setTab} options={[['dues', 'Mechanic balances'], ['online', `Online payments${review ? ` (${review} to check)` : ''}`], ['payments', 'All customer payments']]} />{tab === 'dues' && data && <strong className="push">{money(total)} to collect, {money(owed)} to pay out</strong>}</div>
    {tab === 'dues' ? <Table head={['Mechanic', 'Balance', 'Last entry', '']} rows={data?.dues} empty="No commission yet. It appears when a mechanic confirms a payment.">{(d) => <tr key={d.mechanic_id}><td><strong>{d.name}</strong><br /><a href={`tel:${d.phone}`}>{d.phone}</a></td><td className="num"><strong>{money(Math.abs(d.due_paise))}</strong><br /><small>{d.due_paise > 0 ? 'owes the company' : d.due_paise < 0 ? 'to be paid out' : 'settled'}</small></td><td>{day(d.last_entry)}</td><td><div className="actions">{d.due_paise < 0 ? <button className="link" onClick={() => payout(d)}>Record a payout</button> : <button className="link" onClick={() => entry(d, 'settlement')}>Record money received</button>}{online.data?.mechanic_payout === 'split' && <button className="link" onClick={() => vendor(d)}>{d.gateway_vendor_id ? `Vendor ${d.gateway_vendor_id}` : 'Add vendor ID'}</button>}<button className="link" onClick={() => entry(d, 'adjustment')}>Correct balance</button></div></td></tr>}</Table>
      : tab === 'online' ? <>
        {online.data && online.data.mode !== 'production' && <p className="notice">{online.data.mode === 'sandbox' ? 'Cashfree is in test mode. No real money moves.' : online.data.mode === 'test' ? 'This is a stand-in for development. No money moves.' : 'Cashfree is not connected yet, so customers pay mechanics directly. The keys are set on the server.'}</p>}
        <Table head={['Job', 'Mechanic', 'Amount', 'Paid with', 'Status', 'Date', '']} rows={online.data?.orders} empty="No online payments yet.">{(o) => <tr key={o.id}><td><Link href={`/jobs/${o.job_id}`}>{o.number}</Link><br /><small>{o.bill_number}</small></td><td>{o.mechanic_name}</td><td className="num">{money(o.amount_paise)}{o.split_paise !== null && <><br /><small>{money(o.split_paise)} sent to the mechanic</small></>}</td><td>{o.payment_group?.replaceAll('_', ' ').replace('upi', 'UPI') ?? '–'}<br /><small>{o.gateway_payment_id}</small></td>
          <td>{o.refund_status ? <Tag tone={o.refund_status === 'failed' ? 'bad' : 'quiet'}>{{ pending: 'Refund started', done: 'Refunded', failed: 'Refund failed' }[o.refund_status as string]}</Tag> : o.needs_review ? <Tag tone="bad">{o.needs_review === 'already_paid' ? 'Bill was already paid' : 'Bill had changed'}</Tag> : <Tag tone="good">Paid</Tag>}{o.refund_note && <small className="block">{o.refund_note}{o.refunded_by && `, ${o.refunded_by}`}</small>}</td>
          <td>{dateTime(o.paid_at)}</td><td>{(!o.refund_status || o.refund_status === 'failed') && <button className="link danger-text" onClick={() => refund(o)}>Refund</button>}</td></tr>}</Table></>
      : <Table head={['Job', 'Mechanic', 'Amount', 'Method', 'Confirmed by', 'Date']} rows={data?.payments} empty="No payments yet.">{(p) => <tr key={p.id}><td><Link href={`/jobs/${p.job_id}`}>{p.number}</Link></td><td>{p.mechanic_name}</td><td className="num">{money(p.amount_paise)}{p.kind === 'visit_fee' && <><br /><small>Visit fee</small></>}</td><td>{p.method === 'online' ? 'Cashfree' : p.method === 'upi' ? 'UPI' : 'Cash'}</td><td><div className="row tight">{p.method === 'online' ? <Tag tone={p.refunded_at ? 'quiet' : 'good'}>{p.refunded_at ? 'Refunded' : 'Cashfree'}</Tag> : <>{p.payer_confirmed_at && <Tag tone="good">Customer</Tag>}{p.mechanic_confirmed_at && <Tag tone="good">Mechanic</Tag>}</>}</div></td><td>{dateTime(p.created_at)}</td></tr>}</Table>}
  </Page>;
}
