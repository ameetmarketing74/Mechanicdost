import { one, type Db, type Row } from './db.ts';
import { invalid } from './errors.ts';

export async function settings(db: Db): Promise<Row> {
  return (await one(db, 'select * from settings'))!;
}

export function isNight(at: Date, start: string, end: string): boolean {
  const now = at.toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour12: false });
  return start <= end ? now >= start && now < end : now >= start || now < end;
}

export const visitFee = (s: Row, distanceM: number) =>
  s.visit_base_paise + Math.ceil(distanceM / 1000) * s.visit_per_km_paise;

/** The range shown before dispatch. Parts are extra and always itemised in the estimate. */
export async function quote(db: Db, fault: string, vehicleClass: string, at = new Date()) {
  const s = await settings(db);
  const rate = await one(db, 'select * from rate_cards where fault = $1 and class = $2', [fault, vehicleClass]);
  if (!rate) throw invalid('no_rate');
  const night = isNight(at, s.night_start, s.night_end);
  const nightFee = night ? s.night_fee_paise : 0;
  const [near, , far] = s.wave_radii_km;
  return {
    night,
    labourMin: rate.labour_min_paise, labourMax: rate.labour_max_paise,
    visitBase: s.visit_base_paise, visitPerKm: s.visit_per_km_paise, nightFee,
    min: rate.labour_min_paise + s.visit_base_paise + nightFee,
    // Upper bound uses the second wave's radius, which covers most dispatches.
    max: rate.labour_max_paise + visitFee(s, (s.wave_radii_km[1] ?? far ?? near) * 1000) + nightFee,
  };
}
