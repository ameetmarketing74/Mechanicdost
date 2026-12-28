'use client';

import { HighwayScene, Logo } from '@md/web';
import { useState, type FormEvent } from 'react';
import { send } from '@/lib/api';

export default function Login() {
  const [phone, setPhone] = useState(''), [code, setCode] = useState(''), [sent, setSent] = useState(false), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      await send('POST', 'login', sent ? { phone, code } : { phone });
      if (sent) location.href = '/'; else setSent(true);
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }
  return <main className="login"><div className="login-art"><HighwayScene /></div><form onSubmit={submit}>
    <Logo size={44} /><h1>{sent ? 'Enter the code' : 'Staff sign in'}</h1>
    <p className="muted">{sent ? <>We sent a 6-digit code to +91 {phone}. <button type="button" className="link" onClick={() => { setSent(false); setCode(''); }}>Change number</button></> : 'Use the mobile number your admin added.'}</p>
    {sent ? <label className="field" key="code"><span>Code</span><input className="big" autoFocus inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value)} /></label>
      : <label className="field" key="phone"><span>Mobile number</span><input className="big" autoFocus type="tel" autoComplete="tel-national" pattern="[6-9][0-9]{9}" maxLength={10} required value={phone} onChange={(e) => setPhone(e.target.value)} /></label>}
    {error && <p className="notice bad" role="alert">{error}</p>}
    <button className="button" disabled={busy}>{sent ? 'Sign in' : 'Send code'}</button>
  </form></main>;
}
