import type { Lang } from '@md/web';
import type { Metadata } from 'next';
import Link from 'next/link';
import { HelpButtons, PageTop, pick } from '@/components/site';
import { corridors, pageMeta } from '@/lib/site';

type Props = { params: Promise<{ lang: Lang }> };
export const revalidate = 300;
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await params, t = pick(lang);
  return pageMeta(lang, '/highways', t('किन हाईवे पर मैकेनिक मिलता है | MechanicDost', 'Highways we cover | MechanicDost'), t('वे हाईवे जहां MechanicDost के मैकेनिक ट्रक ठीक करने आते हैं।', 'The highway stretches where MechanicDost mechanics come to your truck.'));
}
export default async function Highways({ params }: Props) {
  const { lang } = await params, t = pick(lang), list = await corridors();
  return <><PageTop lang={lang} title={t('किन हाईवे पर मदद मिलती है', 'Highways we cover')} intro={t('हम एक-एक हाईवे पर मैकेनिक जोड़ रहे हैं। आपका रास्ता यहां न हो तो भी SOS भेजें, हमारी टीम कोशिश करेगी।', 'We add mechanics one highway at a time. If yours is not here, send an SOS anyway and our team will try.')}><HelpButtons lang={lang} /></PageTop>
    <section className="wrap band">{list.length ? <ul className="stretches big">{list.map((s) => <li key={s.slug}><Link href={`/${lang}/highways/${s.slug}`}><b>{s.highway}</b>{lang === 'hi' ? s.name_hi : s.name_en}</Link></li>)}</ul> : <p>{t('पहला हाईवे जल्द शुरू हो रहा है।', 'Our first highway opens soon.')}</p>}</section></>;
}
