import type { Lang } from '@md/web';
import type { Metadata } from 'next';
import { PageTop, pick, tel } from '@/components/site';
import { helpline, pageMeta, SITE } from '@/lib/site';

type Props = { params: Promise<{ lang: Lang }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await params, t = pick(lang);
  return pageMeta(lang, '/contact', t('संपर्क | MechanicDost', 'Contact | MechanicDost'), t('MechanicDost की हेल्पलाइन और आपातकालीन नंबर।', 'MechanicDost helpline and emergency numbers.'));
}
export default async function Contact({ params }: Props) {
  const { lang } = await params, t = pick(lang), phone = await helpline();
  return <><PageTop lang={lang} title={t('हमसे बात करें', 'Talk to us')} /><section className="wrap band"><ul className="contacts">
    {phone && <li><a href={tel(phone)}><b>{phone}</b><span>{t('ट्रक खराब है या काम में दिक्कत है', 'Your truck has broken down, or you need help with a job')}</span></a></li>}
    {SITE.email && <li><a href={`mailto:${SITE.email}`}><b>{SITE.email}</b><span>{t('बाकी सब सवाल और शिकायत', 'Other questions and complaints')}</span></a></li>}
    <li><a href="tel:112"><b>112</b><span>{t('पुलिस, आग, एम्बुलेंस', 'Police, fire, ambulance')}</span></a></li><li><a href="tel:1033"><b>1033</b><span>{t('राष्ट्रीय राजमार्ग हेल्पलाइन', 'National highway helpline')}</span></a></li></ul></section></>;
}
