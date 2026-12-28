import { pathToFileURL } from 'node:url';
import { config } from './config.ts';
import { pool, type Db } from './db.ts';

/**
 * Starting prices and corridor shapes. PLACEHOLDERS: every price must be replaced from the pilot's
 * real quotes (CRM > Rate card) and the corridor lines are simplified city-to-city paths.
 */
const LABOUR: Record<string, [number, number]> = { // rupees, for a medium truck
  engine: [800, 3000], tyre: [300, 700], battery: [300, 800], clutch: [1200, 3500],
  brake: [500, 1800], electrical: [400, 1500], overheating: [500, 1800], other: [400, 2500],
};
const CLASS_FACTOR: Record<string, number> = { lcv: 0.7, icv: 0.85, mcv: 1, hcv: 1.25, trailer: 1.4 };

const CORRIDORS = [
  ['gurugram-rewari', 'NH-48', 'Gurugram to Rewari', 'गुरुग्राम से रेवाड़ी', '77.03 28.46, 76.93 28.35, 76.80 28.21, 76.62 28.09'],
  ['rewari-kotputli', 'NH-48', 'Rewari to Kotputli', 'रेवाड़ी से कोटपूतली', '76.62 28.09, 76.38 27.98, 76.28 27.88, 76.20 27.70'],
  ['kotputli-jaipur', 'NH-48', 'Kotputli to Jaipur', 'कोटपूतली से जयपुर', '76.20 27.70, 76.10 27.45, 75.96 27.22, 75.86 26.99'],
];

export async function seedBase(db: Db) {
  for (const [fault, [min, max]] of Object.entries(LABOUR)) {
    for (const [cls, factor] of Object.entries(CLASS_FACTOR)) {
      const paise = (rupees: number) => Math.round(rupees * factor / 50) * 5000;
      await db.query('insert into rate_cards values ($1, $2, $3, $4) on conflict do nothing', [fault, cls, paise(min), paise(max)]);
    }
  }
  for (const [slug, highway, en, hi, path] of CORRIDORS) {
    await db.query(`insert into corridor_segments (slug, highway, name_en, name_hi, path) values ($1, $2, $3, $4, st_geogfromtext($5)) on conflict do nothing`,
      [slug, highway, en, hi, `LINESTRING(${path})`]);
  }
}

/** Creates the first administrator from ADMIN_PHONE. */
export async function seedAdmin(db: Db, phone: string) {
  const { rows } = await db.query(`insert into users (phone, name, language, roles) values ($1, 'Admin', 'en', '{staff}')
    on conflict (phone) do update set roles = array(select distinct r from unnest(users.roles || excluded.roles) r) returning id`, [phone]);
  await db.query(`insert into staff (user_id, role) values ($1, 'admin') on conflict (user_id) do update set role = 'admin', active = true`, [rows[0].id]);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  await seedBase(pool as unknown as Db);
  if (process.env.ADMIN_PHONE) await seedAdmin(pool as unknown as Db, process.env.ADMIN_PHONE);
  // Demo people are added once, and never to the real database.
  if (process.argv.includes('--demo') && (await pool.query('select 1 from jobs limit 1')).rowCount === 0) {
    if (config.production) throw new Error('Demo data is not allowed in production');
    const { seedDemo } = await import('./demo.ts');
    await seedDemo();
  }
  await pool.end();
  console.log('seeded');
}
