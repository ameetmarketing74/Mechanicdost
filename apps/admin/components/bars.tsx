/** A plain bar chart with one series, readable as a table by screen readers. */
export function Bars({ data, label, every = 1, height = 150 }: { data: { key: string; label: string; value: number; note?: string }[]; label: string; every?: number; height?: number }) {
  const most = Math.max(1, ...data.map((d) => d.value));
  return <div className="bars" role="img" aria-label={`${label}: ${data.map((d) => `${d.label} ${d.value}`).join(', ')}`} style={{ height }}>
    {data.map((d, i) => <div key={d.key} title={d.note ?? `${d.label}: ${d.value}`}><b>{d.value || ''}</b><i style={{ height: `${(d.value / most) * 100}%` }} /><span>{i % every === 0 ? d.label : ' '}</span></div>)}
  </div>;
}
