'use client';

import { FaultArt, faultName, money, plate } from '@md/web';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { call, LinkMessage, LinkShell, useLinkLanguage } from '@/components/link-shell';

/** The owner sees the whole estimate and decides, without an app or a login. */
export default function Estimate() {
  const { token } = useParams<{ token: string }>();
  const { lang, t, change } = useLinkLanguage();
  const [e, setEstimate] = useState<any>(), [problem, setProblem] = useState(''), [busy, setBusy] = useState(false), [asking, setAsking] = useState(false);
  const load = () => call(`estimates/${token}`).then(setEstimate, (error) => setProblem(error.message));
  useEffect(() => { void load(); }, [token]);
  async function decide(approve: boolean) {
    setBusy(true);
    try { await call(`estimates/${token}`, { approve }); } catch (error) { if ((error as Error).message === 'offline') { setBusy(false); return setProblem('offline'); } }
    await load(); setBusy(false); setAsking(false);
  }
  if (problem && !(problem === 'offline' && e)) return <LinkShell lang={lang} change={change}><LinkMessage title={problem === 'offline' ? t('इंटरनेट नहीं है', 'No internet') : t('यह लिंक अब नहीं चलता', 'This link no longer works')} text={problem === 'offline' ? t('नेटवर्क देखें और पेज फिर खोलें।', 'Check your network and open the page again.') : t('शायद नया अनुमान आया है। ऐप में देखें।', 'There may be a newer estimate. Look in the app.')} /></LinkShell>;
  if (!e) return <LinkShell lang={lang} change={change}><p className="loading">{t('खुल रहा है', 'Loading')}</p></LinkShell>;
  const state = { approved: [t('आपने मंज़ूरी दे दी', 'You approved this'), t('मैकेनिक काम शुरू कर सकता है।', 'The mechanic can start work.'), 'good'], rejected: [t('आपने नामंज़ूर किया', 'You rejected this'), t('मैकेनिक नया अनुमान भेज सकता है।', 'The mechanic can send a new one.'), 'bad'], replaced: [t('यह अनुमान बदल गया है', 'This estimate has been replaced'), t('नया अनुमान ऐप में देखें।', 'See the newest one in the app.'), 'warn'] }[e.status as string];
  return <LinkShell lang={lang} change={change} bottom={e.status === 'sent' && (asking
    ? <><p>{t('अनुमान नामंज़ूर करें?', 'Reject this estimate?')}</p><div className="pair-buttons"><button className="btn plain" onClick={() => setAsking(false)}>{t('वापस', 'Go back')}</button><button className="btn sos" disabled={busy} onClick={() => decide(false)}>{t('नामंज़ूर करें', 'Reject')}</button></div></>
    : <div className="pair-buttons"><button className="btn plain" disabled={busy} onClick={() => setAsking(true)}>{t('नामंज़ूर', 'Reject')}</button><button className="btn grow" disabled={busy} onClick={() => decide(true)}>{t(`${money(e.total_paise)} मंज़ूर`, `Approve ${money(e.total_paise)}`)}</button></div>)}>
    {state && <div className={`banner ${state[2]}`} role="status"><b>{state[0]}</b>{state[1]}</div>}
    <div className="link-truck"><FaultArt fault={e.fault} size={64} /><div><h1>{plate(e.registration)}</h1><p>{faultName(e.fault, lang)}{e.landmark && `, ${e.landmark}`}</p></div></div>
    <p className="link-lead">{t(`${e.mechanic_name} ने ट्रक देखकर यह खर्च बताया है।`, `${e.mechanic_name} checked the truck and sent this estimate.`)}{e.rating_avg > 0 && ` ★ ${Number(e.rating_avg).toFixed(1)}`}</p>
    <dl className="link-bill"><div><dt>{t('मज़दूरी', 'Labour')}</dt><dd>{money(e.labour_paise)}</dd></div>{e.parts.map((p: any) => <div key={p.name}><dt>{p.name}{p.quantity > 1 && ` × ${p.quantity}`}</dt><dd>{money(p.unit_paise * p.quantity)}</dd></div>)}<div><dt>{t('आने का खर्च', 'Visit fee')}</dt><dd>{money(e.visit_paise)}</dd></div>{e.night_paise > 0 && <div><dt>{t('रात का खर्च', 'Night fee')}</dt><dd>{money(e.night_paise)}</dd></div>}<div className="total"><dt>{t('कुल', 'Total')}</dt><dd>{money(e.total_paise)}</dd></div></dl>
    {e.note && <blockquote>{e.note}</blockquote>}
    <p className="muted">{t(`शुरुआती अंदाज़ा ${money(e.range_min_paise)} से ${money(e.range_max_paise)} था, पार्ट्स अलग।`, `The first range was ${money(e.range_min_paise)} to ${money(e.range_max_paise)}, plus parts.`)}</p>
    {problem && <p className="error" role="alert">{t('इंटरनेट नहीं है। फिर कोशिश करें।', 'No internet. Try again.')}</p>}
  </LinkShell>;
}
