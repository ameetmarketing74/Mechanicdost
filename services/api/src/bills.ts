import { connectors } from './connectors/index.ts';
import { many, one, type Db, type Row } from './db.ts';
import { conflict, forbidden, invalid } from './errors.ts';
import { addEvent } from './events.ts';
import type { User } from './auth.ts';
import { customers } from './dispatch.ts';
import { recordPayment, type Viewer } from './jobs.ts';
import { notify, rupees, websiteLink } from './notify.ts';

export interface BillLine { kind: 'labour' | 'part' | 'visit' | 'night'; name?: string; quantity: number; unit_paise: number }
export interface BillInput {
  discountPaise: number; warrantyDays: number; gstBps: number;
  buyerName?: string; buyerPhone?: string; buyerGstin?: string; registration?: string; note?: string;
}
const sum = (items: BillLine[]) => items.reduce((total, i) => total + i.quantity * i.unit_paise, 0);
export const billLink = (token: string) => websiteLink(`/b/${token}`);

async function save(db: Db, mechanicId: string, prefix: string, items: BillLine[], b: BillInput, job?: { id: string; estimateId: string }): Promise<Row> {
  const subtotal = sum(items);
  if (b.discountPaise > subtotal) throw invalid('discount_too_big');
  const seller = (await one(db, 'select gstin from mechanic_profiles where user_id = $1', [mechanicId]))!;
  if (b.gstBps > 0 && !seller.gstin) throw invalid('gstin_required');
  // The sequence number is unique but not gap-free; the accountant should confirm this suits the GST series.
  return (await one(db,
    `insert into invoices (number, mechanic_id, job_id, estimate_id, items, discount_paise, total_paise, warranty_days, gst_bps, seller_gstin,
       buyer_name, buyer_phone, buyer_gstin, registration, note)
     values ($1 || to_char(now() at time zone 'Asia/Kolkata', '-YYYY-') || lpad(nextval('invoice_seq')::text, 6, '0'), $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
     on conflict (job_id) do update set items = excluded.items, estimate_id = excluded.estimate_id, discount_paise = excluded.discount_paise, total_paise = excluded.total_paise,
       warranty_days = excluded.warranty_days, gst_bps = excluded.gst_bps, seller_gstin = excluded.seller_gstin,
       buyer_name = excluded.buyer_name, buyer_gstin = excluded.buyer_gstin, note = excluded.note, issued_at = now()
     returning *`,
    [prefix, mechanicId, job?.id ?? null, job?.estimateId ?? null, JSON.stringify(items), b.discountPaise, subtotal - b.discountPaise, b.warrantyDays,
      b.gstBps, b.gstBps > 0 ? seller.gstin : null, b.buyerName ?? null, b.buyerPhone ?? null, b.buyerGstin ?? null, b.registration ?? null, b.note ?? null]))!;
}

/** The bill for an app job. Its lines are the approved estimate, so it can come out lower but never higher. */
export async function saveJobBill(db: Db, job: Row, b: BillInput): Promise<Row> {
  const e = await one(db, `select * from estimates where job_id = $1 and status = 'approved'`, [job.id]);
  if (!e) throw conflict('wrong_status');
  const parts = await many(db, 'select name, quantity, unit_paise from estimate_parts where estimate_id = $1 order by name', [e.id]);
  const about = (await one(db, `select v.registration, coalesce(f.name, d.name) as buyer from vehicles v left join fleets f on f.id = $2 left join users d on d.id = $3 where v.id = $1`,
    [job.vehicle_id, job.fleet_id, job.driver_id ?? job.created_by]))!;
  const fee = (kind: BillLine['kind'], paise: number): BillLine[] => (paise > 0 ? [{ kind, quantity: 1, unit_paise: paise }] : []);
  const items: BillLine[] = [
    { kind: 'labour', quantity: 1, unit_paise: e.labour_paise }, ...parts.map((p) => ({ kind: 'part' as const, ...p }) as unknown as BillLine),
    ...fee('visit', e.visit_paise), ...fee('night', e.night_paise)];
  return save(db, job.mechanic_id, 'MD', items, { ...b, buyerName: b.buyerName ?? about.buyer ?? undefined, registration: about.registration }, { id: job.id, estimateId: e.id });
}

export async function makeJobBill(db: Db, job: Row, viewer: Viewer, user: User, b: BillInput) {
  if (viewer !== 'mechanic') throw forbidden();
  if (!['work_done', 'completed'].includes(job.status)) throw conflict('wrong_status');
  if (await one(db, `select 1 from payments where job_id = $1 and kind = 'job'`, [job.id])) throw conflict('bill_paid');
  const first = !await one(db, 'select 1 from invoices where job_id = $1', [job.id]);
  const bill = await saveJobBill(db, job, b);
  await addEvent(db, job.id, first ? 'bill_created' : 'bill_changed', user.id, { totalPaise: bill.total_paise });
  for (const person of await customers(db, job)) {
    await notify(db, person, 'bill_ready', { jobId: job.id, number: bill.number, total: rupees(bill.total_paise), link: billLink(bill.share_token) });
  }
}

export interface OwnBill extends BillInput { items: { name: string; quantity: number; unitPaise: number; labour: boolean }[]; paid?: 'upi' | 'cash' }

/** A bill for the mechanic's own customer. The company takes no commission on it. */
export async function makeOwnBill(db: Db, mechanicId: string, b: OwnBill): Promise<Row> {
  const items: BillLine[] = b.items.map((i) => ({ kind: i.labour ? 'labour' : 'part', name: i.name, quantity: i.quantity, unit_paise: i.unitPaise }));
  if (sum(items) - b.discountPaise <= 0) throw invalid('empty_bill');
  const bill = await save(db, mechanicId, 'MB', items, b);
  if (b.paid) await db.query('update invoices set paid_method = $2, paid_at = now() where id = $1', [bill.id, b.paid]);
  return bill;
}

const BILL = `select i.*, j.number as job_number, j.fault, j.status as job_status, j.completed_at, u.name as seller_name, u.phone as seller_phone, m.garage_name, m.address, m.upi_id,
    coalesce(p.mechanic_confirmed_at, i.paid_at) as money_at, coalesce(p.method, i.paid_method) as money_method, p.payer_confirmed_at, st.online_payments, o.refund_status
  from invoices i cross join settings st join mechanic_profiles m on m.user_id = i.mechanic_id join users u on u.id = i.mechanic_id
  left join jobs j on j.id = i.job_id left join payments p on p.job_id = i.job_id and p.kind = 'job'
  left join lateral (select refund_status from online_orders where invoice_id = i.id and status = 'paid' and needs_review is null limit 1) o on true`;

/** Online payment is for app jobs, once the customer has confirmed the work and nobody has said they paid. */
const canPayOnline = (b: Row) => Boolean(connectors.gateway) && b.online_payments && b.job_id !== null && b.job_status === 'completed' && b.void_at === null && b.money_at === null && b.payer_confirmed_at === null && b.total_paise >= 100;

/** What anyone holding the bill may see. Phone numbers appear only on a mechanic's own bills. */
function view(b: Row) {
  const paid = b.money_at !== null || (b.job_id !== null && ['paid', 'closed'].includes(b.job_status));
  const from = b.job_id ? b.completed_at : b.issued_at;
  return {
    id: b.id, number: b.number, token: b.share_token, link: billLink(b.share_token), issued_at: b.issued_at, job_id: b.job_id, job_number: b.job_number, fault: b.fault,
    items: b.items, discount_paise: b.discount_paise, total_paise: b.total_paise, note: b.note, registration: b.registration,
    gst_bps: b.gst_bps, gst_paise: b.total_paise - Math.round(b.total_paise * 10_000 / (10_000 + b.gst_bps)),
    // GST goes to two states when the buyer is registered in another one.
    igst: Boolean(b.buyer_gstin && b.seller_gstin && b.buyer_gstin.slice(0, 2) !== b.seller_gstin.slice(0, 2)),
    buyer: { name: b.buyer_name, gstin: b.buyer_gstin },
    seller: { name: b.seller_name, garage: b.garage_name, address: b.address, gstin: b.seller_gstin, phone: b.job_id ? null : b.seller_phone },
    warranty_days: b.warranty_days,
    warranty_until: b.warranty_days > 0 && from ? new Date(from.getTime() + b.warranty_days * 86_400_000) : null,
    paid, paid_method: paid ? b.money_method : null, paid_at: b.money_at, payer_confirmed: b.payer_confirmed_at !== null, void: b.void_at !== null,
    // With online payment on, app jobs are paid there or in cash, so the mechanic's own UPI ID is not shown.
    online: canPayOnline(b), refunded: b.refund_status === 'done',
    upi_id: paid || b.void_at || canPayOnline(b) ? null : b.upi_id,
  };
}
export type Bill = ReturnType<typeof view>;

export async function billByToken(db: Db, token: string): Promise<Bill | undefined> {
  const row = await one(db, `${BILL} where i.share_token = $1`, [token]);
  return row && view(row);
}
export async function billOfJob(db: Db, jobId: string): Promise<Bill | undefined> {
  const row = await one(db, `${BILL} where i.job_id = $1`, [jobId]);
  return row && view(row);
}
export async function billsOf(db: Db, mechanicId: string) {
  return (await many(db, `${BILL} where i.mechanic_id = $1 order by i.issued_at desc limit 200`, [mechanicId]))
    .map((b) => ({ ...view(b), buyer_phone: b.job_id ? null : b.buyer_phone }));
}

// Driver to owner --------------------------------------------------------------
export interface SendBill { phone?: string; purpose: 'pay' | 'refund' | 'record'; note?: string }

export async function sendBill(db: Db, job: Row, viewer: Viewer, user: User, b: SendBill) {
  if (viewer !== 'driver') throw forbidden();
  const bill = await billOfJob(db, job.id);
  if (!bill || !['completed', 'paid', 'closed'].includes(job.status)) throw conflict('no_bill');
  if (b.purpose === 'pay' && (bill.paid || bill.payer_confirmed)) throw conflict('bill_paid');
  // The truck's own owner gets it by default. For any other truck the driver types the owner's number.
  const toUser = b.phone ? null : job.owner_id;
  if (!toUser && !b.phone) throw invalid('owner_unknown');
  if (b.phone === user.phone) throw invalid('own_number');
  await db.query(
    `insert into bill_shares (invoice_id, sent_by, to_user, to_phone, purpose, note) values ($1, $2, $3, $4, $5, $6)
     on conflict (invoice_id, sent_by) do update set to_user = excluded.to_user, to_phone = excluded.to_phone, purpose = excluded.purpose, note = excluded.note,
       seen_at = null, settled_at = null, created_at = now()`,
    [bill.id, user.id, toUser, b.phone ?? null, b.purpose, b.note ?? null]);
  await addEvent(db, job.id, 'bill_sent', user.id, { purpose: b.purpose });
  const data = { bill: bill.id, name: user.name ?? '', registration: bill.registration ?? '', total: rupees(bill.total_paise), purpose: b.purpose, link: bill.link };
  // A typed number gets no SMS from us: the driver sends the link from their own phone.
  if (toUser) await notify(db, toUser, 'bill_sent', data, { channels: ['push', 'sms'] });
  else await notify(db, (await one(db, 'select id from users where phone = $1 and phone_verified_at is not null and deleted_at is null', [b.phone]))?.id, 'bill_sent', data);
}

/** A bill sent to a typed number shows only to someone whose number was checked by SMS. Anyone else opens it from the link. */
const MINE = '(s.to_user = $1 or s.to_phone = (select phone from users where id = $1 and phone_verified_at is not null))';

export async function inbox(db: Db, userId: string) {
  const rows = await many(db,
    `select s.id as share_id, s.purpose, s.note as message, s.seen_at, s.settled_at, s.created_at as sent_at, d.name as driver_name, i.share_token
     from bill_shares s join users d on d.id = s.sent_by join invoices i on i.id = s.invoice_id where ${MINE} order by s.created_at desc limit 100`, [userId]);
  return Promise.all(rows.map(async ({ share_token, ...s }) => ({ ...s, bill: await billByToken(db, share_token) })));
}

/** The owner opened the bill, or has paid it. Paying the driver back stays between the two of them. */
export async function answerBill(db: Db, id: string, user: User, method?: 'upi' | 'cash') {
  const s = await one(db, `select s.*, i.job_id from bill_shares s join invoices i on i.id = s.invoice_id where s.id = $2 and ${MINE} for update of s`, [user.id, id]);
  if (!s) throw conflict('no_bill');
  if (!method) { await db.query('update bill_shares set seen_at = coalesce(seen_at, now()) where id = $1', [id]); return; }
  if (s.settled_at) return;
  if (s.purpose === 'record') throw conflict('wrong_status');
  if (s.purpose === 'pay') {
    const job = (await one(db, 'select * from jobs where id = $1 for update', [s.job_id]))!;
    // The driver may have paid in the meantime. Then there is nothing left to record.
    const sent = await one(db, `select 1 from payments where job_id = $1 and kind = 'job'`, [job.id]);
    if (!sent) await recordPayment(db, job, 'owner', user, method);
  }
  await db.query('update bill_shares set settled_at = now(), seen_at = coalesce(seen_at, now()) where id = $1', [id]);
  await notify(db, s.sent_by, 'bill_settled', { jobId: s.job_id, purpose: s.purpose });
}
