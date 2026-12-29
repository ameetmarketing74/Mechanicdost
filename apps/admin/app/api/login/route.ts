import { API, callerHeaders, setSession } from '@/lib/session';

export async function POST(request: Request) {
  const { email, password } = await request.json();
  const response = await fetch(`${API}/v1/auth/staff`, {
    method: 'POST', headers: { ...callerHeaders(request), 'content-type': 'application/json' }, body: JSON.stringify({ email, password }),
  }).catch(() => null);
  if (!response) return Response.json({ error: 'offline' }, { status: 502 });
  const body = await response.json();
  if (!response.ok) return Response.json(body, { status: response.status });
  await setSession(body.token);
  return Response.json({ ok: true });
}
