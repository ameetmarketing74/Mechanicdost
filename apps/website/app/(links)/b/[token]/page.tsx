'use client';

import { day, money, plate } from '@md/web';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { call, LinkMessage, LinkShell, useLinkLanguage } from '@/components/link-shell';

const NAMES: Record<string, [string, string]> = { visit: ['आने का खर्च', 'Visit fee'], night: ['रात का खर्च', 'Night fee'], labour: ['मज़दूरी', 'Labour'] };

/** A mechanic's bill, from the link in WhatsApp or SMS. It can be paid by UPI and printed. */
export default function Bill() {
  const { token } = useParams<{ token: string }>();
  const { lang, t, change } = useLinkLanguage();
  const [b, setBill] = useState<any>(), [problem, setProblem] = useState('');
  useEffect(() => { call(`bills/${token}`).then(setBill, (error) => setProblem(error.message)); }, [token]);
  if (problem) return <LinkShell lang={lang} change={change}><LinkMessage title={problem === 'offline' ? t('इंटरनेट नहीं है', 'No internet') : t('यह बिल नहीं मिला', 'This bill was not found')} text={problem === 'offline' ? t('नेटवर्क देखें और पेज फिर खोलें।', 'Check your network and open the page again.') : t('लिंक पूरा कॉपी हुआ है या नहीं, देखें।', 'Check that the whole link was copied.')} /></LinkShell>;
  if (!b) return <LinkShell lang={lang} change={change}><p className="loading">{t('खुल रहा है', 'Loading')}</p></LinkShell>;
  const { seller, buyer } = b, half = Math.floor(b.gst_paise / 2), date = (v: string) => new Date(v).toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' });
  const pay = `upi://pay?${new URLSearchParams({ pa: b.upi_id ?? '', pn: seller.name ?? '', am: (b.total_paise / 100).toFixed(2), cu: 'INR', tn: b.number }).toString().replaceAll('+', '%20')}`;
  const due = !b.paid && !b.void && !b.payer_confirmed;
  return <LinkShell lang={lang} change={change} bottom={due && b.upi_id && <><a className="btn" href={pay}>{t(`UPI से ${money(b.total_paise)} दें`, `Pay ${money(b.total_paise)} by UPI`)}</a><p className="muted">{t(`UPI ID: ${b.upi_id}। पैसे सीधे मैकेनिक को जाते हैं।`, `UPI ID: ${b.upi_id}. The money goes straight to the mechanic.`)}</p></>}>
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
