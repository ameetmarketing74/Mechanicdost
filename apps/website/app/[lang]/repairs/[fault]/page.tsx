import { FaultArt, faultName, money, type Lang } from '@md/web';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { FaultGrid, HelpButtons, JsonLd, PageTop, pick } from '@/components/site';
import { FAULT_PAGES } from '@/lib/faults';
import { LANGS, pageMeta, rates, SITE } from '@/lib/site';

type Props = { params: Promise<{ lang: Lang; fault: string }> };
export const generateStaticParams = () => LANGS.flatMap((lang) => Object.keys(FAULT_PAGES).map((fault) => ({ lang, fault })));
export const dynamicParams = false;
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang, fault } = await params, page = FAULT_PAGES[fault]?.[lang];
  return page ? pageMeta(lang, `/repairs/${fault}`, `${page.title} | MechanicDost`, page.intro) : {};
}

const CLASSES: [string, string, string][] = [['lcv', 'छोटा, 7.5 टन तक', 'Small, up to 7.5 t'], ['icv', 'मध्यम, 7.5–12 टन', 'Medium, 7.5–12 t'], ['mcv', 'बड़ा, 12–18.5 टन', 'Large, 12–18.5 t'], ['hcv', 'भारी, 18.5 टन से ऊपर', 'Heavy, above 18.5 t'], ['trailer', 'ट्रेलर', 'Trailer']];

export default async function Fault({ params }: Props) {
  const { lang, fault } = await params, t = pick(lang), page = FAULT_PAGES[fault]?.[lang];
  if (!page) notFound();
  const card = await rates(), mine = card?.rates.filter((r: any) => r.fault === fault) ?? [];
  return <><PageTop lang={lang} crumbs={[[t('खराबी', 'Repairs'), '/repairs']]} title={page.title} intro={page.intro}><HelpButtons lang={lang} /></PageTop>
    <section className="wrap band split top"><div className="now"><h2>{t('अभी क्या करें', 'What to do now')}</h2><ol>{page.now.map((x) => <li key={x}>{x}</li>)}</ol><p>{t('चोट या आग हो तो पहले 112 पर कॉल करें।', 'If someone is hurt or there is a fire, call 112 first.')}</p></div>
      <div className="fault-side"><FaultArt fault={fault} size={132} /><h2>{t('कैसे पहचानें', 'How to tell')}</h2><ul className="ticks">{page.signs.map((x) => <li key={x}>{x}</li>)}</ul></div></section>
    <section className="tint"><div className="wrap band split top"><div><h2>{t('मैकेनिक क्या करेगा', 'What the mechanic does')}</h2><ul className="ticks">{page.fix.map((x) => <li key={x}>{x}</li>)}</ul></div>
      {mine.length > 0 && <div><h2>{t('मज़दूरी का अंदाज़ा', 'Usual labour cost')}</h2><table className="price"><tbody>{CLASSES.map(([c, hi, en]) => { const r = mine.find((x: any) => x.class === c); return r && <tr key={c}><th scope="row">{t(hi, en)}</th><td>{money(r.labour_min_paise)} – {money(r.labour_max_paise)}</td></tr>; })}</tbody></table>
        <p className="muted">{t(`आने का खर्च ${money(card!.visit_base_paise)} और ${money(card!.visit_per_km_paise)} प्रति किमी अलग। पार्ट्स बिल के दाम पर। पक्की रकम जांच के बाद, आपकी मंज़ूरी से।`, `Plus a visit fee of ${money(card!.visit_base_paise)} and ${money(card!.visit_per_km_paise)} per km. Parts are charged at the billed price. You approve the final amount after the check.`)}</p></div>}</div></section>
    <section className="wrap band"><h2>{t('दूसरी खराबी', 'Other faults')}</h2><FaultGrid lang={lang} except={fault} /></section>
    <JsonLd data={{ '@type': 'Service', name: page.title, serviceType: `Truck ${faultName(fault)} repair`, description: page.intro, url: `${SITE.url}/${lang}/repairs/${fault}`, provider: { '@type': 'Organization', name: SITE.company, url: SITE.url }, areaServed: 'IN' }} />
  </>;
}
