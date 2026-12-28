'use client';

import { day, money } from '@md/web';
import Link from 'next/link';
import { Bars } from '@/components/bars';
import { Card, Page } from '@/components/ui';
import { useApi } from '@/lib/api';

const minutes = (v: number | null) => (v === null ? '–' : `${Math.round(v)} min`);

export default function Dashboard() {
  const { data, error } = useApi('admin/dashboard', 30);
  if (!data) return <Page title="Dashboard" error={error}><p className="empty">Loading</p></Page>;
  const { now, times, daily } = data;
  const missed = times.jobs ? Math.round((times.no_supply / times.jobs) * 100) : 0;
  return <Page title="Dashboard" error={error} actions={<Link className="button" href="/jobs/new">New job for a caller</Link>}>
    <div className="stats">
      <Link href="/live" className={`stat ${now.waiting > 0 ? 'hot' : ''}`}><b>{now.waiting}</b>waiting for a mechanic</Link>
      <Link href="/live" className="stat"><b>{now.travelling}</b>mechanics on the way</Link>
      <Link href="/live" className="stat"><b>{now.repairing}</b>being repaired</Link>
      <Link href="/mechanics" className="stat"><b>{now.online}</b>mechanics online</Link>
    </div>
    <div className="grid two">
      <Card title="Time to reach the truck, last 30 days">
        <div className="pair"><div><b>{minutes(times.night_minutes)}</b>at night</div><div><b>{minutes(times.day_minutes)}</b>by day</div></div>
        <p className="muted">Half of all jobs were faster than this, counted from the SOS to the mechanic's arrival.</p>
      </Card>
      <Card title="Last 30 days">
        <dl className="facts"><div><dt>SOS requests</dt><dd>{times.jobs}</dd></div><div><dt>Completed</dt><dd>{times.completed}</dd></div>
          <div><dt>No mechanic found</dt><dd className={missed > 5 ? 'bad-text' : ''}>{missed}%</dd></div><div><dt>Commission earned</dt><dd>{money(times.commission_paise)}</dd></div></dl>
      </Card>
    </div>
    <Card title="SOS requests per day"><Bars label="SOS requests per day" every={2} data={daily.map((d: any) => ({ key: d.day, label: day(d.day), value: d.jobs, note: `${day(d.day)}: ${d.jobs} requests, ${d.completed} completed` }))} /></Card>
  </Page>;
}
