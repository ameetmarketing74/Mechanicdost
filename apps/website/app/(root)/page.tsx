import { headers } from 'next/headers';
import { redirect } from 'next/navigation';

/** Hindi first, English for browsers that ask for it before Hindi. */
export default async function Root() {
  const wanted = (await headers()).get('accept-language')?.toLowerCase() ?? '';
  const hi = wanted.indexOf('hi'), en = wanted.indexOf('en');
  redirect(en >= 0 && (hi < 0 || en < hi) ? '/en' : '/hi');
}
