import { createPublicKey, createVerify, type KeyObject } from 'node:crypto';

export interface GooglePerson { uid: string; email: string | null }

const KEYS = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
let keys: { byId: Map<string, KeyObject>; expires: number } | undefined;

/** Google's public keys. They change every few days, and the answer says how long it may be kept. */
async function publicKey(id: string) {
  if (!keys || keys.expires < Date.now()) {
    const response = await fetch(KEYS, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error(`google keys ${response.status}`);
    const seconds = Number(/max-age=(\d+)/.exec(response.headers.get('cache-control') ?? '')?.[1] ?? 300);
    const certificates = Object.entries(await response.json() as Record<string, string>);
    keys = { byId: new Map(certificates.map(([kid, pem]) => [kid, createPublicKey(pem)])), expires: Date.now() + seconds * 1000 };
  }
  return keys.byId.get(id);
}
export const forgetKeys = () => { keys = undefined; };

/**
 * Checks a Firebase ID token by the rules in https://firebase.google.com/docs/auth/admin/verify-id-tokens
 * Returns nothing for a token that is not valid. Throws only when Google's keys cannot be read.
 */
export async function verifyGoogle(token: string, projectId: string): Promise<GooglePerson | undefined> {
  const [head, body, signature] = token.split('.');
  if (!head || !body || !signature) return undefined;
  let header: any, claims: any;
  try { [header, claims] = [head, body].map((part) => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'))); } catch { return undefined; }
  if (header?.alg !== 'RS256' || typeof header.kid !== 'string' || !claims) return undefined;
  const key = await publicKey(header.kid);
  if (!key || !createVerify('RSA-SHA256').update(`${head}.${body}`).verify(key, signature, 'base64url')) return undefined;
  // Clocks may differ by a minute.
  const now = Date.now() / 1000, past = (time: unknown) => typeof time === 'number' && time <= now + 60;
  if (claims.aud !== projectId || claims.iss !== `https://securetoken.google.com/${projectId}`) return undefined;
  if (typeof claims.exp !== 'number' || claims.exp < now - 60 || !past(claims.iat) || !past(claims.auth_time)) return undefined;
  if (typeof claims.sub !== 'string' || claims.sub === '' || claims.sub.length > 128) return undefined;
  // Other ways to sign in may be switched on in the Firebase project later. They are not accepted here.
  if (claims.firebase?.sign_in_provider !== 'google.com') return undefined;
  return { uid: claims.sub, email: typeof claims.email === 'string' ? claims.email.toLowerCase() : null };
}
