'use client';

import { day, money, plate } from '@md/web';
import { useParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { call, LinkMessage, LinkShell, useLinkLanguage } from '@/components/link-shell';

const NAMES: Record<string, [string, string]> = { visit: ['आने का खर्च', 'Visit fee'], night: ['रात का खर्च', 'Night fee'], labour: ['मज़दूरी', 'Labour'] };

declare global { interface Window { Cashfree?: (options: { mode: string }) => { checkout(options: { paymentSessionId: string; redirectTarget: string }): Promise<{ error?: unknown } | undefined> } } }
/** Cashfree's own script, loaded only when someone pays. Card and UPI details are typed on their page, never on ours. */
const cashfreeScript = () => new Promise<void>((resolve, reject) => {
  if (window.Cashfree) return resolve();
  const script = document.createElement('script');
  script.src = 'https://sdk.cashfree.com/js/v3/cashfree.js';
  script.onload = () => resolve(); script.onerror = () => { script.remove(); reject(new Error('offline')); };
  document.head.append(script);
});

/** A mechanic's bill, from the link in WhatsApp or SMS. It can be paid and printed. The apps open it with ?pay=1 to pay at once. */
export default function Bill() {
  const { token } = useParams<{ token: string }>();
  const { lang, t, change } = useLinkLanguage();
  const [b, setBill] = useState<any>(), [problem, setProblem] = useState('');
  const [paying, setPaying] = useState<'' | 'opening' | 'checking' | 'unsure' | 'failed'>(''), [test, setTest] = useState('');
  const started = useRef(false);
  /** Asks the server a few times, because a bank can take some seconds to answer. */
  async function check(tries = 6) {
    setPaying('checking');
    for (let i = 0; i < tries; i++) {
      const bill = await call(`bills/${token}/check`, {}).catch(() => null);
      if (bill) setBill(bill);
      if (bill?.paid) return setPaying('');
      await new Promise((r) => setTimeout(r, 2500));
    }
    setPaying('unsure');
  }
  async function payOnline() {
    setPaying('opening');
    try {
      const order = await call(`bills/${token}/pay`, {});
      if (order.mode === 'test') { setTest(order.orderId); return setPaying(''); }
      await cashfreeScript();
      const result = await window.Cashfree!({ mode: order.mode }).checkout({ paymentSessionId: order.sessionId, redirectTarget: '_self' });
      // Normally the page has moved on to Cashfree by now.
      if (result?.error) setPaying('failed');
    } catch (error) {
      // Paid in the meantime, or the bill changed: show it as it is now.
      if (['bill_paid', 'online_off'].includes((error as Error).message)) { setBill(await call(`bills/${token}`).catch(() => b)); return setPaying(''); }
      setPaying('failed');
    }
  }
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const query = new URLSearchParams(location.search);
    call(`bills/${token}`).then((bill) => {
      // Taken off the address, so a reload or a shared link does not start again.
      if (query.size > 0) history.replaceState(null, '', location.pathname);
      setBill(bill); if (query.has('paid')) void check(); else if (query.has('pay') && bill.online) void payOnline(); }, (error) => setProblem(error.message));
  }, [token]);
  // The phone's back button brings back a page that still says it is opening.
  useEffect(() => { const back = (e: PageTransitionEvent) => { if (e.persisted) void check(2); }; addEventListener('pageshow', back); return () => removeEventListener('pageshow', back); }, [token]);
  if (problem) return <LinkShell lang={lang} change={change}><LinkMessage title={problem === 'offline' ? t('इंटरनेट नहीं है', 'No internet') : t('यह बिल नहीं मिला', 'This bill was not found')} text={problem === 'offline' ? t('नेटवर्क देखें और पेज फिर खोलें।', 'Check your network and open the page again.') : t('लिंक पूरा कॉपी हुआ है या नहीं, देखें।', 'Check that the whole link was copied.')} /></LinkShell>;
  if (!b) return <LinkShell lang={lang} change={change}><p className="loading">{t('खुल रहा है', 'Loading')}</p></LinkShell>;
  const { seller, buyer } = b, half = Math.floor(b.gst_paise / 2), date = (v: string) => new Date(v).toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' });
  const pay = `upi://pay?${new URLSearchParams({ pa: b.upi_id ?? '', pn: seller.name ?? '', am: (b.total_paise / 100).toFixed(2), cu: 'INR', tn: b.number }).toString().replaceAll('+', '%20')}`;
  const due = !b.paid && !b.void && !b.payer_confirmed;
  return <LinkShell lang={lang} change={change} bottom={due && b.online ? (test
    ? <><p>{t('यह टेस्ट भुगतान है। कोई पैसा नहीं कटेगा।', 'This is a test payment. No money moves.')}</p><div className="pair-buttons"><button className="btn plain" onClick={() => { setTest(''); setPaying('failed'); }}>{t('फेल हुआ', 'It failed')}</button><button className="btn grow" onClick={async () => { await call(`test-payments/${test}`, {}).catch(() => null); setTest(''); void check(2); }}>{t('भुगतान हो गया', 'It worked')}</button></div></>
    : paying === 'unsure' ? <div className="pair-buttons"><button className="btn plain" onClick={payOnline}>{t('फिर से भुगतान करें', 'Pay again')}</button><button className="btn grow" onClick={() => check()}>{t('दोबारा देखें', 'Check again')}</button></div>
    : <><button className="btn" disabled={paying === 'opening' || paying === 'checking'} onClick={payOnline}>{paying === 'opening' ? t('खुल रहा है', 'Opening') : paying === 'checking' ? t('भुगतान देख रहे हैं', 'Checking the payment') : t(`${money(b.total_paise)} ऑनलाइन दें`, `Pay ${money(b.total_paise)} online`)}</button>
      {paying === 'failed' ? <p className="error" role="alert">{t('भुगतान नहीं हुआ। फिर कोशिश करें या नकद दें।', 'The payment did not go through. Try again or pay in cash.')}</p>
        : <p className="muted">{t('UPI, कार्ड या नेट बैंकिंग। भुगतान Cashfree के सुरक्षित पेज पर होता है।', 'UPI, card or net banking, on Cashfree\'s secure page.')}</p>}</>)
    : due && b.upi_id && <><a className="btn" href={pay}>{t(`UPI से ${money(b.total_paise)} दें`, `Pay ${money(b.total_paise)} by UPI`)}</a><p className="muted">{t(`UPI ID: ${b.upi_id}। पैसे सीधे मैकेनिक को जाते हैं।`, `UPI ID: ${b.upi_id}. The money goes straight to the mechanic.`)}</p></>}>
    {paying === 'unsure' && !b.paid && <div className="banner warn" role="status"><b>{t('भुगतान की पुष्टि बाकी है', 'Payment not confirmed yet')}</b>{t('पैसे कट गए हों तो फिर से न दें। कुछ मिनट में यह बिल खुद अपडेट हो जाएगा।', 'If money has left your account, do not pay again. This bill updates by itself in a few minutes.')}</div>}
    {b.refunded ? <div className="banner warn"><b>{t('पैसे लौटा दिए गए', 'Payment refunded')}</b></div> : b.paid && b.paid_method === 'online' && <div className="banner good" role="status"><b>{t(`${money(b.total_paise)} का भुगतान हो गया`, `${money(b.total_paise)} paid`)}</b>{t('मैकेनिक को बता दिया गया है।', 'The mechanic has been told.')}</div>}
    <article className="bill-paper">
      <header><div><h1>{seller.garage ?? seller.name}</h1>{seller.garage && <p>{seller.name}</p>}{seller.address && <p>{seller.address}</p>}{seller.phone && <p>{seller.phone}</p>}{seller.gstin && <p>GSTIN {seller.gstin}</p>}</div>
        <div><b>{t('बिल', 'BILL')}</b><p>{b.number}</p><p>{date(b.issued_at)}</p></div></header>
      <div className="bill-to"><div><small>{t('ग्राहक', 'Bill to')}</small><strong>{buyer.name ?? t('ग्राहक', 'Customer')}</strong>{buyer.gstin && <span>GSTIN {buyer.gstin}</span>}{b.registration && <span>{plate(b.registration)}</span>}</div>
        <span className={`stamp ${b.void ? '' : b.paid ? 'good' : due ? 'bad' : 'warn'}`}>{b.void ? t('रद्द', 'Cancelled') : b.paid ? t('भुगतान हो गया', 'Paid') : due ? t('बाकी', 'Due') : t('मैकेनिक की पुष्टि बाकी', 'Mechanic to confirm')}</span></div>
      <dl className="link-bill">{b.items.map((i: any, n: number) => <div key={n}><dt>{i.name ?? NAMES[i.kind]?.[lang === 'hi' ? 0 : 1]}{i.quantity > 1 && ` × ${i.quantity}`}</dt><dd>{money(i.unit_paise * i.quantity)}</dd></div>)}
        {b.discount_paise > 0 && <div><dt>{t('छूट', 'Discount')}</dt><dd>{money(-b.discount_paise)}</dd></div>}<div className="total"><dt>{t('कुल', 'Total')}</dt><dd>{money(b.total_paise)}</dd></div>
        {b.gst_bps > 0 && <><div><dt>{t(`GST ${b.gst_bps / 100}% शामिल, उससे पहले`, `Taxable value, GST ${b.gst_bps / 100}% included`)}</dt><dd>{money(b.total_paise - b.gst_paise)}</dd></div>
          {b.igst ? <div><dt>IGST</dt><dd>{money(b.gst_paise)}</dd></div> : <><div><dt>CGST</dt><dd>{money(half)}</dd></div><div><dt>SGST</dt><dd>{money(b.gst_paise - half)}</dd></div></>}</>}</dl>
      {b.warranty_days > 0 && <p className="bill-warranty">{b.warranty_until ? t(`मरम्मत वारंटी ${day(b.warranty_until, lang)} तक`, `Repair warranty until ${day(b.warranty_until, lang)}`) : t(`${b.warranty_days} दिन की मरम्मत वारंटी`, `${b.warranty_days}-day repair warranty`)}</p>}
      {b.note && <blockquote>{b.note}</blockquote>}
    </article>
    <button className="btn plain no-print" onClick={() => print()}>{t('प्रिंट करें या PDF बनाएं', 'Print or save as PDF')}</button>
  </LinkShell>;
}
