'use client';

import { Logo } from '@md/web';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { DeskAlerts } from '@/components/desk-alerts';
import { useApi } from '@/lib/api';
import { Me } from '@/lib/me';
import { ROLES } from '@/lib/names';

/** Pages each role can use. The API checks the same rules on every call. */
const MENU: [string, string, string, string[]][] = [
  ['/', 'Dashboard', 'M4 13h6V4H4zm0 7h6v-5H4zm10 0h6v-9h-6zm0-16v5h6V4z', []],
  ['/live', 'Live board', 'M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z', ['dispatcher']],
  ['/jobs', 'Jobs', 'M6 2h9l5 5v15H6zm3 9v2h8v-2zm0 4v2h8v-2z', []],
  ['/disputes', 'Disputes', 'M5 3v18h2v-7h12l-3-4.5L19 5H7V3z', ['dispatcher', 'finance']],
  ['/user-reports', 'User reports', 'M12 2 1 21h22zm-1 7h2v6h-2zm0 8h2v2h-2z', ['dispatcher']],
  ['/mechanics', 'Mechanics', 'M21 6.5a5 5 0 0 1-6.6 4.8L7.6 18a2 2 0 0 1-2.8-2.8l6.8-6.8A5 5 0 0 1 17.5 2l-3 3 .5 2.5 2.5.5z', ['dispatcher', 'verifier', 'sales', 'finance']],
  ['/documents', 'ID review', 'M3 5h18v14H3zm3 3v5h5V8zm0 7v1h5v-1zm8-6v2h5V9zm0 4v2h5v-2z', ['verifier']],
  ['/photos', 'Photo audit', 'M9 4 7.5 6H3v14h18V6h-4.5L15 4zm3 5a4 4 0 1 1 0 8 4 4 0 0 1 0-8z', ['verifier']],
  ['/customers', 'Fleets and drivers', 'M2 6h12v10H2zm13 3h4l3 4v3h-7zM6 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4zm12 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4z', []],
  ['/leads', 'Leads', 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-8 8c0-4 4-6 8-6s8 2 8 6z', ['sales']],
  ['/money', 'Payments', 'M3 6h18v12H3zm9 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', ['finance']],
  ['/bills', 'Bills', 'M5 2h14v20l-3-2-2 2-2-2-2 2-2-2-3 2zm3 5v2h8V7zm0 4v2h8v-2z', ['finance', 'dispatcher']],
  ['/reports', 'Reports', 'M4 20V10h4v10zm6 0V4h4v16zm6 0v-7h4v7z', ['finance', 'dispatcher', 'sales']],
  ['/papers', 'Truck papers', 'M4 4h6l2 2h8v14H4zm3 7v2h10v-2zm0 4v2h7v-2z', ['sales', 'dispatcher']],
  ['/announcements', 'Announcements', 'M3 10v4h3l8 5V5l-8 5zm13-2v8a4 4 0 0 0 0-8z', ['admin']],
  ['/rates', 'Rate card', 'M4 4h7l9 9-7 7-9-9zm4 2.5A1.5 1.5 0 1 0 8 9.5a1.5 1.5 0 0 0 0-3z', []],
  ['/coverage', 'Coverage', 'M4 20 9 4h2l-1 5h4l-1-5h2l5 16h-6l-.5-4h-3L10 20z', []],
  ['/settings', 'Settings', 'M10 2h4l.5 3 2.5 1.5L20 5.5l2 3.5-2.5 2v2l2.5 2-2 3.5-3-1-2.5 1.5-.5 3h-4l-.5-3L7 17.5l-3 1L2 15l2.5-2v-2L2 9l2-3.5 3 1L9.5 5zm2 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', ['admin']],
];


export default function DeskLayout({ children }: { children: ReactNode }) {
  const { data: me, error } = useApi('me');
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const allowed = MENU.filter(([, , , roles]) => roles.length === 0 || me?.staffRole === 'admin' || roles.includes(me?.staffRole));
  const badges = useApi(me ? 'admin/dashboard' : null, 30).data?.now;
  const count: Record<string, number> = { '/live': Number(badges?.waiting ?? 0), '/documents': Number(badges?.documents ?? 0), '/disputes': Number(badges?.disputes ?? 0), '/user-reports': Number(badges?.user_reports ?? 0), '/leads': Number(badges?.leads ?? 0) };
  if (!me) return <p className="empty">{error ?? 'Loading'}</p>;
  return <Me value={{ role: me.staffRole, name: me.name }}><div className="desk">
    <aside className={open ? 'open' : ''}>
      <div className="brand"><Logo size={32} light /><button className="menu-button" aria-expanded={open} onClick={() => setOpen(!open)}>Menu</button></div>
      <nav aria-label="Main" onClick={() => setOpen(false)}>{allowed.map(([href, label, icon]) => <Link key={href} href={href} aria-current={(href === '/' ? path === '/' : path.startsWith(href)) ? 'page' : undefined}>
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d={icon} fill="currentColor" fillRule="evenodd" /></svg>{label}{count[href] ? <b className={href === '/live' ? 'hot' : ''}>{count[href]}</b> : null}</Link>)}</nav>
      <div className="who"><span><strong>{me.name}</strong><small>{ROLES[me.staffRole]}</small></span><button onClick={async () => { await fetch('/api/logout', { method: 'POST' }); location.href = '/login'; }}>Sign out</button></div>
    </aside>
    <main>{['admin', 'dispatcher'].includes(me.staffRole) && <DeskAlerts me={me.id} />}{children}</main>
  </div></Me>;
}
