import { FaultArt, FAULTS, faultName, Logo, Truck, type Lang } from '@md/web';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { helpline, SITE } from '@/lib/site';
import { LanguageSwitch } from './language-switch';

export const pick = (lang: Lang) => (hi: string, en: string) => (lang === 'hi' ? hi : en);
export const tel = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`;

export async function Header({ lang }: { lang: Lang }) {
  const t = pick(lang), phone = await helpline();
  return <header className="site-head"><div className="wrap">
    <Link href={`/${lang}`} aria-label="MechanicDost"><Logo size={36} /></Link>
    <nav aria-label={t('मुख्य', 'Main')}><Link href={`/${lang}/repairs`}>{t('खराबी', 'Repairs')}</Link><Link href={`/${lang}/highways`}>{t('हाईवे', 'Highways')}</Link><Link href={`/${lang}/fleets`}>{t('ट्रक मालिक', 'Truck owners')}</Link><Link href={`/${lang}/mechanics`}>{t('मैकेनिक बनें', 'For mechanics')}</Link></nav>
    <div className="head-end"><LanguageSwitch lang={lang} />{phone && <a className="call" href={tel(phone)}><Phone />{phone}</a>}</div>
  </div></header>;
}

export const Phone = () => <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M6.6 10.8a15 15 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1.02z" /></svg>;

export async function Footer({ lang }: { lang: Lang }) {
  const t = pick(lang), phone = await helpline();
  return <footer><div className="road"><Truck className="foot-truck" /></div><div className="wrap">
    <div className="foot-main"><div><Logo size={34} light /><p>{t('हाईवे पर ट्रक खराब हो, तो पास का जांचा हुआ मैकेनिक।', 'A checked mechanic nearby when your truck breaks down on the highway.')}</p>{phone && <a className="foot-call" href={tel(phone)}>{phone}</a>}</div>
      <nav aria-label={t('मदद', 'Help')}><strong>{t('खराबी', 'Repairs')}</strong>{FAULTS.filter((f) => f !== 'other').map((f) => <Link key={f} href={`/${lang}/repairs/${f}`}>{faultName(f, lang)}</Link>)}</nav>
      <nav aria-label={t('कंपनी', 'Company')}><strong>MechanicDost</strong><Link href={`/${lang}/highways`}>{t('हाईवे', 'Highways')}</Link><Link href={`/${lang}/mechanics`}>{t('मैकेनिक बनें', 'Join as a mechanic')}</Link><Link href={`/${lang}/fleets`}>{t('ट्रक मालिकों के लिए', 'For truck owners')}</Link><Link href={`/${lang}/contact`}>{t('संपर्क', 'Contact')}</Link></nav>
      <nav aria-label={t('नियम', 'Policies')}><strong>{t('नियम', 'Policies')}</strong><Link href={`/${lang}/privacy`}>{t('निजता नीति', 'Privacy')}</Link><Link href={`/${lang}/terms`}>{t('शर्तें', 'Terms')}</Link><Link href={`/${lang}/refunds`}>{t('रद्द और पैसे वापस', 'Cancellations and refunds')}</Link><Link href={`/${lang}/delete-account`}>{t('खाता हटाएं', 'Delete account')}</Link></nav></div>
    <p className="foot-end">© {new Date().getFullYear()} {SITE.company}. {t('चोट या आग हो तो पहले 112 पर कॉल करें। हाईवे मदद: 1033।', 'If someone is hurt or there is a fire, call 112 first. Highway help: 1033.')}</p>
  </div></footer>;
}

/** The two ways to get help. The app button appears once the store address is set. */
export async function HelpButtons({ lang, app = SITE.driverApp, light = false }: { lang: Lang; app?: string; light?: boolean }) {
  const t = pick(lang), phone = await helpline();
  return <div className="buttons">{phone && <a className="btn sos" href={tel(phone)}><Phone />{t('अभी कॉल करें', 'Call for help')}</a>}
    {app ? <a className={`btn ${light ? 'on-dark' : 'plain'}`} href={app}>{t('ऐप डाउनलोड करें', 'Get the Android app')}</a> : <span className={`soon ${light ? 'on-dark' : ''}`}>{t('Android ऐप जल्द आ रहा है', 'Android app coming soon')}</span>}</div>;
}

export const FaultGrid = ({ lang, except = '' }: { lang: Lang; except?: string }) => <ul className="faults">{FAULTS.filter((f) => f !== 'other' && f !== except).map((f) => <li key={f}><Link href={`/${lang}/repairs/${f}`}><FaultArt fault={f} size={84} /><span>{faultName(f, lang)}</span></Link></li>)}</ul>;

export function PageTop({ lang, crumbs = [], title, intro, children }: { lang: Lang; crumbs?: [string, string][]; title: string; intro?: string; children?: ReactNode }) {
  const all: [string, string][] = [[pick(lang)('होम', 'Home'), ''], ...crumbs];
  return <section className="page-top"><div className="wrap">
    {crumbs.length > 0 && <><nav className="crumbs" aria-label={pick(lang)('रास्ता', 'Breadcrumb')}>{all.map(([label, path]) => <Link key={path} href={`/${lang}${path}`}>{label}</Link>)}</nav>
      <JsonLd data={{ '@type': 'BreadcrumbList', itemListElement: [...all, [title, '']].map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, ...(i < all.length && { item: `${SITE.url}/${lang}${path}` }) })) }} /></>}
    <h1>{title}</h1>{intro && <p className="lead">{intro}</p>}{children}</div></section>;
}

export const JsonLd = ({ data }: { data: object }) => <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({ '@context': 'https://schema.org', ...data }).replace(/</g, '\\u003c') }} />;

export const Questions = ({ lang, items }: { lang: Lang; items: [string, string][] }) => <section className="wrap band"><h2>{pick(lang)('अक्सर पूछे जाने वाले सवाल', 'Common questions')}</h2>
  <div className="questions">{items.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>
  <JsonLd data={{ '@type': 'FAQPage', mainEntity: items.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }} /></section>;
