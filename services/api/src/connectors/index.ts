import { createSign, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { config } from '../config.ts';
import { cashfree, testGateway, type GatewayConnector } from './gateway.ts';

/**
 * Every outside service sits behind one of these interfaces. To connect a provider,
 * implement the interface and assign it in `connectors` at the bottom of this file.
 */
export interface Point { lat: number; lng: number }
export interface SmsConnector { send(phone: string, text: string, template: string): Promise<void> }
export interface VoiceConnector {
  /** Places an automated call that reads `text`. */
  announce(phone: string, text: string): Promise<void>;
  /** Bridges two people without showing either number. Returns false when unsupported. */
  connect(from: string, to: string): Promise<boolean>;
}
export interface PushConnector {
  send(token: string, message: { title: string; body: string; data: Record<string, string>; urgent: boolean }): Promise<void>;
}
export interface AccountsConnector { remove(uid: string): Promise<void> }
export interface MapsConnector {
  /** Road distance and time from each origin to one destination, in the same order. */
  eta(origins: Point[], destination: Point): Promise<{ distanceM: number; minutes: number }[]>;
}
export interface StorageConnector {
  put(key: string, bytes: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<Buffer>;
}

// Test versions, used until real providers are connected --------------------------

// On the live server nothing is sent and nothing about the person is written to the log.
const logSms: SmsConnector = {
  async send(phone, text, template) { console.log(config.production ? `[sms] not sent, no provider: ${template}` : `[sms] ${phone}: ${text}`); },
};
const logVoice: VoiceConnector = {
  async announce(phone, text) { console.log(config.production ? '[voice] not called, no provider' : `[voice] ${phone}: ${text}`); },
  async connect() { return false; },
};
const logPush: PushConnector = {
  async send(_token, message) { console.log(config.production ? '[push] not sent, Firebase is not connected' : `[push] ${message.title}: ${message.body}`); },
};

export function straightLineM(a: Point, b: Point): number {
  const rad = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2
    + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

/** Rough road estimate: 1.3x the straight line at 40 km/h. */
export const approximateMaps: MapsConnector = {
  async eta(origins, destination) {
    return origins.map((origin) => {
      const distanceM = Math.round(straightLineM(origin, destination) * 1.3);
      return { distanceM, minutes: Math.max(3, Math.round(distanceM / 1000 / 40 * 60)) };
    });
  },
};

const diskStorage: StorageConnector = {
  async put(key, bytes) {
    await mkdir(config.uploadDir, { recursive: true });
    await writeFile(join(config.uploadDir, key), bytes);
  },
  get: (key) => readFile(join(config.uploadDir, key)),
};

/** A private bucket in Supabase. Only this server's secret key can read it; the apps get files through our API. */
export function supabaseStorage({ url, key, bucket }: { url: string; key: string; bucket: string }): StorageConnector {
  const call = async (method: string, name: string, extra: RequestInit = {}) => {
    const response = await fetch(`${url}/storage/v1/object/${bucket}/${encodeURIComponent(name)}`, {
      method, signal: AbortSignal.timeout(20_000), ...extra,
      headers: { apikey: key, authorization: `Bearer ${key}`, ...extra.headers as Record<string, string> },
    });
    if (!response.ok) throw new Error(`storage ${method} ${response.status}`);
    return response;
  };
  return {
    async put(name, bytes, contentType) { await call('POST', name, { body: new Uint8Array(bytes), headers: { 'content-type': contentType } }); },
    get: async (name) => Buffer.from(await (await call('GET', name)).arrayBuffer()),
  };
}

// Google Maps and Firebase, active as soon as their keys are set -------------------

const googleMaps: MapsConnector = {
  async eta(origins, destination) {
    if (origins.length === 0) return [];
    const waypoint = (p: Point) => ({ waypoint: { location: { latLng: { latitude: p.lat, longitude: p.lng } } } });
    try {
      const response = await fetch('https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix', {
        method: 'POST',
        signal: AbortSignal.timeout(4000),
        headers: {
          'content-type': 'application/json',
          'x-goog-api-key': config.googleMapsKey!,
          'x-goog-fieldmask': 'originIndex,duration,distanceMeters,condition',
        },
        body: JSON.stringify({ origins: origins.map(waypoint), destinations: [waypoint(destination)], travelMode: 'DRIVE' }),
      });
      if (!response.ok) throw new Error(`maps ${response.status}`);
      const fallback = await approximateMaps.eta(origins, destination);
      for (const row of await response.json() as any[]) {
        if (row.condition === 'ROUTE_EXISTS') {
          fallback[row.originIndex ?? 0] = {
            distanceM: row.distanceMeters ?? 0,
            minutes: Math.max(1, Math.round(parseInt(row.duration) / 60)),
          };
        }
      }
      return fallback;
    } catch (error) {
      // Dispatch must continue when maps are down.
      console.error('maps failed, using approximate distance', error);
      return approximateMaps.eta(origins, destination);
    }
  },
};

type ServiceAccount = NonNullable<typeof config.serviceAccount>;
function googleAccess(serviceAccount: ServiceAccount, scope: string) {
  let token: { value: string; expires: number } | undefined;
  return async () => {
    if (token && token.expires > Date.now() + 60_000) return token.value;
    const now = Math.floor(Date.now() / 1000);
    const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const unsigned = `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode({
      iss: serviceAccount.client_email, scope,
      aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600,
    })}`;
    const signature = createSign('RSA-SHA256').update(unsigned).sign(serviceAccount.private_key, 'base64url');
    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${signature}` }),
    });
    if (!response.ok) throw new Error(`firebase token ${response.status}`);
    const body = await response.json() as { access_token: string; expires_in: number };
    token = { value: body.access_token, expires: Date.now() + body.expires_in * 1000 };
    return token.value;
  };
}

function firebasePush(serviceAccount: ServiceAccount): PushConnector {
  const accessToken = googleAccess(serviceAccount, 'https://www.googleapis.com/auth/firebase.messaging');
  return {
    async send(deviceToken, { title, body, data, urgent }) {
      const response = await fetch(`https://fcm.googleapis.com/v1/projects/${serviceAccount.project_id}/messages:send`, {
        method: 'POST',
        headers: { authorization: `Bearer ${await accessToken()}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          message: {
            token: deviceToken,
            notification: { title, body },
            data,
            android: { priority: urgent ? 'HIGH' : 'NORMAL', ttl: urgent ? '60s' : '3600s',
              notification: { channel_id: urgent ? 'job_alerts' : 'updates' } },
          },
        }),
      });
      if (!response.ok) throw new Error(`firebase ${response.status}: ${await response.text()}`);
    },
  };
}

/** Removes the person's sign-in record from Firebase when they delete their account. */
function firebaseAccounts(serviceAccount: ServiceAccount): AccountsConnector {
  const accessToken = googleAccess(serviceAccount, 'https://www.googleapis.com/auth/cloud-platform');
  return {
    async remove(uid) {
      const response = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${serviceAccount.project_id}/accounts:delete`, {
        method: 'POST', signal: AbortSignal.timeout(8000),
        headers: { authorization: `Bearer ${await accessToken()}`, 'content-type': 'application/json' }, body: JSON.stringify({ localId: uid }),
      });
      if (!response.ok) throw new Error(`firebase accounts ${response.status}`);
    },
  };
}

export const connectors: {
  sms: SmsConnector; voice: VoiceConnector; push: PushConnector; maps: MapsConnector; storage: StorageConnector;
  /** Missing until its keys are set. Then people pay the mechanic directly, as before. */
  gateway?: GatewayConnector;
  accounts?: AccountsConnector;
} = {
  sms: logSms,
  voice: logVoice,
  push: config.serviceAccount ? firebasePush(config.serviceAccount) : logPush,
  maps: config.googleMapsKey ? googleMaps : approximateMaps,
  storage: config.supabaseStorage ? supabaseStorage(config.supabaseStorage) : diskStorage,
  gateway: config.cashfree ? cashfree(config.cashfree.appId, config.cashfree.secret, config.cashfree.mode) : config.production ? undefined : testGateway(),
  accounts: config.serviceAccount && firebaseAccounts(config.serviceAccount),
};

/** People must be able to sign in, and login codes must reach real phones. */
export function assertProductionReady() {
  if (!config.production) return;
  if (config.serverless && !config.supabaseStorage) throw new Error('Photos would be lost here: set SUPABASE_URL and SUPABASE_SECRET_KEY');
  if (config.smsLogin && connectors.sms === logSms) throw new Error('SMS_LOGIN is on, but no SMS provider is connected');
  if (!config.smsLogin && !config.firebaseProjectId) throw new Error('Nobody can sign in: set FIREBASE_PROJECT_ID, or connect an SMS provider and set SMS_LOGIN=on');
}

export const newStorageKey = () => randomUUID();
