import { config } from './config.ts';
import { connectors } from './connectors/index.ts';
import { many, one, pool, type Db } from './db.ts';

type Text = { hi: string; en: string };
type Data = Record<string, string | number>;

const PAPERS: Record<string, Text> = {
  rc: { hi: 'आरसी', en: 'Registration (RC)' }, insurance: { hi: 'बीमा', en: 'Insurance' }, fitness: { hi: 'फिटनेस', en: 'Fitness certificate' },
  pollution: { hi: 'प्रदूषण (PUC)', en: 'Pollution certificate (PUC)' }, permit: { hi: 'परमिट', en: 'Permit' }, road_tax: { hi: 'रोड टैक्स', en: 'Road tax' },
};

/** SMS wording must match the templates registered on the DLT portal. */
const templates: Record<string, (d: Data) => { title: Text; body: Text }> = {
  job_alert: (d) => ({
    title: { hi: 'नया काम', en: 'New job' },
    body: {
      hi: `${d.km} किमी दूर ट्रक खराब है। करीब ${d.minutes} मिनट। MechanicDost ऐप खोलें।`,
      en: `Truck breakdown ${d.km} km away, about ${d.minutes} min. Open the MechanicDost app.`,
    },
  }),
  mechanic_assigned: (d) => ({
    title: { hi: 'मैकेनिक मिल गया', en: 'Mechanic found' },
    body: { hi: `${d.name} आ रहे हैं। करीब ${d.minutes} मिनट।`, en: `${d.name} is coming, about ${d.minutes} min.` },
  }),
  job_assigned: (d) => ({
    title: { hi: 'आपको काम मिला', en: 'Job assigned to you' },
    body: { hi: `काम नंबर ${d.number} आपको दिया गया है। ऐप खोलें।`, en: `Job ${d.number} is assigned to you. Open the app.` },
  }),
  sos_raised: (d) => ({
    title: { hi: 'ट्रक खराब हुआ', en: 'Truck breakdown' },
    body: { hi: `${d.registration} ने मदद मांगी है।`, en: `${d.registration} has asked for help.` },
  }),
  no_supply: () => ({
    title: { hi: 'अभी मैकेनिक नहीं मिला', en: 'No mechanic found yet' },
    body: { hi: 'हमारी टीम फोन पर कोशिश कर रही है। आप टो या इंतज़ार चुन सकते हैं।', en: 'Our team is calling mechanics. You can wait or choose a tow.' },
  }),
  mechanic_arrived: () => ({
    title: { hi: 'मैकेनिक पहुंच गया', en: 'Mechanic has arrived' },
    body: { hi: 'आपका मैकेनिक ट्रक पर है।', en: 'Your mechanic is at the truck.' },
  }),
  estimate_ready: (d) => ({
    title: { hi: 'खर्च का अनुमान', en: 'Estimate ready' },
    body: { hi: `₹${d.total} मंज़ूर करें: ${d.link}`, en: `Approve ₹${d.total}: ${d.link}` },
  }),
  estimate_decided: (d) => ({
    title: d.approved ? { hi: 'अनुमान मंज़ूर', en: 'Estimate approved' } : { hi: 'अनुमान नामंज़ूर', en: 'Estimate rejected' },
    body: d.approved ? { hi: 'अब मरम्मत शुरू करें।', en: 'You can start the repair.' }
      : { hi: 'ग्राहक से बात करें और नया अनुमान भेजें।', en: 'Talk to the customer and send a new estimate.' },
  }),
  work_done: () => ({
    title: { hi: 'काम पूरा हुआ?', en: 'Is the work done?' },
    body: { hi: 'ट्रक जांचें और पुष्टि करें।', en: 'Check the truck and confirm.' },
  }),
  payment_recorded: (d) => ({
    title: { hi: 'भुगतान दर्ज', en: 'Payment recorded' },
    body: { hi: `₹${d.total} का भुगतान दर्ज हुआ।`, en: `A payment of ₹${d.total} was recorded.` },
  }),
  paid_online: (d) => ({
    title: { hi: 'ऑनलाइन भुगतान मिला', en: 'Paid online' },
    body: { hi: `ग्राहक ने ₹${d.total} ऑनलाइन दे दिए। नकद न लें।`, en: `The customer paid ₹${d.total} online. Do not take cash.` },
  }),
  payment_refunded: (d) => ({
    title: { hi: 'पैसे लौटाए गए', en: 'Payment refunded' },
    body: { hi: `₹${d.total} का ऑनलाइन भुगतान ग्राहक को लौटाया गया।`, en: `The online payment of ₹${d.total} was returned to the customer.` },
  }),
  bill_ready: (d) => ({
    title: { hi: 'बिल तैयार है', en: 'Your bill is ready' },
    body: { hi: `बिल ${d.number}: ₹${d.total}। ${d.link}`, en: `Bill ${d.number}: ₹${d.total}. ${d.link}` },
  }),
  bill_sent: (d) => ({
    title: d.purpose === 'pay' ? { hi: 'बिल का भुगतान करें', en: 'A bill to pay' } : d.purpose === 'refund' ? { hi: 'ड्राइवर को पैसे लौटाएं', en: 'Pay your driver back' } : { hi: 'मरम्मत का बिल', en: 'Repair bill' },
    body: { hi: `${d.name} ने ${d.registration} का ₹${d.total} का बिल भेजा है: ${d.link}`, en: `${d.name} sent a bill of ₹${d.total} for ${d.registration}: ${d.link}` },
  }),
  bill_settled: (d) => ({
    title: d.purpose === 'refund' ? { hi: 'मालिक ने पैसे लौटा दिए', en: 'The owner has paid you back' } : { hi: 'मालिक ने भुगतान कर दिया', en: 'The owner has paid' },
    body: { hi: 'पैसे मिले या नहीं, जांच लें।', en: 'Please check that the money has arrived.' },
  }),
  paper_expiring: (d) => ({
    title: { hi: 'ट्रक का कागज़ खत्म हो रहा है', en: 'A truck paper is expiring' },
    body: Number(d.days) > 0
      ? { hi: `${d.registration}: ${PAPERS[d.kind]?.hi} ${d.days} दिन में खत्म होगा।`, en: `${d.registration}: ${PAPERS[d.kind]?.en} expires in ${d.days} days.` }
      : { hi: `${d.registration}: ${PAPERS[d.kind]?.hi} आज खत्म हो रहा है।`, en: `${d.registration}: ${PAPERS[d.kind]?.en} expires today.` },
  }),
  service_due: (d) => ({
    title: { hi: 'ट्रक की सर्विस का समय', en: 'Truck service is due' },
    body: { hi: `${d.registration} की सर्विस का समय आ गया है। ऐप में देखें।`, en: `${d.registration} is due for service. See the app.` },
  }),
  job_cancelled: (d) => ({
    title: { hi: 'काम रद्द', en: 'Job cancelled' },
    body: { hi: `काम नंबर ${d.number} रद्द हो गया।`, en: `Job ${d.number} was cancelled.` },
  }),
  finding_again: () => ({
    title: { hi: 'दूसरा मैकेनिक खोज रहे हैं', en: 'Finding another mechanic' },
    body: { hi: 'पहला मैकेनिक नहीं आ पाएगा।', en: 'The first mechanic cannot come.' },
  }),
  eway_warning: (d) => ({
    title: { hi: 'ई-वे बिल का समय', en: 'E-way bill expiring' },
    body: { hi: `${d.registration} का ई-वे बिल ${d.hours} घंटे में खत्म होगा।`, en: `The e-way bill for ${d.registration} expires in ${d.hours} hours.` },
  }),
  kyc_result: (d) => ({
    title: d.approved ? { hi: 'दस्तावेज़ मंज़ूर', en: 'Documents approved' } : { hi: 'दस्तावेज़ दोबारा भेजें', en: 'Please resend a document' },
    body: d.approved ? { hi: 'अब आप ऑनलाइन जा सकते हैं।', en: 'You can go online now.' } : { hi: 'कारण ऐप में देखें।', en: 'See the reason in the app.' },
  }),
  ops_alert: (d) => ({
    title: { hi: 'ऑप्स', en: 'Ops alert' },
    body: { hi: `काम ${d.number}: ${d.reason}`, en: `Job ${d.number}: ${d.reason}` },
  }),
};

interface Options { channels?: ('push' | 'sms' | 'voice')[]; delaySeconds?: number }

/** Queues in the caller's transaction, so nothing is sent for a change that was rolled back. */
export async function notify(db: Db, userId: string | null | undefined, template: keyof typeof templates & string, data: Data = {}, options: Options = {}) {
  if (!userId) return;
  for (const channel of options.channels ?? ['push']) {
    await db.query(
      `insert into notifications (user_id, channel, template, data, send_after)
       values ($1, $2, $3, $4, now() + make_interval(secs => $5))`,
      [userId, channel, template, JSON.stringify(data), options.delaySeconds ?? 0]);
  }
}

export async function notifyDispatchers(db: Db, number: number, reason: string) {
  for (const staff of await many(db, `select user_id from staff where active and role in ('dispatcher', 'admin')`)) {
    await notify(db, staff.user_id, 'ops_alert', { number, reason }, { channels: ['push', 'sms'] });
  }
}

/** Sends due notifications. Rows are claimed first, so several workers can run together. */
export async function sendDue(limit = 50) {
  const rows = await many(pool,
    `update notifications n set attempts = attempts + 1, send_after = now() + interval '30 seconds'
     from (select id from notifications where status = 'queued' and send_after <= now()
           order by send_after limit $1 for update skip locked) due
     where n.id = due.id returning n.*`, [limit]);
  await Promise.all(rows.map(async (n) => {
    try {
      // A voice call is pointless once the mechanic has answered or the wave has moved on.
      if (n.channel === 'voice' && n.data.attempt) {
        const attempt = await one(pool, 'select response from dispatch_attempts where id = $1', [n.data.attempt]);
        if (attempt?.response !== 'pending') {
          await pool.query(`update notifications set status = 'sent', error = 'skipped' where id = $1`, [n.id]);
          return;
        }
      }
      const user = await one(pool, 'select phone, language, push_token, deleted_at from users where id = $1', [n.user_id]);
      if (user && !user.deleted_at) {
        const { title, body } = templates[n.template]!(n.data);
        const lang = user.language as 'hi' | 'en';
        if (n.channel !== 'push' && !user.phone) { /* staff without a mobile number */ }
        else if (n.channel === 'sms') await connectors.sms.send(user.phone, body[lang], n.template);
        else if (n.channel === 'voice') await connectors.voice.announce(user.phone, body[lang]);
        else if (user.push_token) {
          const data = Object.fromEntries(Object.entries(n.data).map(([k, v]) => [k, String(v)]));
          await connectors.push.send(user.push_token, {
            title: title[lang], body: body[lang], data: { ...data, template: n.template }, urgent: n.template === 'job_alert',
          });
        }
      }
      await pool.query(`update notifications set status = 'sent' where id = $1`, [n.id]);
    } catch (error) {
      await pool.query(`update notifications set error = $2, status = case when attempts >= 3 then 'failed' else 'queued' end where id = $1`,
        [n.id, String(error)]);
    }
  }));
  return rows.length;
}

export const rupees = (paise: number) => (paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
export const websiteLink = (path: string) => `${config.websiteUrl}${path}`;
