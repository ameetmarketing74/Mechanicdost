'use client';

import { clock, FaultArt, faultName, plate } from '@md/web';
import { JobMap } from '@md/web/map';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { call, LinkMessage, LinkShell, useLinkLanguage } from '@/components/link-shell';

const STEPS: [string[], string, string][] = [
  [['matching', 'no_supply'], 'मैकेनिक खोज रहे हैं', 'Finding a mechanic'], [['accepted', 'en_route'], 'मैकेनिक रास्ते में', 'Mechanic on the way'],
  [['arrived', 'estimate_sent', 'estimate_approved'], 'खराबी की जांच', 'Checking the fault'], [['repairing', 'work_done'], 'मरम्मत जारी', 'Repair in progress'], [['completed', 'paid', 'closed'], 'ट्रक ठीक हो गया', 'Truck repaired'],
];

/** Live status for family or the office, from the link the driver shares. */
export default function Track() {
  const { token } = useParams<{ token: string }>();
  const { lang, t, change } = useLinkLanguage();
  const [job, setJob] = useState<any>(), [problem, setProblem] = useState('');
  useEffect(() => {
    const load = () => call(`share/${token}`).then((j) => { setJob(j); setProblem(''); }, (error) => setProblem(error.message));
    void load();
    const timer = setInterval(() => { if (!document.hidden) void load(); }, 15_000);
    return () => clearInterval(timer);
  }, [token]);
  if (problem && problem !== 'offline') return <LinkShell lang={lang} change={change}><LinkMessage title={t('यह लिंक अब नहीं चलता', 'This link no longer works')} text={t('काम खत्म होने के एक दिन बाद लिंक बंद हो जाता है।', 'Links stop working one day after the job ends.')} /></LinkShell>;
  if (!job) return <LinkShell lang={lang} change={change}><p className="loading">{problem ? t('इंटरनेट नहीं है', 'No internet') : t('खुल रहा है', 'Loading')}</p></LinkShell>;
  const step = STEPS.findIndex(([s]) => s.includes(job.status));
  const ended = job.status === 'cancelled' || job.status === 'tow_required';
  const left = job.accepted_at && step === 1 ? job.eta_minutes - Math.floor((Date.now() - new Date(job.accepted_at).getTime()) / 60_000) : null;
  return <LinkShell lang={lang} change={change}>
    <JobMap height={300} follow markers={[{ id: 'truck', lat: job.lat, lng: job.lng, kind: 'truck', label: plate(job.registration) }, ...(job.mechanic_lat ? [{ id: 'mechanic', lat: job.mechanic_lat, lng: job.mechanic_lng, kind: 'mechanic' as const, label: job.mechanic_name }] : [])]} />
    <div className="link-truck"><FaultArt fault={job.fault} size={64} /><div><h1>{plate(job.registration)}</h1><p>{faultName(job.fault, lang)}{job.landmark && `, ${job.landmark}`}</p></div></div>
    {left !== null && <div className="banner good"><b>{left > 0 ? t(`लगभग ${left} मिनट`, `About ${left} minutes`) : t('मैकेनिक को देरी हो रही है', 'The mechanic is running late')}</b>{t(`${job.mechanic_name} ट्रक की ओर आ रहे हैं।`, `${job.mechanic_name} is coming to the truck.`)}</div>}
    {ended ? <div className="banner warn"><b>{job.status === 'cancelled' ? t('मांग रद्द हो गई', 'Request cancelled') : t('ट्रक को टो चाहिए', 'The truck needs a tow')}</b></div>
      : <ol className="link-steps">{STEPS.map(([, hi, en], i) => <li key={en} className={i < step || step === 4 ? 'done' : i === step ? 'current' : ''} aria-current={i === step ? 'step' : undefined}>{t(hi, en)}</li>)}</ol>}
    <p className="muted">{t(`मदद ${clock(job.created_at)} बजे मांगी गई। यह पेज खुद अपडेट होता है।`, `Help was requested at ${clock(job.created_at)}. This page updates by itself.`)}</p>
  </LinkShell>;
}
