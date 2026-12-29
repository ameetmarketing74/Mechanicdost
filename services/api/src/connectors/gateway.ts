import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { config } from '../config.ts';

export interface OrderRequest {
  orderId: string; amountPaise: number; expiresAt: Date; returnUrl: string; note: string;
  customer: { id: string; phone: string; name?: string };
  /** The part that goes straight to the mechanic's own gateway account. */
  split?: { vendorId: string; amountPaise: number };
}
export interface GatewayPayment { id: string; group: string | null; at: Date }
export interface OrderState { status: 'open' | 'paid' | 'expired'; amountPaise: number; payment?: GatewayPayment }
export type RefundState = 'pending' | 'done' | 'failed';
export interface GatewayEvent { orderId: string; kind: 'paid' | 'refund'; amountPaise: number; payment?: GatewayPayment; refund?: RefundState }

export interface GatewayConnector {
  /** Tells the pay page which checkout to open. */
  mode: 'test' | 'sandbox' | 'production';
  create(order: OrderRequest): Promise<{ sessionId: string }>;
  state(orderId: string): Promise<OrderState>;
  /** Stops an unpaid order from being paid later. */
  close(orderId: string): Promise<void>;
  refund(orderId: string, amountPaise: number, note: string): Promise<RefundState>;
  refundState(orderId: string): Promise<RefundState>;
  /** Checks the signature, then reads the notice. Returns nothing for notices we do not use, and throws on a wrong signature. */
  event(body: Buffer, headers: Record<string, unknown>): GatewayEvent | undefined;
}

export class GatewayError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

const refundId = (orderId: string) => `R_${orderId}`;
const toPaise = (rupees: unknown) => Math.round(Number(rupees) * 100);

/** Cashfree Payment Gateway. https://www.cashfree.com/docs/api-reference/payments/latest/orders/create */
export function cashfree(appId: string, secret: string, mode: 'sandbox' | 'production'): GatewayConnector {
  const base = mode === 'production' ? 'https://api.cashfree.com/pg' : 'https://sandbox.cashfree.com/pg';
  async function call(method: string, path: string, body?: object): Promise<any> {
    const response = await fetch(`${base}${path}`, {
      method, signal: AbortSignal.timeout(10_000),
      headers: { 'x-client-id': appId, 'x-client-secret': secret, 'x-api-version': '2026-01-01', accept: 'application/json', ...(body && { 'content-type': 'application/json' }) },
      ...(body && { body: JSON.stringify(body) }),
    });
    const data: any = await response.json().catch(() => ({}));
    // Codes and messages only. The request holds the customer's number.
    if (!response.ok) throw new GatewayError(response.status, `cashfree ${method} ${response.status} ${data.code ?? ''} ${data.message ?? ''}`);
    return data;
  }
  const refundState = (status: string): RefundState => (status === 'SUCCESS' ? 'done' : ['CANCELLED', 'REJECTED', 'FAILED'].includes(status) ? 'failed' : 'pending');
  const payment = (p: any): GatewayPayment => ({ id: String(p.cf_payment_id), group: p.payment_group ?? null, at: new Date(p.payment_time ?? p.payment_completion_time ?? Date.now()) });
  return {
    mode,
    async create(o) {
      const data = await call('POST', '/orders', {
        order_id: o.orderId, order_amount: o.amountPaise / 100, order_currency: 'INR', order_expiry_time: o.expiresAt.toISOString(), order_note: o.note,
        customer_details: { customer_id: o.customer.id, customer_phone: o.customer.phone, ...(o.customer.name && o.customer.name.length >= 3 && { customer_name: o.customer.name.slice(0, 100) }) },
        order_meta: { return_url: o.returnUrl, ...(config.publicApiUrl?.startsWith('https://') && { notify_url: `${config.publicApiUrl}/v1/webhooks/cashfree` }) },
        ...(o.split && { order_splits: [{ vendor_id: o.split.vendorId, amount: o.split.amountPaise / 100 }] }),
      });
      return { sessionId: data.payment_session_id };
    },
    async state(orderId) {
      const order = await call('GET', `/orders/${orderId}`);
      const amountPaise = toPaise(order.order_amount);
      if (order.order_status === 'PAID') {
        const paid = (await call('GET', `/orders/${orderId}/payments`) as any[]).find((p) => p.payment_status === 'SUCCESS');
        if (paid) return { status: 'paid', amountPaise, payment: payment(paid) };
      }
      return { status: ['EXPIRED', 'TERMINATED'].includes(order.order_status) ? 'expired' : 'open', amountPaise };
    },
    async close(orderId) { await call('PATCH', `/orders/${orderId}`, { order_status: 'TERMINATED' }); },
    async refund(orderId, amountPaise, note) {
      return refundState((await call('POST', `/orders/${orderId}/refunds`, { refund_id: refundId(orderId), refund_amount: amountPaise / 100, refund_note: note.slice(0, 100) })).refund_status);
    },
    async refundState(orderId) { return refundState((await call('GET', `/orders/${orderId}/refunds/${refundId(orderId)}`)).refund_status); },
    event(body, headers) {
      const expected = createHmac('sha256', secret).update(String(headers['x-webhook-timestamp'] ?? '')).update(body).digest();
      const given = Buffer.from(String(headers['x-webhook-signature'] ?? ''), 'base64');
      if (given.length !== expected.length || !timingSafeEqual(given, expected)) throw new Error('wrong signature');
      const { type, data } = JSON.parse(body.toString('utf8'));
      if (type === 'PAYMENT_SUCCESS_WEBHOOK' && data?.payment?.payment_status === 'SUCCESS' && data.order?.order_currency === 'INR') {
        return { orderId: String(data.order.order_id), kind: 'paid', amountPaise: toPaise(data.order.order_amount), payment: payment(data.payment) };
      }
      if (type === 'REFUND_STATUS_WEBHOOK' && data?.refund) {
        return { orderId: String(data.refund.order_id), kind: 'refund', amountPaise: toPaise(data.refund.refund_amount), refund: refundState(data.refund.refund_status) };
      }
      return undefined;
    },
  };
}

/** Stands in for the gateway while developing. No money moves: the pay page shows "It worked" and "It failed" buttons. */
export function testGateway(): GatewayConnector & { pay(orderId: string): void } {
  const orders = new Map<string, { amountPaise: number; payment?: GatewayPayment; closed?: boolean; refund?: RefundState }>();
  // The API and the worker each have their own memory, so an order made by the other one is simply still open here.
  const find = (id: string): { amountPaise: number; payment?: GatewayPayment; closed?: boolean; refund?: RefundState } => orders.get(id) ?? { amountPaise: 0 };
  return {
    mode: 'test',
    async create(o) { orders.set(o.orderId, { amountPaise: o.amountPaise }); return { sessionId: `test_${randomBytes(12).toString('hex')}` }; },
    async state(id) { const o = find(id); return { status: o.payment ? 'paid' : o.closed ? 'expired' : 'open', amountPaise: o.amountPaise, ...(o.payment && { payment: o.payment }) }; },
    async close(id) { find(id).closed = true; },
    async refund(id) { find(id).refund = 'done'; return 'done'; },
    async refundState(id) { return find(id).refund ?? 'pending'; },
    event() { return undefined; },
    pay(id) { const o = find(id); if (o.closed) throw new Error('closed'); o.payment ??= { id: `test_${id}`, group: 'upi', at: new Date() }; },
  };
}
