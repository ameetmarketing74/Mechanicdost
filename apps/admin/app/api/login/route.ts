import { API, callerHeaders, setSession } from '@/lib/session';

/** Without a code this sends one; with a code it signs in. */
export async function POST(request: Request) {
  const { phone, code } = await request.json();
  const response = await fetch(`${API}/v1/auth/${code ? 'verify' : 'otp'}`, {
    method: 'POST', headers: { ...callerHeaders(request), 'content-type': 'application/json' }, body: JSON.stringify(code ? { phone, code, app: 'admin' } : { phone }),
  }).catch(() => null);
  if (!response) return Response.json({ error: 'offline' }, { status: 502 });
  const body = await response.json();
  if (!response.ok) return Response.json(body, { status: response.status });
  if (body.token) await setSession(body.token);
  return Response.json({ ok: true });
}
