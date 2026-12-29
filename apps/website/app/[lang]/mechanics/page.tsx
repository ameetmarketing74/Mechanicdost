import type { Lang } from '@md/web';
import type { Metadata } from 'next';
import Image from 'next/image';
import { LeadForm } from '@/components/lead-form';
import { PageTop, pick, Questions } from '@/components/site';
import { pageMeta } from '@/lib/site';

type Props = { params: Promise<{ lang: Lang }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await params, t = pick(lang);
  return pageMeta(lang, '/mechanics', t('ट्रक मैकेनिक के लिए काम | MechanicDost Partner', 'Jobs for truck mechanics | MechanicDost Partner'), t('हाईवे के काम सीधे फोन पर। कमाई पहले देखें, पैसा सीधे अपने UPI में पाएं।', 'Highway jobs on your phone. See the earning first and get paid straight to your UPI.'));
}
export default async function Mechanics({ params }: Props) {
  const { lang } = await params, t = pick(lang);
  return <><PageTop lang={lang} title={t('ग्राहक ढूंढना छोड़ें। काम फोन पर आएगा।', 'Stop looking for customers. Jobs come to your phone.')} intro={t('पास में ट्रक खराब होते ही आपका फोन बजेगा।', 'Your phone rings when a truck breaks down nearby.')} />
    <section className="wrap band split top"><div><h2>{t('आपको क्या मिलता है', 'What you get')}</h2><ul className="ticks"><li>{t('काम लेने से पहले खराबी, दूरी और कमाई दिखती है।', 'You see the fault, distance and earning before you accept.')}</li><li>{t('ग्राहक ऑनलाइन या नकद देता है, और हर रुपये का हिसाब ऐप में दिखता है।', 'Customers pay online or in cash, and the app shows every rupee you are owed.')}</li><li>{t('रात के काम और आने का खर्च अलग से जुड़ता है।', 'Night and visit fees are added for you.')}</li><li>{t('पार्ट्स पर कोई कमीशन नहीं।', 'No commission on parts.')}</li><li>{t('कब और कितनी दूर काम करना है, आप तय करते हैं।', 'You choose your hours and how far you go.')}</li></ul>
      <h2>{t('क्या चाहिए', 'What you need')}</h2><ul className="ticks"><li>{t('Android फोन', 'An Android phone')}</li><li>{t('एक फोटो पहचान पत्र और पते का सबूत', 'One photo ID and an address proof')}</li><li>{t('अपने औज़ार और ट्रक तक जाने की गाड़ी', 'Your own tools and a way to reach the truck')}</li></ul></div><LeadForm lang={lang} kind="mechanic" /></section>
    <section className="tint"><div className="wrap band split"><div className="phones"><div className="phone"><Image src={`/app-alert-${lang}.png`} width={824} height={1784} sizes="260px" alt={t('नए काम की सूचना: दूरी, समय और कमाई', 'New job alert with distance, time and earning')} /></div><div className="phone"><Image src={`/app-earnings-${lang}.png`} width={824} height={1784} sizes="260px" alt={t('हफ्ते की कमाई', 'Weekly earnings')} /></div></div>
      <div><h2>{t('शुरू कैसे करें', 'How to start')}</h2><ol className="steps one"><li><h3>{t('नंबर दें', 'Leave your number')}</h3><p>{t('हमारी टीम कॉल करके सब समझाती है।', 'Our team calls and explains everything.')}</p></li><li><h3>{t('दस्तावेज़ डालें', 'Add your documents')}</h3><p>{t('ऐप में फोटो खींचें। जांच के बाद संदेश आएगा।', 'Take photos in the app. We message you after the check.')}</p></li><li><h3>{t('ऑनलाइन जाएं', 'Go online')}</h3><p>{t('एक बटन दबाएं और पास के काम पाएं।', 'Press one button to get nearby jobs.')}</p></li></ol></div></div></section>
    <Questions lang={lang} items={[[t('कमीशन कितना है?', 'How much is the commission?'), t('मज़दूरी, आने के खर्च और रात के खर्च पर लगता है, पार्ट्स पर नहीं। ऐप में हर काम की कमाई कमीशन काटकर दिखती है।', 'It applies to labour, visit and night fees, never to parts. The app shows each earning after commission.')], [t('क्या जुड़ने की फीस है?', 'Is there a joining fee?'), t('नहीं। कोई पैसे मांगे तो हेल्पलाइन पर बताएं।', 'No. If anyone asks for money, tell our helpline.')]]} /></>;
}
