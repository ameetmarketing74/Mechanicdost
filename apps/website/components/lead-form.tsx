'use client';

import type { Lang } from '@md/web';
import { useState, type FormEvent } from 'react';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

/** Interested mechanics and fleets. Each entry becomes a lead in the CRM. */
export function LeadForm({ lang, kind }: { lang: Lang; kind: 'mechanic' | 'fleet' }) {
  const t = (hi: string, en: string) => (lang === 'hi' ? hi : en);
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle'), [error, setError] = useState('');
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = Object.fromEntries([...new FormData(e.currentTarget)].filter(([, x]) => x !== '')) as Record<string, string>;
    setState('busy'); setError('');
    const response = await fetch(`${API}/v1/public/leads`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind, name: v.name, phone: v.phone, city: v.city, website: v.website, details: kind === 'mechanic' ? { skills: v.more } : { trucks: v.more } }) }).catch(() => null);
    if (response?.ok) return setState('done');
    setState('idle');
    setError(response?.status === 429 ? t('बहुत बार भेजा गया। थोड़ी देर बाद कोशिश करें।', 'Too many tries. Please wait and try again.') : response?.status === 400 ? t('नाम और 10 अंकों का मोबाइल नंबर देखें।', 'Check the name and the 10-digit mobile number.') : t('भेज नहीं पाए। फिर कोशिश करें।', 'Could not send. Please try again.'));
  }
  if (state === 'done') return <div className="form-card done" role="status"><h2>{t('धन्यवाद!', 'Thank you!')}</h2><p>{t('हमारी टीम आपको जल्द कॉल करेगी।', 'Our team will call you soon.')}</p></div>;
  return <form className="form-card" onSubmit={submit}>
    <h2>{kind === 'mechanic' ? t('अपना नंबर दें', 'Leave your number') : t('अपनी कंपनी जोड़ें', 'Add your fleet')}</h2>
    <label><span>{kind === 'mechanic' ? t('आपका या गैराज का नाम', 'Your name or garage') : t('आपका या कंपनी का नाम', 'Your name or company')}</span><input name="name" required maxLength={100} autoComplete="name" /></label>
    <label><span>{t('मोबाइल नंबर', 'Mobile number')}</span><input name="phone" type="tel" required pattern="(\+91[ \-]?)?[6-9][0-9]{9}" autoComplete="tel-national" /></label>
    <label><span>{t('शहर या हाईवे', 'City or highway')}</span><input name="city" maxLength={100} /></label>
    <label><span>{kind === 'mechanic' ? t('आप क्या ठीक करते हैं?', 'What do you repair?') : t('कितने ट्रक हैं?', 'How many trucks?')}</span><input name="more" maxLength={100} placeholder={kind === 'mechanic' ? t('टायर, इंजन, ब्रेक…', 'Tyres, engines, brakes…') : ''} /></label>
    <label className="trap" aria-hidden="true">Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
    {error && <p className="error" role="alert">{error}</p>}
    <button className="btn" disabled={state === 'busy'}>{t('मुझे कॉल करें', 'Call me back')}</button>
    <small>{t('नंबर सिर्फ आपसे बात करने के लिए।', 'We use your number only to talk to you.')}</small>
  </form>;
}
