import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import Fastify from 'fastify';
import { ZodError } from 'zod';
import { config } from './config.ts';
import { pool } from './db.ts';
import { AppError } from './errors.ts';
import { accountRoutes } from './routes/account.ts';
import { backgroundRoutes } from './routes/background.ts';
import { adminRoutes } from './routes/admin.ts';
import { fleetRoutes } from './routes/fleet.ts';
import { jobRoutes } from './routes/jobs.ts';
import { mechanicRoutes } from './routes/mechanic.ts';
import { publicRoutes } from './routes/public.ts';
import { paymentRoutes } from './routes/payments.ts';
import { recordRoutes } from './routes/records.ts';
import { truckRoutes } from './routes/trucks.ts';

export async function buildApp() {
  // trustProxy: the API runs behind one load balancer, so the client address is the last hop it adds.
  const app = Fastify({ logger: config.production, trustProxy: config.production ? (_address: string, hop: number) => hop < 1 : false });
  await app.register(cors, { origin: config.corsOrigins, methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] });
  // Indian mobile networks put many phones behind one address, so signed-in people are counted by session.
  await app.register(rateLimit, { max: 600, timeWindow: '1 minute', keyGenerator: (r) => r.headers.authorization ?? r.ip });
  app.setErrorHandler((error: any, _request, reply) => {
    if (error instanceof AppError) return reply.code(error.status).send({ error: error.code });
    if (error instanceof ZodError) {
      return reply.code(400).send({ error: 'invalid_input', fields: error.issues.map((i) => i.path.join('.')) });
    }
    if (error.statusCode && error.statusCode < 500) return reply.code(error.statusCode).send({ error: error.statusCode === 429 ? 'too_many_requests' : 'bad_request' });
    console.error(error);
    return reply.code(500).send({ error: 'server_error' });
  });
  app.get('/health', async () => { await pool.query('select 1'); return { ok: true }; });
  await app.register(async (v1) => {
    for (const routes of [accountRoutes, jobRoutes, fleetRoutes, mechanicRoutes, truckRoutes, publicRoutes, adminRoutes, recordRoutes, paymentRoutes]) await v1.register(routes);
  }, { prefix: '/v1' });
  // On an ordinary server the worker does this job by itself.
  if (config.serverless) await app.register(backgroundRoutes, { prefix: '/internal' });
  return app;
}
