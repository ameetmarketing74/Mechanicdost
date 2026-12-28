export type Lang = 'hi' | 'en';
export type Row = Record<string, any>;

/** Paise as rupees with Indian grouping. */
export const money = (paise: number | null | undefined) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: (paise ?? 0) % 100 === 0 ? 0 : 2 }).format((paise ?? 0) / 100);
export const plate = (value: string | null | undefined) =>
  /^([A-Z]{2})(\d{1,2})([A-Z]{0,3})(\d{4})$/.exec(value ?? '')?.slice(1).filter(Boolean).join(' ') ?? value ?? '';

const IST = { timeZone: 'Asia/Kolkata' } as const;
export const dateTime = (value: string | Date, lang: Lang = 'en') =>
  new Date(value).toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN', { ...IST, day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });
export const day = (value: string | Date, lang: Lang = 'en') =>
  new Date(value).toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { ...IST, day: 'numeric', month: 'short' });
export const clock = (value: string | Date) => new Date(value).toLocaleTimeString('en-IN', { ...IST, hour: 'numeric', minute: '2-digit', hour12: true });

export const FAULTS = ['tyre', 'engine', 'battery', 'brake', 'clutch', 'electrical', 'overheating', 'other'] as const;
const FAULT_NAMES: Record<string, [string, string]> = {
  tyre: ['टायर', 'Tyre'], engine: ['इंजन', 'Engine'], battery: ['बैटरी', 'Battery'], brake: ['ब्रेक', 'Brake'],
  clutch: ['क्लच', 'Clutch'], electrical: ['बिजली', 'Electrical'], overheating: ['गर्म होना', 'Overheating'], other: ['पता नहीं', 'Not sure'],
};
export const faultName = (fault: string, lang: Lang = 'en') => FAULT_NAMES[fault]?.[lang === 'hi' ? 0 : 1] ?? fault;
