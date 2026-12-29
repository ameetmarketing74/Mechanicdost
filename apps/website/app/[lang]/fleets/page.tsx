import type { Lang } from '@md/web';
import type { Metadata } from 'next';
import Image from 'next/image';
import { LeadForm } from '@/components/lead-form';
import { PageTop, pick, Questions } from '@/components/site';
import { pageMeta } from '@/lib/site';

type Props = { params: Promise<{ lang: Lang }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await params, t = pick(lang);
  return pageMeta(lang, '/fleets', t('ट्रक मालिक और ट्रांसपोर्टर के लिए | MechanicDost', 'For truck owners and transporters | MechanicDost'), t('ट्रक रुकते ही खबर, मरम्मत पर आपकी मंज़ूरी और हर ट्रक का महीने का खर्च।', 'Know when a truck stops, approve repairs and see the monthly cost of every truck.'));
}
export default async function Fleets({ params }: Props) {
  const { lang } = await params, t = pick(lang);
  return <><PageTop lang={lang} title={t('ट्रक कहीं भी रुके, फैसला आपके हाथ में', 'Wherever your truck stops, you decide')} intro={t('ड्राइवर मदद मांगता है, आपको खबर मिलती है, और मरम्मत आपकी मंज़ूरी से होती है।', 'Your driver asks for help, you are told, and repairs go ahead with your approval.')} />
    <section className="wrap band split top"><div><h2>{t('एक ऐप में पूरा बेड़ा', 'Your whole fleet in one app')}</h2><ul className="ticks"><li>{t('ट्रक रुकते ही मोबाइल पर खबर।', 'Know as soon as a truck stops.')}</li><li>{t('सीमा तय करें। उससे ऊपर का खर्च आपसे पूछकर।', 'Set a limit. Anything above it needs your approval.')}</li><li>{t('फोटो और असली बिल के साथ हर मरम्मत का रिकॉर्ड।', 'Every repair on record, with photos and real bills.')}</li><li>{t('हर ट्रक का खर्च और रुका हुआ समय, Excel और PDF में।', 'Cost and downtime per truck, in Excel and PDF.')}</li><li>{t('भरोसे के मैकेनिक को पहले बुलाएं।', 'Your preferred mechanics are asked first.')}</li><li>{t('ई-वे बिल खत्म होने से पहले याद दिलाना।', 'Reminders before an e-way bill expires.')}</li></ul></div><LeadForm lang={lang} kind="fleet" /></section>
    <section className="tint"><div className="wrap band split"><div><h2>{t('लागत का हिसाब खुद बनता है', 'Cost records that keep themselves')}</h2><p className="lead">{t('महीने के अंत में बिल ढूंढने की ज़रूरत नहीं। हर काम अपने आप ट्रक के नाम पर जुड़ता है।', 'No hunting for bills at the end of the month. Every job is added to the right truck.')}</p></div><div className="phones"><div className="phone"><Image src={`/app-owner-${lang}.png`} width={824} height={1784} sizes="260px" alt={t('मालिक का होम स्क्रीन', 'Owner home screen')} /></div><div className="phone"><Image src={`/app-costs-${lang}.png`} width={824} height={1784} sizes="260px" alt={t('ट्रक के हिसाब से महीने का खर्च', 'Monthly cost by truck')} /></div></div></div></section>
    <Questions lang={lang} items={[[t('क्या मुझे ऐप रखना ज़रूरी है?', 'Do I need the app?'), t('हां, खर्च मंज़ूर करने और अपने ट्रक देखने के लिए। ड्राइवर का भेजा बिल बिना ऐप के भी खुलता है।', 'Yes, to approve costs and see your trucks. A bill that a driver sends you opens without the app.')], [t('मैं ट्रक से दूर हूं। मैकेनिक कैसे बुलाऊं?', 'I am far from the truck. How do I call a mechanic?'), t('ऐप में ट्रक चुनें और नक्शे पर पिन ट्रक की जगह रखें।', 'Choose the truck in the app and place the pin where the truck is.')]]} /></>;
}
