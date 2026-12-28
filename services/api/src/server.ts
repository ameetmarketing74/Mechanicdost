import { buildApp } from './app.ts';
import { config } from './config.ts';
import { assertProductionReady } from './connectors/index.ts';

assertProductionReady();
const app = await buildApp();
await app.listen({ port: config.port, host: '0.0.0.0' });
console.log(`API listening on ${config.port}`);
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => app.close().then(() => process.exit(0)));
