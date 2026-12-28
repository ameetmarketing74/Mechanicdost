'use client';

import { dateTime } from '@md/web';
import { useState, type FormEvent } from 'react';
import { Card, Fields, formValues, Page, Table, Tabs, Tag, useAction, useDialog, type Field } from '@/components/ui';
import { send, useApi } from '@/lib/api';
import { ROLES } from '@/lib/names';

const ACTIONS: Record<string, string> = { assign: 'Assigned a mechanic', reassign: 'Changed the mechanic', approve_document: 'Approved a document', refuse_document: 'Refused a document', update_mechanic: 'Changed a mechanic', block: 'Blocked a user', unblock: 'Unblocked a user', update_rate: 'Changed a rate', settlement: 'Recorded money received', adjustment: 'Corrected a balance', resolve_dispute: 'Resolved a dispute', open_corridor: 'Showed a stretch', close_corridor: 'Hid a stretch', update_settings: 'Changed settings', update_staff: 'Changed staff access' };

export default function Settings() {
  const [tab, setTab] = useState<'rules' | 'staff' | 'log'>('rules');
  const { data, error, reload } = useApi('admin/settings');
  const { busy, run } = useAction();
  const ask = useDialog();
  const s = data?.settings;
  const fields: [string, Field[]][] = !s ? [] : [
    ['Finding a mechanic', [{ name: 'radii', label: 'Search distances in km, near to far', value: s.wave_radii_km.join(', '), hint: 'One round for each distance.' }, { name: 'wave_seconds', label: 'Seconds per round', type: 'number', value: s.wave_seconds }]],
    ['Fees', [{ name: 'visit_base', label: 'Visit fee, in rupees', type: 'number', value: s.visit_base_paise / 100 }, { name: 'visit_per_km', label: 'Added per km, in rupees', type: 'number', value: s.visit_per_km_paise / 100 }, { name: 'night_fee', label: 'Night fee, in rupees', type: 'number', value: s.night_fee_paise / 100 }, { name: 'night_start', label: 'Night starts', type: 'time', value: s.night_start.slice(0, 5) }, { name: 'night_end', label: 'Night ends', type: 'time', value: s.night_end.slice(0, 5) }]],
    ['Money rules', [{ name: 'commission', label: 'Commission, in percent', type: 'number', value: s.commission_bps / 100, hint: 'On labour, visit and night fees. Never on parts.' }, { name: 'reapproval', label: 'Ask again when the estimate rises by more than, in percent', type: 'number', value: s.reapproval_bps / 100 }]],
    ['Support and privacy', [{ name: 'helpline', label: 'Helpline number', type: 'tel', value: s.helpline, optional: true }, { name: 'location_retention_days', label: 'Delete location history after, in days', type: 'number', value: s.location_retention_days }]],
  ];
  const save = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const v = formValues(e.currentTarget), paise = (x?: string) => Math.round(Number(x) * 100);
    void run(async () => {
      await send('PATCH', 'admin/settings', {
        wave_radii_km: v.radii!.split(',').map((x) => Number(x.trim())), wave_seconds: Number(v.wave_seconds), visit_base_paise: paise(v.visit_base), visit_per_km_paise: paise(v.visit_per_km), night_fee_paise: paise(v.night_fee),
        night_start: v.night_start, night_end: v.night_end, commission_bps: paise(v.commission), reapproval_bps: paise(v.reapproval), helpline: v.helpline ?? '', location_retention_days: Number(v.location_retention_days),
      });
      await reload();
    }, 'Settings saved. New jobs use them at once.');
  };
  const staff = (p?: any) => ask({ title: p ? `Change ${p.name}` : 'Add a staff member', submit: 'Save', done: 'Saved', fields: [{ name: 'name', label: 'Name', value: p?.name }, { name: 'phone', label: 'Mobile number', type: 'tel', value: p?.phone }, { name: 'role', label: 'Role', type: 'select', value: p?.role ?? 'dispatcher', options: Object.entries(ROLES) }, { name: 'active', label: 'Can sign in', type: 'checkbox', value: p?.active ?? true }], onSubmit: (v) => send('PUT', 'admin/staff', { ...v, active: v.active === 'on' }).then(reload) });
  return <Page title="Settings" error={error} actions={tab === 'staff' && <button className="button" onClick={() => staff()}>Add a staff member</button>}>
    <Tabs value={tab} onChange={setTab} options={[['rules', 'Rules and fees'], ['staff', 'Staff'], ['log', 'Change log']]} />
    {tab === 'rules' && s && <form onSubmit={save} className="stack"><div className="grid two">{fields.map(([title, list]) => <Card key={title} title={title}><div className="fields"><Fields fields={list} /></div></Card>)}</div><div><button className="button" disabled={busy}>Save settings</button></div></form>}
    {tab === 'staff' && <Table head={['Name', 'Phone', 'Role', 'Access', '']} rows={data?.staff} empty="No staff yet.">{(p) => <tr key={p.id}><td><strong>{p.name}</strong></td><td>{p.phone}</td><td>{ROLES[p.role]}</td><td><Tag tone={p.active ? 'good' : 'quiet'}>{p.active ? 'Can sign in' : 'Stopped'}</Tag></td><td><button className="link" onClick={() => staff(p)}>Change</button></td></tr>}</Table>}
    {tab === 'log' && <Table head={['When', 'Who', 'What', 'Details']} rows={data?.log} empty="No changes yet.">{(l) => <tr key={l.id}><td>{dateTime(l.created_at)}</td><td>{l.actor}</td><td>{ACTIONS[l.action] ?? l.action}</td><td className="wrap"><small>{Object.entries(l.data ?? {}).filter(([, v]) => v !== null && typeof v !== 'object').map(([k, v]) => `${k}: ${v}`).join(', ')}</small></td></tr>}</Table>}
  </Page>;
}
