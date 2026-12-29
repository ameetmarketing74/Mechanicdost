'use client';

import { clock } from '@md/web';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useApi } from '@/lib/api';

/** A short tone for someone who has the CRM open behind another window. Browsers allow it after the first click on the page. */
function beep() {
  try {
    const audio = new AudioContext(), tone = audio.createOscillator(), volume = audio.createGain();
    tone.frequency.value = 880; volume.gain.value = 0.15;
    tone.connect(volume).connect(audio.destination);
    tone.start(); tone.stop(audio.currentTime + 0.6); tone.onended = () => void audio.close();
  } catch { /* no sound on this computer */ }
}

/** Emergencies, trucks without a mechanic and reports from the last day, on every page until this person has seen them. */
export function DeskAlerts({ me }: { me: string }) {
  const key = `alerts-seen-${me}`;
  const [seen, setSeen] = useState<number | null>(null);
  const { data } = useApi<{ id: number; reason: string; number: number; job_id: string | null; created_at: string }[]>('admin/alerts', 10, true);
  const rung = useRef(0);
  useEffect(() => setSeen(Number(localStorage.getItem(key) ?? 0)), [key]);
  const rows = seen === null ? [] : (data ?? []).filter((a) => a.id > seen), newest = rows[0]?.id ?? 0;
  useEffect(() => { if (newest > rung.current) { rung.current = newest; beep(); } }, [newest]);
  if (rows.length === 0) return null;
  return <section className="card accent" role="alert"><div className="card-head"><h2>{rows.length === 1 ? 'New alert' : `${rows.length} new alerts`}</h2>
    <button className="button" onClick={() => { localStorage.setItem(key, String(newest)); setSeen(newest); }}>I have seen {rows.length === 1 ? 'it' : 'them'}</button></div>
    <ul className="messages">{rows.slice(0, 8).map((a) => <li key={a.id}><time>{clock(a.created_at)}</time> {a.job_id ? <Link href={`/jobs/${a.job_id}`}>Job {a.number}</Link> : `Job ${a.number}`}: <strong>{a.reason[0]!.toUpperCase() + a.reason.slice(1).replaceAll('_', ' ')}</strong></li>)}</ul>
    {rows.length > 8 && <p className="muted">And {rows.length - 8} more. Look at the live board.</p>}</section>;
}
