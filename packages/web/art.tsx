import type { ReactNode } from 'react';

const DARK = '#26352F', STEEL = '#B9C6C0', GREEN = '#0B7A4B', MARIGOLD = '#FFB31A', RED = '#D92D20';
const spot = (n: number, r: number, offset = 0) => Array.from({ length: n }, (_, i) => {
  const a = (i * 2 * Math.PI) / n + offset;
  return [+(32 + Math.cos(a) * r).toFixed(2), +(32 + Math.sin(a) * r).toFixed(2)] as const;
});

const PICTURES: Record<string, [string, ReactNode]> = {
  tyre: ['#EAF1FB', <>
    <circle cx="32" cy="32" r="20" fill={DARK} /><circle cx="32" cy="32" r="18.2" fill="none" stroke="#53645D" strokeWidth="3.6" strokeDasharray="2 7.53" />
    <circle cx="32" cy="32" r="12" fill="#fff" stroke={STEEL} strokeWidth="2.5" />{spot(5, 7.5, -Math.PI / 2).map(([x, y]) => <circle key={x + y} cx={x} cy={y} r="1.7" fill="#2F6FD0" />)}<circle cx="32" cy="32" r="3.2" fill="#2F6FD0" /></>],
  engine: ['#FFF0E3', <>
    <rect x="15" y="25" width="32" height="22" rx="4" fill="#F07B24" /><rect x="20" y="17" width="22" height="8" rx="2" fill={DARK} /><rect x="28" y="13" width="6" height="5" rx="1.5" fill={STEEL} />
    <rect x="9" y="30" width="7" height="12" rx="2" fill={DARK} /><rect x="47" y="28" width="8" height="16" rx="2" fill={DARK} /><path d="M23 31v10M31 31v10M39 31v10" stroke="#fff" strokeWidth="3" strokeLinecap="round" /></>],
  battery: ['#E6F4EC', <>
    <rect x="12" y="22" width="40" height="27" rx="5" fill={GREEN} /><path d="M17 16h9v8h-9zM38 16h9v8h-9z" fill={DARK} /><rect x="12" y="22" width="40" height="6" rx="3" fill="#07573A" />
    <path d="M19 38h8M37 38h8M41 34v8" stroke="#fff" strokeWidth="3" strokeLinecap="round" /></>],
  brake: ['#FDECEA', <>
    <circle cx="32" cy="32" r="19" fill={STEEL} stroke="#93A39B" strokeWidth="1.5" />{spot(10, 14).map(([x, y]) => <circle key={x + ',' + y} cx={x} cy={y} r="1.6" fill="#6B7B74" />)}
    <circle cx="32" cy="32" r="7" fill={DARK} /><path d="M40.16 15.96A18 18 0 0 1 48.58 39.01" fill="none" stroke={RED} strokeWidth="8.5" /></>],
  clutch: ['#F1EDFB', <>
    <circle cx="32" cy="32" r="19" fill="#6B4FC4" /><circle cx="32" cy="32" r="15.7" fill="none" stroke="#fff" strokeWidth="4.5" strokeDasharray="1.6 10.73" /><circle cx="32" cy="32" r="12" fill="#F1EDFB" />
    {spot(4, 8.5, Math.PI / 4).map(([x, y]) => <rect key={x + ',' + y} x={x - 2.75} y={y - 2.75} width="5.5" height="5.5" rx="2" fill={MARIGOLD} />)}<circle cx="32" cy="32" r="4.5" fill={DARK} /></>],
  electrical: ['#FFF3D9', <path d="M36 10 18 35h12l-4 19 20-27H34z" fill={MARIGOLD} stroke={DARK} strokeWidth="2.2" strokeLinejoin="round" />],
  overheating: ['#E5F5F8', <>
    <rect x="24" y="11" width="13" height="32" rx="6.5" fill="#fff" stroke={DARK} strokeWidth="2.4" /><circle cx="30.5" cy="45" r="9" fill={RED} stroke={DARK} strokeWidth="2.4" /><path d="M30.5 22v20" stroke={RED} strokeWidth="5" strokeLinecap="round" />
    <path d="M43 18q3-4 6 0t6 0M43 26q3-4 6 0t6 0M43 34q3-4 6 0t6 0" fill="none" stroke="#2B9DB4" strokeWidth="2.4" strokeLinecap="round" /></>],
  other: ['#EEF1EF', <><path d="M23 25C23 12 42 12 42 25 42 33 32 33 32 40" fill="none" stroke={GREEN} strokeWidth="5.5" strokeLinecap="round" /><circle cx="32" cy="50" r="3.4" fill={GREEN} /></>],
};

/** The same fault pictures as in the apps. */
export function FaultArt({ fault, size = 44 }: { fault: string; size?: number }) {
  const [tint, picture] = PICTURES[fault] ?? PICTURES.other!;
  return <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" style={{ flex: 'none', display: 'block' }}><rect width="64" height="64" rx="18" fill={tint} />{picture}</svg>;
}

export function LogoMark({ size = 36, light = false }: { size?: number; light?: boolean }) {
  return <svg width={size * 0.8} height={size} viewBox="0 0 40 50" aria-hidden="true" style={{ flex: 'none' }}>
    <path d="M20 49C14 40 2 32 2 19a18 18 0 0 1 36 0c0 13-12 21-18 30z" fill={light ? '#fff' : GREEN} />
    <path d="M31.5 19l-5.75 9.96h-11.5L8.5 19l5.75-9.96h11.5z" fill={light ? GREEN : '#fff'} /><circle cx="20" cy="19" r="5.2" fill={MARIGOLD} /></svg>;
}

export function Logo({ size = 36, light = false }: { size?: number; light?: boolean }) {
  return <span style={{ display: 'inline-flex', alignItems: 'center', gap: size * 0.24, fontWeight: 700, fontSize: size * 0.6, lineHeight: 1.1, color: light ? '#fff' : '#12211B' }}>
    <LogoMark size={size} light={light} /><span>Mechanic<span style={{ color: light ? MARIGOLD : GREEN }}>Dost</span></span></span>;
}

/** The decorated truck from the apps, on its own. */
export function Truck({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 62 176 94" aria-hidden="true">
    <rect y="66" width="118" height="68" rx="4" fill="#F07B24" /><path d="M0 74h118v5H0zM0 118h118v5H0z" fill={MARIGOLD} />
    {[0, 1, 2, 3].map((i) => <g key={i}><path d={`M${17 + i * 28} 85l11 13-11 13-11-13z`} fill={i % 2 ? '#2F6FD0' : GREEN} /><circle cx={17 + i * 28} cy="98" r="4.5" fill="#fff" /></g>)}
    <path d="M122 134V78q0-6 6-6h28q6 0 8 6l8 26v30z" fill="#E5402E" /><path d="M136 100V80h19l8 20z" fill="#BFE3F2" /><rect x="124" y="62" width="40" height="9" rx="3" fill={MARIGOLD} /><rect x="166" y="114" width="7" height="8" rx="2" fill="#FFF0B8" /><path d="M0 132h174v6H0z" fill={DARK} />
    {[22, 48, 148].map((x) => <g key={x}><circle cx={x} cy="142" r="13" fill="#121B17" /><circle cx={x} cy="142" r="6" fill={STEEL} /><circle cx={x} cy="142" r="2.4" fill={GREEN} /></g>)}</svg>;
}

/** The same truck stopped on a highway at night. */
export function HighwayScene({ className }: { className?: string }) {
  const stars = Array.from({ length: 40 }, (_, i) => [(i * 73.7) % 560, (i * 41.3) % 150, 0.7 + ((i * 7) % 5) / 5] as const);
  return <svg className={className} viewBox="0 0 560 300" preserveAspectRatio="xMidYMax slice" role="img" aria-label="A decorated truck stopped on a highway at night">
    <rect width="560" height="300" fill="#07573A" />{stars.map(([x, y, r]) => <circle key={`${x}-${y}`} cx={x} cy={y} r={r} fill="#fff" opacity=".55" />)}
    <circle cx="462" cy="62" r="26" fill="#FFE3A6" /><path d="M0 206q120-86 268-20 150-58 292-8v122H0z" fill="#064A31" /><rect y="232" width="560" height="68" fill="#1C2B25" /><rect y="232" width="560" height="3" fill="#6C7D75" />
    {Array.from({ length: 9 }, (_, i) => <rect key={i} x={10 + i * 66} y="272" width="38" height="5" rx="2.5" fill="#E9EFEC" />)}
    <svg x="130" y="103" width="292" height="156"><Truck /></svg>
    <path d="M442 256l16-31 16 31z" fill="none" stroke={RED} strokeWidth="6.5" strokeLinejoin="round" /></svg>;
}
