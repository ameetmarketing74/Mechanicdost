import type { Lang } from '@md/web';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageTop } from '@/components/site';
import { LEGAL } from '@/lib/legal';
import { LANGS, pageMeta } from '@/lib/site';

type Props = { params: Promise<{ lang: Lang; legal: string }> };
export const generateStaticParams = () => LANGS.flatMap((lang) => Object.keys(LEGAL).map((legal) => ({ lang, legal })));
export const dynamicParams = false;
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang, legal } = await params, doc = LEGAL[legal]?.[lang];
  return doc ? pageMeta(lang, `/${legal}`, `${doc.title} | MechanicDost`, doc.description) : {};
}
export default async function Legal({ params }: Props) {
  const { lang, legal } = await params, doc = LEGAL[legal]?.[lang];
  if (!doc) notFound();
  return <><PageTop lang={lang} title={doc.title} intro={doc.description} /><section className="wrap band legal">{doc.sections.map(([heading, ...text]) => <div key={heading}><h2>{heading}</h2>{text.map((p) => <p key={p}>{p}</p>)}</div>)}</section></>;
}
