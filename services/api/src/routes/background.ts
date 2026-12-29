import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { housekeeping, runDue } from '../background.ts';
import { one, pool } from '../db.ts';
import { forbidden } from '../errors.ts';
import { email } from '../schemas.ts';
import { seedAdmin } from '../staff.ts';

const digest = (text: string) => createHash('sha256').update(text).digest();

/** The database's own schedule makes these calls. It keeps the secret in its vault, where only our own connection can read it. */
async function fromDatabase(request: FastifyRequest) {
  const secret = (await one(pool, `select decrypted_secret as value from vault.decrypted_secrets where name = 'mechanicdost_background'`))?.value;
  const given = request.headers.authorization?.replace(/^Bearer /, '');
  if (!secret || !given || !timingSafeEqual(digest(given), digest(secret))) throw forbidden();
}

/** Stands in for src/worker.ts where nothing can run all the time. See db/vercel/schedule.sql. */
export async function backgroundRoutes(app: FastifyInstance) {
  app.addHook('preHandler', fromDatabase);
  app.post('/background', async (request) => {
    const { slow } = z.object({ slow: z.boolean().default(false) }).parse(request.body);
    await runDue();
    if (slow) await housekeeping();
    return { ok: true };
  });
  // What `npm run seed` prints on a server. Only somebody with access to the database can ask for it.
  app.post('/admin-link', async (request) => ({ link: await seedAdmin(pool, z.object({ email }).parse(request.body).email) }));
}
