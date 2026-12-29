import { z } from 'zod';

export const phone = z.string().transform((v) => v.replace(/[\s-]/g, '').replace(/^(\+?91|0)?(?=[6-9]\d{9}$)/, '+91'))
  .pipe(z.string().regex(/^\+91[6-9]\d{9}$/));
export const email = z.string().trim().toLowerCase().max(200).pipe(z.email());
export const id = z.uuid();
export const params = z.object({ id });
export const fault = z.enum(['engine', 'tyre', 'battery', 'clutch', 'brake', 'electrical', 'overheating', 'other']);
export const vehicleClass = z.enum(['lcv', 'icv', 'mcv', 'hcv', 'trailer']);
export const registration = z.string().transform((v) => v.toUpperCase().replace(/[^A-Z0-9]/g, ''))
  .pipe(z.string().regex(/^([A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}|\d{2}BH\d{4}[A-Z]{1,2})$/));
export const point = { lat: z.number().min(6).max(38), lng: z.number().min(68).max(98) }; // India
export const text = (max: number) => z.string().trim().min(1).max(max);
export const paise = z.number().int().min(0).max(100_000_000);

export const gstin = z.string().transform((v) => v.toUpperCase().replace(/[^A-Z0-9]/g, '')).pipe(z.string().regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/));
export const day = z.iso.date();
export const bill = z.object({
  discountPaise: paise.default(0), warrantyDays: z.number().int().min(0).max(365).default(0), gstBps: z.union([z.literal(0), z.literal(500), z.literal(1800)]).default(0),
  buyerName: text(100).optional(), buyerGstin: gstin.optional(), note: text(500).optional(),
});

export const newJob = z.object({
  clientKey: id, vehicleId: id, fault, ...point,
  accuracyM: z.number().int().min(0).max(1_000_000).optional(),
  landmark: text(200).optional(), note: text(1000).optional(),
  injury: z.boolean().default(false), safeSpot: z.boolean().optional(), loaded: z.boolean().optional(),
  hazardous: z.boolean().default(false), ewayExpiresAt: z.iso.datetime({ offset: true }).optional(),
  mockLocation: z.boolean().optional(), reworkOf: id.optional(),
});
export const newVehicle = z.object({
  registration, make: text(40), model: text(60).optional(), class: vehicleClass, bsStage: z.enum(['BS3', 'BS4', 'BS6']).optional(),
});
