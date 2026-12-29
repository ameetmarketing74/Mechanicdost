'use client';

import { clock, dateTime, FaultArt, faultName, money, plate } from '@md/web';
import { JobMap } from '@md/web/map';
import { useParams } from 'next/navigation';
import { Button, Card, MediaList, Page, Table, Tag, useDialog } from '@/components/ui';
import { send, useApi } from '@/lib/api';
import { CLASSES, DISPUTE, EVENTS, FLAGS, MEDIA, METHOD, STATUS } from '@/lib/names';
import { useMe } from '@/lib/me';

export default function JobPage() {
  const { id } = useParams<{ id: string }>();
  const { data: job, error, reload } = useApi(`jobs/${id}`, 6);
  const { data: messages } = useApi<any[]>(`jobs/${id}/messages`, 15);
  const { role } = useMe();
  const ask = useDialog();
  const desk = role === 'admin' || role === 'dispatcher';
  const open = desk && ['matching', 'no_supply'].includes(job?.status);
  if (!job) return <Page title="Job" error={error}><p className="empty">Loading</p></Page>;
  const [label, tone] = STATUS[job.status]!;
  const act = (path: string, body?: unknown) => send('POST', path, body ?? {}).then(reload);
  const cancellable = ['matching', 'no_supply', 'accepted', 'en_route', 'arrived', 'estimate_sent'].includes(job.status);
  return <Page error={error} title={<>Job {job.number} <Tag tone={tone}>{label}</Tag></>} actions={desk && <>
    {job.status === 'no_supply' && <Button kind="plain" action={() => act(`jobs/${id}/search-again`)} done="Searching again">Search again</Button>}
    {['accepted', 'en_route'].includes(job.status) && <button className="button plain" onClick={() => ask({ title: 'Take the job back from this mechanic?', text: 'The search starts again and the customer is told.', submit: 'Find another mechanic', danger: true, done: 'Searching for another mechanic', fields: [{ name: 'reason', label: 'Reason' }], onSubmit: (v) => act(`admin/jobs/${id}/reassign`, v) })}>Change mechanic</button>}
    {cancellable && <button className="button plain danger-text" onClick={() => ask({ title: 'Cancel this job?', text: 'No visit fee is charged when staff cancel.', submit: 'Cancel job', danger: true, done: 'Job cancelled', fields: [{ name: 'reason', label: 'Reason' }], onSubmit: (v) => act(`jobs/${id}/cancel`, v) })}>Cancel job</button>}
  </>}>
    {(job.injury || job.hazardous) && <p className="notice bad"><strong>{job.injury ? 'Someone is hurt.' : ''} {job.hazardous ? 'The truck carries dangerous goods.' : ''}</strong></p>}
    <div className="grid job">
      <div className="stack">
        {open && <Assign id={id} onDone={reload} />}
        <Card title="Truck and fault"><div className="job-truck"><FaultArt fault={job.fault} size={64} /><div><strong>{plate(job.vehicle.registration)}</strong><span>{faultName(job.fault)}, {job.vehicle.make} {job.vehicle.model}</span><small>{CLASSES[job.vehicle.class]}</small></div></div>
          <dl className="facts"><div><dt>Place</dt><dd>{job.landmark ?? '–'}</dd></div><div><dt>Asked for help</dt><dd>{dateTime(job.created_at)}</dd></div><div><dt>Price range shown</dt><dd>{money(job.range_min_paise)} – {money(job.range_max_paise)}</dd></div>
            {job.eway_expires_at && <div><dt>E-way bill expires</dt><dd>{dateTime(job.eway_expires_at)}</dd></div>}<div><dt>Loaded</dt><dd>{job.loaded === null ? 'Not told' : job.loaded ? 'Yes' : 'No'}</dd></div><div><dt>Parked safely</dt><dd>{job.safe_spot === null ? 'Not told' : job.safe_spot ? 'Yes' : 'No'}</dd></div></dl>
          {job.note && <blockquote>{job.note}</blockquote>}{job.risk_flags?.length > 0 && <div className="row tight">{job.risk_flags.map((f: string) => <Tag key={f} tone="warn">{FLAGS[f] ?? f}</Tag>)}</div>}</Card>
        {job.dispute && <Card title="Dispute" actions={<Tag tone={job.dispute.status === 'open' ? 'bad' : 'good'}>{job.dispute.status === 'open' ? 'Open' : 'Resolved'}</Tag>}><p><strong>{DISPUTE[job.dispute.kind]}</strong><br />{job.dispute.description}</p>{job.dispute.resolution && <p className="muted">{job.dispute.resolution}</p>}</Card>}
        {job.invoice && <Card title={`Bill ${job.invoice.number}`} actions={<a href={job.invoice.link} target="_blank" rel="noreferrer">Open the bill</a>}><dl className="bill">
          {job.invoice.discount_paise > 0 && <div><dt>Discount</dt><dd>{money(-job.invoice.discount_paise)}</dd></div>}{job.invoice.gst_bps > 0 && <div><dt>GST included, {job.invoice.gst_bps / 100}%</dt><dd>{money(job.invoice.gst_paise)}</dd></div>}<div className="total"><dt>Total</dt><dd>{money(job.invoice.total_paise)}</dd></div></dl>
          {job.invoice.warranty_days > 0 && <p className="muted">{job.invoice.warranty_days}-day repair warranty from the mechanic.</p>}</Card>}
        {job.warranty && <p className="notice"><strong>Repair under warranty.</strong> {job.free_repair ? 'The first mechanic is back, so labour and the visit are free.' : 'If the first mechanic takes it, labour and the visit are free.'}</p>}
        {job.estimates.map((e: any) => <Card key={e.id} title={`Estimate ${e.version}`} actions={<Tag tone={e.status === 'approved' ? 'good' : e.status === 'sent' ? 'warn' : e.status === 'rejected' ? 'bad' : 'quiet'}>{{ approved: 'Approved', sent: 'Waiting', rejected: 'Rejected', replaced: 'Replaced' }[e.status as string]}</Tag>}>
          <dl className="bill"><div><dt>Labour</dt><dd>{money(e.labour_paise)}</dd></div>{e.parts.map((p: any) => <div key={p.id}><dt>{p.name}{p.quantity > 1 && ` × ${p.quantity}`} {(!p.photo_id || !p.bill_id) && <Tag tone="warn">Proof missing</Tag>}</dt><dd>{money(p.unit_paise * p.quantity)}</dd></div>)}
            <div><dt>Visit fee</dt><dd>{money(e.visit_paise)}</dd></div>{e.night_paise > 0 && <div><dt>Night fee</dt><dd>{money(e.night_paise)}</dd></div>}<div className="total"><dt>Total</dt><dd>{money(e.total_paise)}</dd></div></dl>{e.needs_owner && <p className="muted">Above the owner's limit, so only the owner can approve it.</p>}</Card>)}
        {job.media.length > 0 && <Card title="Photos and voice notes"><MediaList items={job.media} names={MEDIA} /></Card>}
        <Card title="Messages">{messages?.length ? <ul className="messages">{messages.map((m) => <li key={m.id}><strong>{m.sender}</strong> <time>{clock(m.created_at)}</time>{m.removed_at && <> <Tag tone="quiet">Hidden in the apps</Tag></>}{m.body && <p>{m.body}</p>}{m.media_id && <MediaList items={[{ id: m.media_id, content_type: m.content_type, kind: 'voice_note' }]} names={MEDIA} />}</li>)}</ul> : <p className="muted">No messages yet.</p>}</Card>
      </div>
      <div className="stack">
        <Card><JobMap height={260} markers={[{ id: 'truck', lat: job.lat, lng: job.lng, kind: 'truck', label: plate(job.vehicle.registration) }, ...(job.mechanic_position && ['accepted', 'en_route'].includes(job.status) ? [{ id: 'mechanic', lat: job.mechanic_position.lat, lng: job.mechanic_position.lng, kind: 'mechanic' as const, label: job.mechanic?.name ?? 'Mechanic' }] : [])]} /></Card>
        <Card title="People"><dl className="facts wide"><div><dt>Driver</dt><dd>{job.driver?.name ?? 'Driver'}<br /><a href={`tel:${job.driver?.phone ?? job.caller_phone}`}>{job.driver?.phone ?? job.caller_phone}</a></dd></div>
          {job.mechanic && <div><dt>Mechanic</dt><dd>{job.mechanic.name}<br /><a href={`tel:${job.mechanic.phone}`}>{job.mechanic.phone}</a></dd></div>}
          {['accepted', 'en_route'].includes(job.status) && <div><dt>Arrival code</dt><dd>{job.arrival_code}</dd></div>}
          {job.payments.map((p: any) => <div key={p.id}><dt>{p.kind === 'visit_fee' ? 'Visit fee' : 'Payment'}</dt><dd>{money(p.amount_paise)} by {METHOD[p.method]}<br /><small>{p.refunded_at ? 'Refunded to the customer' : p.method === 'online' ? 'Confirmed by Cashfree' : <>{p.payer_confirmed_at ? 'Customer confirmed' : 'Customer not confirmed'}, {p.mechanic_confirmed_at ? 'mechanic confirmed' : 'mechanic not confirmed'}</>}</small></dd></div>)}</dl></Card>
        <Card title="Timeline"><ol className="timeline">{job.events.map((e: any, i: number) => <li key={i} className={e.type === 'emergency' || e.type === 'no_supply' ? 'bad' : ''}><span>{EVENTS[e.type] ?? e.type}{e.actor && <small>{e.actor}</small>}</span><time>{dateTime(e.created_at)}</time></li>)}</ol></Card>
      </div>
    </div>
  </Page>;
}

function Assign({ id, onDone }: { id: string; onDone: () => Promise<void> }) {
  const { data, error } = useApi<any[]>(`admin/jobs/${id}/mechanics`, 20);
  return <Card title="Choose a mechanic by hand" className="accent"><p className="muted">Nearest first, by travel time, within 100 km. Call before you assign.</p>{error && <p className="notice bad">{error}</p>}
    <Table head={['Mechanic', 'Reach', 'Rating', 'State', '']} rows={data} empty="No approved mechanic with this skill within 100 km.">{(m) => <tr key={m.id}>
      <td><strong>{m.name}</strong><br /><a href={`tel:${m.phone}`}>{m.phone}</a></td><td>{m.minutes} min<br /><small>{(m.distanceM / 1000).toFixed(1)} km</small></td><td>{m.rating_avg > 0 ? m.rating_avg.toFixed(1) : 'New'}<br /><small>{m.jobs_completed} jobs</small></td>
      <td><Tag tone={m.online ? 'good' : 'quiet'}>{m.online ? 'Online' : 'Offline'}</Tag>{m.attempt && m.attempt.response !== 'pending' && <small className="block">{m.attempt.response === 'rejected' ? `Said no: ${m.attempt.reject_reason ?? 'no reason'}` : 'Did not answer'}</small>}</td>
      <td><Button action={() => send('POST', `admin/jobs/${id}/assign`, { mechanicId: m.id }).then(onDone)} done={`${m.name} has the job`}>Assign</Button></td></tr>}</Table></Card>;
}
