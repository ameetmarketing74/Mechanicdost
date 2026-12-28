import { assertProductionReady } from './connectors/index.ts';
import { housekeeping, tick } from './background.ts';

assertProductionReady();
let running = true;
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => { running = false; });

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
let lastHousekeeping = 0;
console.log('dispatch worker started');
while (running) {
  try {
    await tick();
    if (Date.now() - lastHousekeeping > 60_000) {
      lastHousekeeping = Date.now();
      await housekeeping();
    }
  } catch (error) {
    console.error('worker pass failed', error);
  }
  await sleep(1000);
}
process.exit(0);
