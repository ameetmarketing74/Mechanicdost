'use client';

import { HighwayScene, Logo } from '@md/web';
import { useState, type FormEvent } from 'react';
import { formValues } from '@/components/ui';
import { send } from '@/lib/api';

/** Opened from a one-time link. The token is after the #, so it stays in the browser until the form is sent. */
export default function SetPassword() {
  const [error, setError] = useState(''), [busy, setBusy] = useState(false), [done, setDone] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const { password, repeat } = formValues(e.currentTarget);
    if (password !== repeat) return setError('The two passwords are not the same.');
    setBusy(true); setError('');
    try { await send('POST', 'password', { token: location.hash.slice(1), password }); history.replaceState(null, '', location.pathname); setDone(true); } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }
  return <main className="login"><div className="login-art"><HighwayScene /></div>{done
    ? <form action="/login"><Logo size={44} /><h1>Password saved</h1><p className="muted">You can sign in with your email and new password.</p><button className="button">Go to sign in</button></form>
    : <form onSubmit={submit}><Logo size={44} /><h1>Choose your password</h1><p className="muted">Use at least 12 characters. Only you should know it.</p>
      <label className="field"><span>New password</span><input name="password" type="password" autoFocus autoComplete="new-password" minLength={12} maxLength={200} required /></label>
      <label className="field"><span>Repeat the password</span><input name="repeat" type="password" autoComplete="new-password" required /></label>
      {error && <p className="notice bad" role="alert">{error}</p>}
      <button className="button" disabled={busy}>Save password</button></form>}</main>;
}
