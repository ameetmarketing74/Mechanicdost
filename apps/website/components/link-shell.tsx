'use client';

import { Logo, type Lang } from '@md/web';
import { useEffect, useState, type ReactNode } from 'react';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

/** Frame and language for pages opened from a shared link. Hindi first, one tap to English. */
export function useLinkLanguage() {
  const [lang, setLang] = useState<Lang>('hi');
  useEffect(() => { try {
    // Our apps add the language the person already uses.
    const asked = new URLSearchParams(location.search).get('lang');
    if (asked === 'hi' || asked === 'en') localStorage.setItem('lang', asked);
    if (localStorage.getItem('lang') === 'en') setLang('en');
  } catch { /* storage can be off */ } }, []);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  const change = () => setLang((l) => { const next = l === 'hi' ? 'en' : 'hi'; try { localStorage.setItem('lang', next); } catch { /* storage can be off */ } return next; });
  return { lang, t: (hi: string, en: string) => (lang === 'hi' ? hi : en), change };
}

export async function call(path: string, body?: object) {
  const response = await fetch(`${API}/v1/public/${path}`, { ...(body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) }).catch(() => null);
  const data = await response?.json().catch(() => ({}));
  if (!response) throw new Error('offline');
  if (!response.ok) throw new Error(data?.error ?? 'server_error');
  return data;
}

export function LinkShell({ lang, change, children, bottom }: { lang: Lang; change: () => void; children: ReactNode; bottom?: ReactNode }) {
  return <div className="link-shell"><header><Logo size={32} /><button className="lang" onClick={change} lang={lang === 'hi' ? 'en' : 'hi'}>{lang === 'hi' ? 'English' : 'हिंदी'}</button></header><main>{children}</main>{bottom && <div className="link-bottom">{bottom}</div>}</div>;
}
export const LinkMessage = ({ title, text }: { title: string; text: string }) => <div className="link-message"><h1>{title}</h1><p>{text}</p></div>;
