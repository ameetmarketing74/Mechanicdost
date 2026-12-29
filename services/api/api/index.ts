// The API on Vercel. Everywhere else src/server.ts starts it.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { attachDatabasePool } from '@vercel/functions';
import { buildApp } from '../src/app.ts';
import { assertProductionReady } from '../src/connectors/index.ts';
import { pool } from '../src/db.ts';

assertProductionReady();
attachDatabasePool(pool); // closes waiting connections before Vercel puts the function to sleep
const app = await buildApp();
await app.ready();

export default function handler(request: IncomingMessage, response: ServerResponse) {
  app.server.emit('request', request, response);
}
