'use client';

import { HighwayScene, Logo } from '@md/web';
import { useState, type FormEvent } from 'react';
import { formValues } from '@/components/ui';
import { send } from '@/lib/api';

export default function Login() {
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setError('');
    try { await send('POST', 'login', formValues(e.currentTarget)); location.href = '/'; } catch (err) { setError((err as Error).message); setBusy(false); }
  }
  return <main className="login"><div className="login-art"><HighwayScene /></div><form onSubmit={submit}>
    <Logo size={44} /><h1>Staff sign in</h1>
    <label className="field"><span>Email</span><input name="email" type="email" autoFocus autoComplete="username" required /></label>
    <label className="field"><span>Password</span><input name="password" type="password" autoComplete="current-password" required /></label>
    {error && <p className="notice bad" role="alert">{error}</p>}
    <button className="button" disabled={busy}>Sign in</button>
    <p className="muted">Forgot your password? Ask an admin for a new password link.</p>
  </form></main>;
}
