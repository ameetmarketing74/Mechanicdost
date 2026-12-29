import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { currentStaff } from '../auth.ts';
import { connectors } from '../connectors/index.ts';
import { many, one, pool, tx } from '../db.ts';
import { invalid, notFound } from '../errors.ts';
import { audit } from '../events.ts';
import { checkBill, gatewayNotice, paymentArrived, refundOrder, startPayment } from '../payments.ts';
import * as s from '../schemas.ts';

const token = z.object({ token: z.string().max(40) });
const perVisitor = { config: { rateLimit: { max: 30, timeWindow: '10 minutes' } } };

/** Paying a bill online, the gateway's notices, and finance's view of the money. */
export async function paymentRoutes(app: FastifyInstance) {
  app.post('/public/bills/:token/pay', perVisitor, async (request) => startPayment(token.parse(request.params).token));
  app.post('/public/bills/:token/check', perVisitor, async (request) => {
    const { id, job_id, ...bill } = await checkBill(token.parse(request.params).token);
    return bill;
  });

  // The signature covers the exact bytes sent, so this one route reads the body as it came.
  await app.register(async (raw) => {
    raw.removeAllContentTypeParsers();
    raw.addContentTypeParser('*', { parseAs: 'buffer', bodyLimit: 200_000 }, (_request, body, done) => done(null, body));
    raw.post('/webhooks/cashfree', { config: { rateLimit: false } }, async (request) => {
      await gatewayNotice(request.body as Buffer, request.headers);
      return { ok: true };
    });
  });

  // Only while developing: the pay page's "It worked" button.
  const gateway = connectors.gateway;
  if (gateway?.mode === 'test' && 'pay' in gateway) {
    app.post('/public/test-payments/:orderId', async (request) => {
      const { orderId } = z.object({ orderId: z.string().max(45) }).parse(request.params);
      (gateway as { pay(id: string): void }).pay(orderId);
      const { payment, amountPaise } = await gateway.state(orderId);
      if (!payment || amountPaise === 0) throw notFound();
      await paymentArrived(orderId, payment, amountPaise);
      return { ok: true };
    });
  }

  app.get('/admin/online', async (request) => {
    await currentStaff(request, 'finance');
    const [orders, settings] = await Promise.all([
      many(pool, `select o.id, o.order_id, o.job_id, o.amount_paise, o.split_paise, o.gateway_payment_id, o.payment_group, o.paid_at, o.needs_review, o.refund_status, o.refund_note, o.refunded_at,
          j.number, i.number as bill_number, u.name as mechanic_name, r.name as refunded_by
        from online_orders o join jobs j on j.id = o.job_id join invoices i on i.id = o.invoice_id left join users u on u.id = i.mechanic_id left join users r on r.id = o.refunded_by
        where o.status = 'paid' order by (o.needs_review is not null and o.refund_status is null) desc, o.paid_at desc limit 200`),
      one(pool, 'select online_payments, mechanic_payout from settings'),
    ]);
    return { orders, ...settings, mode: connectors.gateway?.mode ?? null };
  });
  app.post('/admin/online/:id/refund', async (request) => {
    const staff = await currentStaff(request, 'finance');
    const { id } = s.params.parse(request.params);
    await refundOrder(id, staff.id, z.object({ note: s.text(100) }).parse(request.body).note);
    return { ok: true };
  });
  app.put('/admin/mechanics/:id/vendor', async (request) => {
    const staff = await currentStaff(request, 'finance');
    const { id } = s.params.parse(request.params);
    const { vendorId } = z.object({ vendorId: z.string().trim().regex(/^[A-Za-z0-9_-]{1,50}$/).nullable() }).parse(request.body);
    await tx(async (db) => {
      const done = await db.query('update mechanic_profiles set gateway_vendor_id = $2 where user_id = $1', [id, vendorId]);
      if (done.rowCount === 0) throw invalid('not_a_mechanic');
      await audit(db, staff.id, 'set_vendor', 'mechanic', id, { vendorId });
    });
    return { ok: true };
  });
}
