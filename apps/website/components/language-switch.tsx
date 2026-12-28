'use client';

import type { Lang } from '@md/web';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

/** Goes to the same page in the other language. */
export function LanguageSwitch({ lang }: { lang: Lang }) {
  const other = lang === 'hi' ? 'en' : 'hi';
  return <Link className="lang" href={usePathname().replace(/^\/(hi|en)/, `/${other}`)} hrefLang={other} lang={other}>{other === 'hi' ? 'हिंदी' : 'English'}</Link>;
}
