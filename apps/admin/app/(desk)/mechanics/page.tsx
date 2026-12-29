'use client';

import { faultName, money } from '@md/web';
import { useState } from 'react';
import { Page, Search, Table, Tabs, Tag, useDialog } from '@/components/ui';
import { PhoneCell, useSignInHelp } from '@/components/sign-in-help';
import { send, useApi } from '@/lib/api';
import { ID_CHECK } from '@/lib/names';
import { useMe } from '@/lib/me';

export default function Mechanics() {
  const [q, setQ] = useState(''), [status, setStatus] = useState('');
  const { data, error, reload } = useApi<any[]>(`admin/mechanics?q=${encodeURIComponent(q)}&status=${status}`, 30);
  const { role } = useMe();
  const ask = useDialog(), help = useSignInHelp(reload);
  const canEdit = role === 'admin' || role === 'verifier';
  const update = (m: any, body: object, title: string, submit: string, danger = false) => ask({ title, submit, danger, done: 'Saved', fields: [{ name: 'reason', label: 'Reason, kept in the change log' }], onSubmit: (v) => send('PATCH', `admin/mechanics/${m.id}`, { ...body, ...v }).then(reload) });
  return <Page title="Mechanics" error={error}>
    <div className="row filters"><Search value={q} onChange={setQ} label="Name, garage or phone" /><Tabs value={status} onChange={setStatus} options={[['', 'All'], ['online', 'Online'], ['pending', 'Waiting for ID review'], ['suspended', 'On hold']]} /></div>
    {help.card}
    <Table head={['Mechanic', 'Checks', 'Skills', 'Takes alerts', 'Jobs', 'Rating', 'Problems', 'Commission due', '']} rows={data} empty="No mechanics match.">{(m) => <tr key={m.id}>
      <td><strong>{m.name ?? 'No name yet'}</strong> {m.online && <span className="dot" title="Online" />}<br /><small>{m.garage_name}</small><br /><PhoneCell person={m} /></td>
      <td><div className="row tight">{m.suspended_at ? <Tag tone="bad">On hold</Tag> : <Tag tone={ID_CHECK[m.id_check]![1]}>{ID_CHECK[m.id_check]![0]}</Tag>}{m.skill_checked && <Tag tone="good">Skills checked</Tag>}</div></td>
      <td className="wrap">{m.skills.map((f: string) => faultName(f)).join(', ') || '–'}<br /><small>{m.radius_km} km{m.night_available && ', nights too'}</small></td>
      <td className="num">{m.accept_percent === null ? '–' : `${m.accept_percent}%`}</td><td className="num">{m.jobs_completed}</td><td className="num">{m.rating_avg > 0 ? m.rating_avg.toFixed(1) : '–'}</td>
      <td>{Number(m.dropped) + Number(m.disputes) === 0 ? '–' : <>{m.dropped > 0 && <>{m.dropped} dropped<br /></>}{m.disputes > 0 && `${m.disputes} ${Number(m.disputes) === 1 ? 'dispute' : 'disputes'}`}</>}</td><td className="num">{money(m.due_paise)}</td>
      <td><div className="actions">{help.actions(m)}{canEdit && <>{!m.skill_checked && <button className="link" onClick={() => update(m, { skillChecked: true }, `Mark ${m.name}'s skills as checked?`, 'Mark as checked')}>Confirm skills</button>}
        <button className="link danger-text" onClick={() => update(m, { suspended: !m.suspended_at }, m.suspended_at ? `Let ${m.name} work again?` : `Put ${m.name} on hold?`, m.suspended_at ? 'Allow' : 'Put on hold', !m.suspended_at)}>{m.suspended_at ? 'Allow again' : 'Put on hold'}</button></>}</div></td></tr>}</Table>
  </Page>;
}
