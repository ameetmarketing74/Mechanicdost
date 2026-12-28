import type { Lang } from '@md/web';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { FaultGrid, HelpButtons, JsonLd, PageTop, pick, Questions } from '@/components/site';
import { corridors, pageMeta, SITE } from '@/lib/site';

type Props = { params: Promise<{ lang: Lang; slug: string }> };
export const revalidate = 300;
const find = async (slug: string) => (await corridors()).find((s) => s.slug === slug);
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang, slug } = await params, s = await find(slug);
  if (!s) return {};
  return lang === 'hi' ? pageMeta(lang, `/highways/${slug}`, `${s.highway} पर ट्रक मैकेनिक: ${s.name_hi} | MechanicDost`, `${s.name_hi} के बीच ${s.highway} पर ट्रक खराब हो तो टायर, इंजन, बैटरी और ब्रेक के लिए मैकेनिक बुलाएं।`)
    : pageMeta(lang, `/highways/${slug}`, `Truck mechanic on ${s.highway}, ${s.name_en} | MechanicDost`, `Truck broken down on ${s.highway} from ${s.name_en}? Get a mechanic for tyres, engine, battery and brakes at your truck.`);
}
export default async function Highway({ params }: Props) {
  const { lang, slug } = await params, t = pick(lang), s = await find(slug);
  if (!s) notFound();
  const name = lang === 'hi' ? s.name_hi : s.name_en;
  const road = s.highway.replace("-", "\u2011"); // keeps "NH-48" on one line
  return <><PageTop lang={lang} crumbs={[[t('हाईवे', 'Highways'), '/highways']]} title={t(`${road} पर ट्रक मैकेनिक: ${name}`, `Truck mechanic on ${road}, ${name}`)} intro={t('ट्रक जहां रुका है, मैकेनिक वहीं आता है। अपनी लोकेशन भेजें या पास का टोल या ढाबा बताएं।', 'The mechanic comes to where your truck stopped. Send your location, or tell us the nearest toll or dhaba.')}><HelpButtons lang={lang} />
    {s.mechanics > 0 && <p className="fact"><b>{s.mechanics}</b> {t('जांचे हुए मैकेनिक इस रास्ते के 25 किमी के अंदर', 'checked mechanics within 25 km of this stretch')}</p>}</PageTop>
    <section className="wrap band"><h2>{t('इस रास्ते पर क्या-क्या ठीक होता है', 'Repairs on this stretch')}</h2><FaultGrid lang={lang} /></section>
    <Questions lang={lang} items={[
      [t('मुझे अपनी जगह नहीं पता। क्या करूं?', 'I do not know where I am. What should I do?'), t('ऐप फोन से लोकेशन लेता है। ऐप न हो तो हेल्पलाइन पर पास का टोल, ढाबा या किलोमीटर पत्थर बताएं।', 'The app reads your location from the phone. Without the app, call the helpline and name the nearest toll, dhaba or kilometre stone.')],
      [t('ट्रक में माल भरा है। फिर भी ठीक होगा?', 'The truck is loaded. Can it still be repaired?'), t('ज़्यादातर मरम्मत माल के साथ हो जाती है। SOS भेजते समय माल की जानकारी दें।', 'Most repairs can be done with the load on. Tell us about the load when you send the SOS.')],
      [t('ठीक न हो पाए तो?', 'What if it cannot be fixed on the road?'), t('मैकेनिक साफ बता देता है और हमारी टीम टो के लिए फोन करती है।', 'The mechanic tells you plainly, and our team calls you about a tow.')],
    ]} />
    <JsonLd data={{ '@type': 'Service', name: `Truck breakdown repair, ${s.highway} ${s.name_en}`, serviceType: 'Truck breakdown repair', url: `${SITE.url}/${lang}/highways/${slug}`, areaServed: `${s.highway}, ${s.name_en}`, provider: { '@type': 'Organization', name: SITE.company, url: SITE.url } }} /></>;
}
