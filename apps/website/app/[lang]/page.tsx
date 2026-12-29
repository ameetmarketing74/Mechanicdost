import type { Lang } from '@md/web';
import { Truck } from '@md/web';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { FaultGrid, HelpButtons, JsonLd, pick, Questions } from '@/components/site';
import { corridors, helpline, pageMeta, SITE } from '@/lib/site';

type Props = { params: Promise<{ lang: Lang }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await params;
  return lang === 'hi' ? pageMeta(lang, '', 'हाईवे पर ट्रक मैकेनिक, दिन हो या रात | MechanicDost', 'ट्रक खराब हो जाए तो एक बटन दबाएं। पास का जांचा हुआ मैकेनिक आएगा, खर्च पहले बताएगा और मंज़ूरी के बाद ही काम करेगा।')
    : pageMeta(lang, '', 'Truck mechanic on the highway, day or night | MechanicDost', 'Truck broken down? Press one button. A checked mechanic nearby comes to you, tells you the cost first and starts only after you approve.');
}

export default async function Home({ params }: Props) {
  const { lang } = await params, t = pick(lang);
  const [stretches, phone] = await Promise.all([corridors(), helpline()]);
  return <>
    <section className="hero"><div className="wrap hero-grid"><div className="hero-text">
      <h1>{t('ट्रक रुका? मैकेनिक आ रहा है।', 'Truck stopped? A mechanic is on the way.')}</h1>
      <p>{t('एक बटन दबाएं। पास का जांचा हुआ मैकेनिक आपके ट्रक तक आएगा, दिन हो या रात।', 'Press one button. A checked mechanic nearby comes to your truck, day or night.')}</p>
      <HelpButtons lang={lang} light /></div>
      <div className="phone hero-phone"><Image src={`/app-home-${lang}.png`} width={824} height={1784} sizes="300px" priority alt={t('MechanicDost ऐप का होम स्क्रीन: SOS बटन और खराबी के चित्र', 'MechanicDost app home screen with the SOS button and fault pictures')} /></div></div>
      <div className="hero-road"><Truck className="hero-truck" /></div>
    </section>

    <section className="wrap band"><h2>{t('क्या खराब हुआ है?', 'What has gone wrong?')}</h2><p className="lead">{t('खराबी चुनें। अभी क्या करें और कितना खर्च आ सकता है, यहां देखें।', 'Choose the fault to see what to do now and what it may cost.')}</p><FaultGrid lang={lang} /></section>

    <section className="tint"><div className="wrap band"><h2>{t('मदद कैसे मिलती है', 'How it works')}</h2><ol className="steps">{([
      ['SOS दबाएं', 'Press SOS', 'खराबी का चित्र चुनें। लोकेशन अपने आप जाती है।', 'Pick the picture of the fault. Your location is sent for you.'],
      ['मैकेनिक को आते देखें', 'See the mechanic coming', 'नाम, फोटो, रेटिंग और नक्शे पर लाइव लोकेशन।', 'Name, photo, rating and live position on the map.'],
      ['पहले खर्च, फिर काम', 'Cost first, then work', 'मज़दूरी और पार्ट्स अलग-अलग दिखते हैं। आप मानें, तभी काम शुरू।', 'Labour and parts are listed separately. Work starts only when you agree.'],
      ['ठीक हो, तब पैसे दें', 'Pay when it is fixed', 'ट्रक चालू करके देखें। फिर UPI या नकद दें और बिल पाएं।', 'Start the truck and check. Then pay by UPI or cash and get the bill.'],
    ] as const).map(([hi, en, hiText, enText]) => <li key={en}><h3>{t(hi, en)}</h3><p>{t(hiText, enText)}</p></li>)}</ol></div></section>

    <section className="wrap band split"><div><h2>{t('मैकेनिक के आने से लेकर बिल तक, सब सामने', 'Nothing hidden, from arrival to the bill')}</h2><ul className="ticks">
      <li>{t('मैकेनिक का पहचान पत्र और पता हमारी टीम जांचती है।', 'Our team checks each mechanic\'s ID and address.')}</li><li>{t('हर नए पार्ट की फोटो और दुकान का बिल मिलता है।', 'You get a photo and shop bill for every new part.')}</li>
      <li>{t('खर्च बीच में बढ़े तो आपसे दोबारा पूछा जाता है।', 'If the cost rises midway, you are asked again.')}</li><li>{t('मैकेनिक न मिले तो हमारी टीम खुद फोन करके ढूंढती है।', 'If no mechanic accepts, our team calls around for you.')}</li></ul></div>
      <div className="phones"><div className="phone"><Image src={`/app-track-${lang}.png`} width={824} height={1784} sizes="260px" alt={t('नक्शे पर मैकेनिक की लाइव लोकेशन', 'Live position of the mechanic on a map')} /></div><div className="phone"><Image src={`/app-estimate-${lang}.png`} width={824} height={1784} sizes="260px" alt={t('मज़दूरी और पार्ट्स का अनुमान, मंज़ूरी के बटन के साथ', 'Estimate with labour and parts and an approve button')} /></div></div></section>

    <section className="wrap band doors"><Link href={`/${lang}/fleets`} className="door owner"><h2>{t('ट्रक मालिक हैं?', 'Own trucks?')}</h2><p>{t('हर ट्रक की खबर, अनुमान पर मंज़ूरी और महीने का पूरा खर्च एक जगह।', 'See every truck, approve estimates and track monthly costs in one place.')}</p><b>{t('ट्रक मालिकों के लिए', 'For truck owners')}</b></Link>
      <Link href={`/${lang}/mechanics`} className="door mechanic"><h2>{t('मैकेनिक हैं?', 'Are you a mechanic?')}</h2><p>{t('पास के काम सीधे फोन पर। कमाई पहले दिखती है, पैसा सीधे आपके UPI में।', 'Get nearby jobs on your phone. See the earning first and get paid straight to your UPI.')}</p><b>{t('मैकेनिक बनें', 'Join as a mechanic')}</b></Link></section>

    {stretches.length > 0 && <section className="wrap band"><h2>{t('हम अभी यहां हैं', 'Where we work now')}</h2><ul className="stretches">{stretches.map((s) => <li key={s.slug}><Link href={`/${lang}/highways/${s.slug}`}><b>{s.highway}</b>{lang === 'hi' ? s.name_hi : s.name_en}</Link></li>)}</ul></section>}

    <Questions lang={lang} items={[
      [t('मैकेनिक कितनी देर में आता है?', 'How long does a mechanic take?'), t('यह दूरी और ट्रैफिक पर निर्भर है। मैकेनिक मिलते ही ऐप में उसका समय और लाइव लोकेशन दिखती है।', 'It depends on distance and traffic. The app shows the arrival time and live position as soon as a mechanic accepts.')],
      [t('क्या रात में भी मदद मिलती है?', 'Can I get help at night?'), t('हां, जहां रात में काम करने वाले मैकेनिक जुड़े हैं। रात का अलग खर्च पहले ही दिखाया जाता है।', 'Yes, where night mechanics have joined. The extra night fee is shown before you ask for help.')],
      [t('इंटरनेट न हो तो?', 'What if there is no internet?'), t('ऐप आपकी मांग संभालकर रखता है और नेटवर्क आते ही भेजता है। आप हेल्पलाइन पर कॉल भी कर सकते हैं।', 'The app keeps your request and sends it when the network returns. You can also call the helpline.')],
      [t('पैसे किसे देने हैं?', 'Who do I pay?'), t('काम पूरा होने के बाद बिल ऑनलाइन दें (UPI, कार्ड या नेट बैंकिंग) या मैकेनिक को नकद दें।', 'After the work is done, pay the bill online by UPI, card or net banking, or give the mechanic cash.')],
      [t('क्या मेरे मालिक खर्च मंज़ूर कर सकते हैं?', 'Can my truck owner approve the cost?'), t('हां। मालिक को ऐप में पूरा अनुमान दिखता है और वे वहीं मंज़ूरी देते हैं।', 'Yes. The owner sees the full estimate in the app and approves it there.')],
    ]} />
    <JsonLd data={{ '@type': 'Service', name: 'MechanicDost', serviceType: 'Truck breakdown repair', url: `${SITE.url}/${lang}`, provider: { '@type': 'Organization', name: SITE.company, url: SITE.url, logo: `${SITE.url}/icon.svg`, ...(phone && { contactPoint: { '@type': 'ContactPoint', telephone: phone, contactType: 'customer support', areaServed: 'IN', availableLanguage: ['hi', 'en'] } }) }, areaServed: stretches.map((s) => `${s.highway}, ${s.name_en}`) }} />
  </>;
}
