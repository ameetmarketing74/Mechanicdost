'use client';

import { FaultArt, faultName, plate } from '@md/web';
import { JobMap } from '@md/web/map';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Page, Tag } from '@/components/ui';
import { useApi } from '@/lib/api';
import { STATUS } from '@/lib/names';

/** Minutes since a moment, ticking every second so the desk sees time passing. */
function Since({ at }: { at: string }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const s = Math.max(0, Math.floor((now - new Date(at).getTime()) / 1000));
  return <time className={s > 600 ? 'bad-text' : ''}>{s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`}</time>;
}

export default function Live() {
  const { data, error } = useApi('admin/live', 5);
  const router = useRouter();
  const jobs: any[] = data?.jobs ?? [];
  const waiting = jobs.filter((j) => ['matching', 'no_supply'].includes(j.status)), rest = jobs.filter((j) => !waiting.includes(j));
  const row = (j: any) => <Link key={j.id} href={`/jobs/${j.id}`} className={`live-job ${j.injury || j.status === 'no_supply' ? 'urgent' : ''}`}>
    <FaultArt fault={j.fault} size={46} /><div><strong>{plate(j.registration)}</strong><span>{faultName(j.fault)}{j.landmark && `, ${j.landmark}`}</span>
      <div className="row tight"><Tag tone={STATUS[j.status]![1]}>{STATUS[j.status]![0]}{j.status === 'matching' && `, round ${j.wave}`}</Tag>{j.injury && <Tag tone="bad">Someone is hurt</Tag>}{j.hazardous && <Tag tone="bad">Dangerous goods</Tag>}{j.late && <Tag tone="bad">Late</Tag>}{j.night && <Tag>Night</Tag>}</div>
      {j.mechanic_name && <small>{j.mechanic_name}</small>}</div><Since at={j.created_at} /></Link>;
  return <Page title="Live board" error={error} actions={<Link className="button" href="/jobs/new">New job for a caller</Link>}>
    <div className="live"><div className="live-list">
      <h2>Need a mechanic <b className={waiting.length ? 'count hot' : 'count'}>{waiting.length}</b></h2>{data && waiting.length === 0 && <p className="empty small">Every truck has a mechanic.</p>}{waiting.map(row)}
      <h2>In progress <b className="count">{rest.length}</b></h2>{data && rest.length === 0 && <p className="empty small">No jobs in progress.</p>}{rest.map(row)}
    </div><div className="live-map">
      <JobMap height="100%" markers={[
        ...jobs.map((j) => ({ id: j.id, lat: j.lat, lng: j.lng, kind: 'truck' as const, label: `${plate(j.registration)}, ${STATUS[j.status]![0]}`, alert: waiting.includes(j), onClick: () => router.push(`/jobs/${j.id}`) })),
        ...(data?.mechanics ?? []).map((m: any) => ({ id: m.id, lat: m.lat, lng: m.lng, kind: m.busy ? 'busy' as const : 'mechanic' as const, label: `${m.name}, ${m.busy ? 'busy' : 'free'}` })),
      ]} />
      <p className="legend"><i style={{ background: 'var(--red)' }} />Truck <i style={{ background: 'var(--green)' }} />Free mechanic <i style={{ background: 'var(--amber)' }} />Busy mechanic</p>
    </div></div>
  </Page>;
}
