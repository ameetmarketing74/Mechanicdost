import { randomBytes } from 'node:crypto';
import { billByToken, billLink } from './bills.ts';
import { connectors } from './connectors/index.ts';
import { GatewayError, type GatewayPayment, type RefundState } from './connectors/gateway.ts';
import { many, one, pool, tx, type Db, type Row } from './db.ts';
import { customers } from './dispatch.ts';
import { conflict, forbidden, notFound, unavailable } from './errors.ts';
import { addEvent, audit } from './events.ts';
import { closeMoney, commissionOf } from './jobs.ts';
import { notify, notifyDispatchers, rupees } from './notify.ts';
import { settings } from './pricing.ts';

const HOURS_OPEN = 2;

/**
 * What the mechanic is owed from an online payment. This is the only place that decides how their share travels:
 * split = the gateway passes it on; manual = the company owes it and records a payout in the CRM.
 */
async function splitFor(db: Db, job: Row, amountPaise: number) {
  if ((await settings(db)).mechanic_payout !== 'split') return undefined;
  const vendor = (await one(db, 'select gateway_vendor_id as id from mechanic_profiles where user_id = $1', [job.mechanic_id]))?.id;
  const share = amountPaise - await commissionOf(db, job);
  return vendor && share > 0 ? { vendorId: vendor as string, amountPaise: share } : undefined;
}

/** Starts, or carries on with, paying this bill. Anyone holding the bill's link may pay it. */
export async function startPayment(token: string) {
  const bill = await billByToken(pool, token), gateway = connectors.gateway;
  if (!bill) throw notFound();
  if (!gateway || !bill.online) throw conflict(bill.paid || bill.payer_confirmed ? 'bill_paid' : 'online_off');
  const job = (await one(pool, `select j.*, u.phone as payer_phone, u.name as payer_name, u.id as payer_id from jobs j
    left join fleets f on f.id = j.fleet_id left join users u on u.id = coalesce(f.owner_id, j.driver_id, j.created_by) where j.id = $1`, [bill.job_id]))!;
  const split = await splitFor(pool, job, bill.total_paise);
  // Going back and paying again carries on with the same order, so one bill is not paid twice by mistake.
  const open = await one(pool, `select order_id, session_id from online_orders where invoice_id = $1 and status = 'open' and amount_paise = $2 and split_paise is not distinct from $3
    and expires_at > now() + interval '15 minutes' order by created_at desc limit 1`, [bill.id, bill.total_paise, split?.amountPaise ?? null]);
  if (open) return { orderId: open.order_id as string, sessionId: open.session_id as string, mode: gateway.mode };
  const orderId = `MD-${bill.job_number}-${randomBytes(6).toString('hex')}`, expiresAt = new Date(Date.now() + HOURS_OPEN * 3_600_000);
  const { sessionId } = await gateway.create({
    orderId, amountPaise: bill.total_paise, expiresAt, returnUrl: `${billLink(token)}?paid=1`, note: `Bill ${bill.number}`, split,
    customer: { id: job.payer_id.replaceAll('-', ''), phone: String(job.payer_phone ?? job.caller_phone ?? '').slice(-10), name: job.payer_name ?? undefined },
  }).catch((error) => { console.error('payment order failed', error); throw unavailable('gateway_down'); });
  await pool.query('insert into online_orders (order_id, invoice_id, job_id, amount_paise, session_id, split_paise, expires_at) values ($1, $2, $3, $4, $5, $6, $7)',
    [orderId, bill.id, bill.job_id, bill.total_paise, sessionId, split?.amountPaise ?? null, expiresAt]);
  return { orderId, sessionId, mode: gateway.mode };
}

/** The gateway has the money. Safe to call many times for one payment: notices repeat, and we also check by ourselves. */
export async function paymentArrived(orderId: string, payment: GatewayPayment, amountPaise: number) {
  await tx(async (db) => {
    const found = await one(db, 'select job_id from online_orders where order_id = $1', [orderId]);
    if (!found) return; // not ours, for example a test notice sent from the gateway's dashboard
    // Everywhere else the job is locked first, so it is here too.
    const job = (await one(db, 'select * from jobs where id = $1 for update', [found.job_id]))!;
    const order = (await one(db, 'select * from online_orders where order_id = $1 for update', [orderId]))!;
    if (order.status === 'paid') return;
    if (order.amount_paise !== amountPaise) throw new Error(`payment for ${orderId} has the wrong amount`);
    const bill = (await one(db, 'select total_paise from invoices where id = $1', [order.invoice_id]))!;
    const known = await one(db, `select method from payments where job_id = $1 and kind = 'job'`, [job.id]);
    const review = job.status !== 'completed' || known ? 'already_paid' : bill.total_paise !== order.amount_paise ? 'bill_changed' : null;
    await db.query(`update online_orders set status = 'paid', gateway_payment_id = $2, payment_group = $3, paid_at = $4, needs_review = $5, next_check_at = null where id = $1`,
      [order.id, payment.id, payment.group, payment.at, review]);
    const total = rupees(order.amount_paise);
    if (review) {
      await addEvent(db, job.id, 'online_extra', undefined, { reason: review });
      await notifyDispatchers(db, job.number, `online payment of Rs ${total} needs a check`);
      return;
    }
    await db.query(`insert into payments (job_id, method, amount_paise, reference, payer_confirmed_at, mechanic_confirmed_at) values ($1, 'online', $2, $3, $4, $4)`,
      [job.id, order.amount_paise, payment.id, payment.at]);
    const commission = await closeMoney(db, job);
    // The commission is already in the company's hands. What is left of the money belongs to the mechanic.
    const kept = order.amount_paise - (order.split_paise ?? 0);
    if (kept > 0) await db.query(`insert into commission_ledger (mechanic_id, job_id, kind, amount_paise) values ($1, $2, 'online', $3)`, [job.mechanic_id, job.id, -kept]);
    if (order.split_paise !== null && kept !== commission) console.error('commission changed after the split was fixed', orderId);
    await db.query(`update bill_shares set settled_at = now(), seen_at = coalesce(seen_at, now()) where invoice_id = $1 and purpose = 'pay' and settled_at is null`, [order.invoice_id]);
    await addEvent(db, job.id, 'payment_online');
    await notify(db, job.mechanic_id, 'paid_online', { jobId: job.id, total });
    for (const person of await customers(db, job)) await notify(db, person, 'payment_recorded', { jobId: job.id, total });
  });
}

/** A notice from the gateway. A wrong signature is refused; anything else is answered with a yes, so it is not sent again. */
export async function gatewayNotice(body: Buffer, headers: Record<string, unknown>) {
  let event;
  try { event = connectors.gateway?.event(body, headers); } catch { throw forbidden(); }
  if (event?.kind === 'paid') await paymentArrived(event.orderId, event.payment!, event.amountPaise);
  if (event?.kind === 'refund') await refundChanged(event.orderId, event.refund!);
}

async function refundChanged(orderId: string, state: RefundState) {
  await tx(async (db) => {
    const order = await one(db, 'select * from online_orders where order_id = $1 for update', [orderId]);
    if (!order || !order.refund_status || order.refund_status === 'done' || order.refund_status === state) return;
    await db.query(`update online_orders set refund_status = $2, refunded_at = case when $2 = 'done' then now() end, next_check_at = case when $2 = 'pending' then now() + interval '10 minutes' end where id = $1`, [order.id, state]);
    if (state !== 'done' || order.needs_review) return;
    // The bill's own payment has gone back, so nobody owes anything for this job any more.
    // With a split, the gateway takes the mechanic's share back from their next settlement.
    const left = (await one(db, `select coalesce(sum(amount_paise), 0) as paise from commission_ledger where job_id = $1 and kind in ('commission', 'online')`, [order.job_id]))!.paise;
    const job = (await one(db, 'select id, mechanic_id from jobs where id = $1', [order.job_id]))!;
    if (left !== 0) await db.query(`insert into commission_ledger (mechanic_id, job_id, kind, amount_paise) values ($1, $2, 'refund', $3) on conflict do nothing`, [job.mechanic_id, job.id, -left]);
    await db.query(`update payments set refunded_at = now() where job_id = $1 and method = 'online'`, [job.id]);
    await addEvent(db, job.id, 'payment_refunded');
    for (const person of [job.mechanic_id, ...await customers(db, (await one(db, 'select * from jobs where id = $1', [job.id]))!)]) await notify(db, person, 'payment_refunded', { jobId: job.id, total: rupees(order.amount_paise) });
  });
}

/** Gives the whole payment back to the payer. Asked for by finance, one order at a time. */
export async function refundOrder(id: string, staffId: string, note: string) {
  const gateway = connectors.gateway;
  if (!gateway) throw conflict('online_off');
  // Marked first, so two people cannot refund the same payment. The gateway also accepts one refund per refund number.
  const order = await tx(async (db) => {
    const o = await one(db, `update online_orders set refund_status = 'pending', refund_note = $2, refunded_by = $3, next_check_at = now() + interval '10 minutes'
      where id = $1 and status = 'paid' and (refund_status is null or refund_status = 'failed') returning *`, [id, note, staffId]);
    if (!o) throw conflict('already_refunded');
    await audit(db, staffId, 'refund', 'job', o.job_id, { amountPaise: o.amount_paise, note });
    return o;
  });
  const state = await gateway.refund(order.order_id, order.amount_paise, note).catch(async (error) => {
    console.error('refund failed', error);
    // A clear no, for example too little balance at the gateway, can be tried again.
    // Without an answer it may still have gone through, and the regular check finds out.
    return error instanceof GatewayError && error.status < 500 ? 'failed' as const : 'pending' as const;
  });
  await refundChanged(order.order_id, state);
}

/** Reads one order from the gateway. */
async function checkOrder(order: Row) {
  const gateway = connectors.gateway!;
  if (order.refund_status === 'pending') {
    // Unknown to the gateway: our request never reached it, so finance can ask again.
    const state = await gateway.refundState(order.order_id).catch((error) => { if (error instanceof GatewayError && error.status === 404) return 'failed' as const; throw error; });
    return refundChanged(order.order_id, state);
  }
  const now = await gateway.state(order.order_id);
  if (now.payment) return paymentArrived(order.order_id, now.payment, now.amountPaise);
  if (now.status === 'expired' || (gateway.mode === 'test' && order.expires_at < new Date())) {
    await pool.query(`update online_orders set status = 'expired', next_check_at = null where id = $1 and status = 'open'`, [order.id]);
  } else if (order.stale) await gateway.close(order.order_id);
}

/** Finds payments whose notice never came, and closes orders for bills that were paid another way or have changed. */
export async function checkOrders() {
  if (!connectors.gateway) return;
  const due = await many(pool,
    `update online_orders o set checks = checks + 1, next_check_at = case when o.refund_status = 'pending' then now() + interval '3 hours' when checks > 60 then null else now() + make_interval(mins => least(30, 1 + checks)) end
     from (select id from online_orders where next_check_at <= now() order by next_check_at limit 20 for update skip locked) due, jobs j, invoices i
     where o.id = due.id and j.id = o.job_id and i.id = o.invoice_id returning o.*, (j.status <> 'completed' or i.total_paise <> o.amount_paise) as stale`);
  await Promise.all(due.map((o) => checkOrder(o).catch((error) => console.error('payment check failed', o.order_id, error))));
}

/** The payer is back from the gateway's page and wants to know if it worked. */
export async function checkBill(token: string) {
  if (connectors.gateway) {
    const orders = await many(pool, `select o.*, false as stale from online_orders o join invoices i on i.id = o.invoice_id where i.share_token = $1 and o.status = 'open' order by o.created_at desc limit 3`, [token]);
    await Promise.all(orders.map((o) => checkOrder(o).catch((error) => console.error('payment check failed', o.order_id, error))));
  }
  const bill = await billByToken(pool, token);
  if (!bill) throw notFound();
  return bill;
}
