'use client';

import { useState } from 'react';
import { Card, useDialog } from '@/components/ui';
import { send } from '@/lib/api';
import { useMe } from '@/lib/me';

/** People sign in to the apps with Google and type their own number. These two actions help when that number is already in use. */
export function useSignInHelp(reload: () => Promise<unknown>) {
  const [code, setCode] = useState<{ name: string; phone: string; code: string } | null>(null);
  const { role } = useMe();
  const ask = useDialog();
  const joined = (p: any) => p.google || p.phone_checked;
  const newCode = (p: any) => ask({
    title: `Make a sign-in code for ${p.name ?? p.phone}?`, submit: 'Make the code', danger: joined(p), fields: [],
    text: joined(p) ? `This account is in use${p.email ? ` with ${p.email}` : ''}. The code moves it to another Google account and signs the old one out. Call ${p.phone} first and make sure it is really them.`
      : `We already know ${p.phone}, so the app asks for this code. Call that number and give the code only to the person who answers.`,
    onSubmit: async () => { const { code: made } = await send('POST', `admin/users/${p.id}/join-code`); setCode({ name: p.name ?? p.phone, phone: p.phone, code: made }); },
  });
  const freePhone = (p: any) => ask({
    title: `Take ${p.phone} off this account?`, submit: 'Remove the number', danger: true, done: 'Number removed',
    text: `${p.name ?? 'This person'} typed this number and nobody has checked it. Use this when the number belongs to somebody else. The app then asks them for a new one.`,
    fields: [{ name: 'reason', label: 'Reason, kept in the change log' }], onSubmit: (v) => send('POST', `admin/users/${p.id}/free-phone`, v).then(reload),
  });
  return {
    /** Shown once, above the list. */
    card: code && <Card title={`Sign-in code for ${code.name}`} className="accent"><p className="muted">In the app they continue with Google, enter {code.phone} and then this code. It works once, for 30 days, and is not shown again.</p><p><strong className="big-code">{code.code}</strong></p></Card>,
    actions: (p: any) => <>
      {p.phone && (role === 'admin' || (role === 'dispatcher' && !joined(p))) && <button className="link" onClick={() => newCode(p)}>Sign-in code</button>}
      {p.phone && role === 'admin' && p.google && <button className="link" onClick={() => freePhone(p)}>Wrong number</button>}
    </>,
  };
}

/** The number and how sure we are of it. */
export const PhoneCell = ({ person: p }: { person: any }) => <>{p.phone ? <a href={`tel:${p.phone}`}>{p.phone}</a> : 'No number yet'}
  {p.google ? <small className="block">{p.phone_checked ? '' : 'Number not checked. '}{p.email}</small> : !p.phone_checked && <small className="block">Has not opened the app</small>}</>;
