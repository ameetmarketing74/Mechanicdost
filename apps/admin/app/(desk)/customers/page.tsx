'use client';

import { day, money } from '@md/web';
import { useState } from 'react';
import { Page, Search, Table, Tabs, Tag, useDialog } from '@/components/ui';
import { PhoneCell, useSignInHelp } from '@/components/sign-in-help';
import { send, useApi } from '@/lib/api';
import { useMe } from '@/lib/me';

export default function Customers() {
  const [q, setQ] = useState(''), [tab, setTab] = useState<'fleets' | 'drivers'>('fleets');
  const { data, error, reload } = useApi(`admin/customers?q=${encodeURIComponent(q)}`);
  const { role } = useMe();
  const ask = useDialog(), help = useSignInHelp(reload);
  return <Page title="Fleets and drivers" error={error}>
    {tab === 'drivers' && help.card}
    <div className="row filters"><Search value={q} onChange={setQ} label="Name or phone" /><Tabs value={tab} onChange={setTab} options={[['fleets', `Fleets ${data?.fleets.length ?? ''}`], ['drivers', `Drivers ${data?.drivers.length ?? ''}`]]} /></div>
    {tab === 'fleets' ? <Table head={['Fleet', 'Owner', 'Trucks', 'Jobs', 'Spent', 'Approval limit']} rows={data?.fleets} empty="No fleets match.">{(f) => <tr key={f.id}><td><strong>{f.name}</strong></td><td>{f.owner}<br /><a href={`tel:${f.phone}`}>{f.phone}</a></td><td className="num">{f.vehicles}</td><td className="num">{f.jobs}</td><td className="num">{money(f.spend_paise)}</td><td className="num">{money(f.approval_limit_paise)}</td></tr>}</Table>
      : <Table head={['Driver', 'Trucks', 'Jobs', 'Joined', '']} rows={data?.drivers} empty="No drivers match.">{(d) => <tr key={d.id}><td><strong>{d.name ?? 'No name yet'}</strong> {d.blocked_at && <Tag tone="bad">Blocked</Tag>}<br /><PhoneCell person={d} /></td><td>{d.vehicles ?? '–'}</td><td className="num">{d.jobs}</td><td>{day(d.created_at)}</td>
        <td><div className="actions">{help.actions(d)}{role === 'admin' && <button className="link danger-text" onClick={() => ask({ title: d.blocked_at ? `Unblock ${d.name}?` : `Block ${d.name}?`, text: d.blocked_at ? undefined : 'They cannot ask for help while blocked.', submit: d.blocked_at ? 'Unblock' : 'Block', danger: !d.blocked_at, done: 'Saved', fields: [{ name: 'reason', label: 'Reason' }], onSubmit: (v) => send('POST', `admin/users/${d.id}/block`, { blocked: !d.blocked_at, ...v }).then(reload) })}>{d.blocked_at ? 'Unblock' : 'Block'}</button>}</div></td></tr>}</Table>}
  </Page>;
}
