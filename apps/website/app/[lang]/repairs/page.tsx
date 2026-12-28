import type { Lang } from '@md/web';
import type { Metadata } from 'next';
import { FaultGrid, HelpButtons, PageTop, pick } from '@/components/site';
import { pageMeta } from '@/lib/site';

type Props = { params: Promise<{ lang: Lang }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await params, t = pick(lang);
  return pageMeta(lang, '/repairs', t('हाईवे पर ट्रक की मरम्मत | MechanicDost', 'Truck repairs on the highway | MechanicDost'), t('टायर, इंजन, बैटरी, ब्रेक, क्लच, बिजली और गर्म इंजन: अभी क्या करें और मैकेनिक क्या करेगा।', 'Tyre, engine, battery, brake, clutch, electrical and overheating: what to do now and what the mechanic does.'));
}
export default async function Repairs({ params }: Props) {
  const { lang } = await params, t = pick(lang);
  return <><PageTop lang={lang} title={t('हाईवे पर ट्रक की मरम्मत', 'Truck repairs on the highway')} intro={t('खराबी चुनें। मैकेनिक के आने तक क्या करें, यह जानें।', 'Choose the fault and see what to do until the mechanic arrives.')}><HelpButtons lang={lang} /></PageTop><section className="wrap band"><FaultGrid lang={lang} /></section></>;
}
