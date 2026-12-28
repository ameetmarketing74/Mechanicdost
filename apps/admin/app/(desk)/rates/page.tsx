'use client';

import { FaultArt, FAULTS, faultName, money } from '@md/web';
import { Card, Page, useDialog } from '@/components/ui';
import { send, useApi } from '@/lib/api';
import { CLASSES } from '@/lib/names';
import { useMe } from '@/lib/me';

export default function Rates() {
  const { data, error, reload } = useApi<any[]>('admin/rates');
  const { role } = useMe();
  const ask = useDialog();
  const canEdit = role === 'admin' || role === 'finance';
  const edit = (fault: string, cls: string, r: any) => ask({
    title: `${faultName(fault)}, ${CLASSES[cls]}`, submit: 'Save', done: 'Rate saved', text: 'Drivers see this range before they ask for help.',
    fields: [{ name: 'min', label: 'Labour from, in rupees', type: 'number', min: 0, value: r ? r.labour_min_paise / 100 : undefined }, { name: 'max', label: 'Labour up to, in rupees', type: 'number', min: 0, value: r ? r.labour_max_paise / 100 : undefined }],
    onSubmit: async (v) => {
      if (Number(v.max) < Number(v.min)) throw new Error('The second amount must be the higher one.');
      await send('PUT', 'admin/rates', { fault, class: cls, labourMinPaise: Math.round(Number(v.min) * 100), labourMaxPaise: Math.round(Number(v.max) * 100) });
      await reload();
    },
  });
  return <Page title="Rate card" error={error}>
    <p className="muted">Labour only. Parts are charged at the billed price. The visit and night fees are in Settings.</p>
    <Card><div className="table"><table className="rates"><thead><tr><th scope="col">Fault</th>{Object.entries(CLASSES).map(([c, l]) => <th key={c} scope="col">{l}</th>)}</tr></thead><tbody>{FAULTS.map((f) => <tr key={f}><th scope="row"><span className="row tight"><FaultArt fault={f} size={34} />{faultName(f)}</span></th>
      {Object.keys(CLASSES).map((c) => { const r = data?.find((x) => x.fault === f && x.class === c); const text = r ? `${money(r.labour_min_paise)} – ${money(r.labour_max_paise)}` : 'Not set'; return <td key={c}>{canEdit ? <button className="link" onClick={() => edit(f, c, r)} aria-label={`Change ${faultName(f)}, ${CLASSES[c]}: ${text}`}>{text}</button> : text}</td>; })}</tr>)}</tbody></table></div></Card>
  </Page>;
}
