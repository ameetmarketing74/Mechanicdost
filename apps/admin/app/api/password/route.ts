import { API, callerHeaders } from '@/lib/session';

/** Chooses a password with a one-time link. The person is not signed in yet, so this does not go through the usual forwarder. */
export async function POST(request: Request) {
  const { token, password } = await request.json();
  const response = await fetch(`${API}/v1/auth/staff/password`, {
    method: 'POST', headers: { ...callerHeaders(request), 'content-type': 'application/json' }, body: JSON.stringify({ token, password }),
  }).catch(() => null);
  if (!response) return Response.json({ error: 'offline' }, { status: 502 });
  return Response.json(await response.json(), { status: response.status });
}
