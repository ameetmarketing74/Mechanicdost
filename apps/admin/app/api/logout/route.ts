import { cookies } from 'next/headers';
import { API, COOKIE, sessionToken } from '@/lib/session';

export async function POST() {
  const token = await sessionToken();
  if (token) await fetch(`${API}/v1/auth/logout`, { method: 'POST', headers: { authorization: `Bearer ${token}` } }).catch(() => null);
  (await cookies()).delete(COOKIE);
  return Response.json({ ok: true });
}
