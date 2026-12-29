'use client';

import { dateTime } from '@md/web';
import { useState, type FormEvent } from 'react';
import { Button, Card, Fields, formValues, Page, Table, Tabs, Tag, useAction, useDialog, type Field } from '@/components/ui';
import { send, useApi } from '@/lib/api';
import { ROLES } from '@/lib/names';

const ACTIONS: Record<string, string> = { assign: 'Assigned a mechanic', reassign: 'Changed the mechanic', approve_document: 'Approved a document', refuse_document: 'Refused a document', update_mechanic: 'Changed a mechanic', block: 'Blocked a user', resolve_report: 'Closed a user report', unblock: 'Unblocked a user', update_rate: 'Changed a rate', settlement: 'Recorded money received', payout: 'Recorded a payout', refund: 'Refunded an online payment', set_vendor: 'Changed a vendor ID', join_code: 'Made a sign-in code', free_phone: 'Took a number off an account', adjustment: 'Corrected a balance', resolve_dispute: 'Resolved a dispute', open_corridor: 'Showed a stretch', close_corridor: 'Hid a stretch', update_settings: 'Changed settings', update_staff: 'Changed staff access', password_link: 'Made a password link' };

export default function Settings() {
  const [tab, setTab] = useState<'rules' | 'staff' | 'log'>('rules');
  const { data, error, reload } = useApi('admin/settings');
  const { busy, run } = useAction();
  const ask = useDialog();
  const [link, setLink] = useState<{ name: string; url: string } | null>(null);
  const s = data?.settings;
  const fields: [string, Field[]][] = !s ? [] : [
    ['Finding a mechanic', [{ name: 'radii', label: 'Search distances in km, near to far', value: s.wave_radii_km.join(', '), hint: 'One round for each distance.' }, { name: 'wave_seconds', label: 'Seconds per round', type: 'number', value: s.wave_seconds }]],
    ['Fees', [{ name: 'visit_base', label: 'Visit fee, in rupees', type: 'number', value: s.visit_base_paise / 100 }, { name: 'visit_per_km', label: 'Added per km, in rupees', type: 'number', value: s.visit_per_km_paise / 100 }, { name: 'night_fee', label: 'Night fee, in rupees', type: 'number', value: s.night_fee_paise / 100 }, { name: 'night_start', label: 'Night starts', type: 'time', value: s.night_start.slice(0, 5) }, { name: 'night_end', label: 'Night ends', type: 'time', value: s.night_end.slice(0, 5) }]],
    ['Money rules', [{ name: 'commission', label: 'Commission, in percent', type: 'number', value: s.commission_bps / 100, hint: 'On labour, visit and night fees. Never on parts.' }, { name: 'reapproval', label: 'Ask again when the estimate rises by more than, in percent', type: 'number', value: s.reapproval_bps / 100 }]],
    ['Online payments', [{ name: 'online_payments', label: 'Customers can pay app bills online', type: 'checkbox', value: s.online_payments }, { name: 'mechanic_payout', label: 'How mechanics get their share', type: 'select', value: s.mechanic_payout, options: [['manual', 'We pay them ourselves'], ['split', 'Cashfree Easy Split']], hint: 'Payouts you make are recorded under Payments. Easy Split must be active on the Cashfree account, and each mechanic needs a vendor ID.' }]],
    ['Support and privacy', [{ name: 'helpline', label: 'Helpline number', type: 'tel', value: s.helpline, optional: true }, { name: 'location_retention_days', label: 'Delete location history after, in days', type: 'number', value: s.location_retention_days }]],
  ];
  const save = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const v = formValues(e.currentTarget), paise = (x?: string) => Math.round(Number(x) * 100);
    void run(async () => {
      await send('PATCH', 'admin/settings', {
        wave_radii_km: v.radii!.split(',').map((x) => Number(x.trim())), wave_seconds: Number(v.wave_seconds), visit_base_paise: paise(v.visit_base), visit_per_km_paise: paise(v.visit_per_km), night_fee_paise: paise(v.night_fee),
        night_start: v.night_start, night_end: v.night_end, commission_bps: paise(v.commission), reapproval_bps: paise(v.reapproval), helpline: v.helpline ?? '', online_payments: v.online_payments === 'on', mechanic_payout: v.mechanic_payout, location_retention_days: Number(v.location_retention_days),
      });
      await reload();
    }, 'Settings saved. New jobs use them at once.');
  };
  const staff = (p?: any) => ask({ title: p ? `Change ${p.name}` : 'Add a staff member', submit: 'Save', done: 'Saved', fields: [{ name: 'name', label: 'Name', value: p?.name }, { name: 'email', label: 'Email', type: 'email', value: p?.email ?? '' }, { name: 'phone', label: 'Mobile number', type: 'tel', value: p?.phone ?? '', optional: true, hint: 'Needed for alert messages about jobs.' }, { name: 'role', label: 'Role', type: 'select', value: p?.role ?? 'dispatcher', options: Object.entries(ROLES) }, { name: 'active', label: 'Can sign in', type: 'checkbox', value: p?.active ?? true }], onSubmit: async (v) => { const saved = await send('PUT', 'admin/staff', { ...v, ...(p && { id: p.id }), active: v.active === 'on' }); setLink(saved.passwordLink ? { name: v.name!, url: saved.passwordLink } : null); await reload(); } });
  return <Page title="Settings" error={error} actions={tab === 'staff' && <button className="button" onClick={() => staff()}>Add a staff member</button>}>
    <Tabs value={tab} onChange={setTab} options={[['rules', 'Rules and fees'], ['staff', 'Staff'], ['log', 'Change log']]} />
    {tab === 'rules' && s && <form onSubmit={save} className="stack"><div className="grid two">{fields.map(([title, list]) => <Card key={title} title={title}><div className="fields"><Fields fields={list} /></div></Card>)}</div><div><button className="button" disabled={busy}>Save settings</button></div></form>}
    {tab === 'staff' && link && <Card title={`Password link for ${link.name}`} className="accent"><p className="muted">Send this to {link.name} privately. Anyone with the link can choose the password. It works once, within 24 hours, and is not shown again.</p>
      <div className="row"><input className="search" readOnly aria-label="Password link" value={link.url} onFocus={(e) => e.target.select()} /><Button action={() => navigator.clipboard.writeText(link.url)} done="Link copied">Copy link</Button></div></Card>}
    {tab === 'staff' && <Table head={['Name', 'Email', 'Phone', 'Role', 'Access', '']} rows={data?.staff} empty="No staff yet.">{(p) => <tr key={p.id}><td><strong>{p.name}</strong></td><td>{p.email ?? 'Not set'}</td><td>{p.phone}</td><td>{ROLES[p.role]}</td><td><Tag tone={!p.active ? 'quiet' : p.has_password ? 'good' : 'warn'}>{!p.active ? 'Stopped' : p.has_password ? 'Can sign in' : 'No password yet'}</Tag></td><td>{p.active && p.email && <><Button kind="plain small" action={async () => setLink({ name: p.name, url: (await send('POST', `admin/staff/${p.id}/password-link`)).passwordLink })}>New password link</Button> </>}<button className="link" onClick={() => staff(p)}>Change</button></td></tr>}</Table>}
    {tab === 'log' && <Table head={['When', 'Who', 'What', 'Details']} rows={data?.log} empty="No changes yet.">{(l) => <tr key={l.id}><td>{dateTime(l.created_at)}</td><td>{l.actor}</td><td>{ACTIONS[l.action] ?? l.action}</td><td className="wrap"><small>{Object.entries(l.data ?? {}).filter(([, v]) => v !== null && typeof v !== 'object').map(([k, v]) => `${k}: ${v}`).join(', ')}</small></td></tr>}</Table>}
  </Page>;
}
