import { cookies } from 'next/headers';

export const API = process.env.API_URL ?? 'http://localhost:4000';
export const COOKIE = 'md_staff';

export async function setSession(token: string) {
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production' && process.env.INSECURE_COOKIE !== '1', path: '/', maxAge: 86_400 });
}
export const sessionToken = async () => (await cookies()).get(COOKIE)?.value;

/** The API limits sign-in tries per caller, so it needs the caller's address and not this server's. */
export const callerHeaders = (request: Request): Record<string, string> => {
  const address = request.headers.get('x-forwarded-for');
  return address ? { 'x-forwarded-for': address } : {};
};
