'use client';

import type { Row } from '@md/web';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';

export type Tone = 'good' | 'warn' | 'bad' | 'quiet';
export const Tag = ({ tone = 'quiet', children }: { tone?: Tone; children: ReactNode }) => <span className={`tag ${tone}`}>{children}</span>;

export function Page({ title, actions, children, error }: { title: ReactNode; actions?: ReactNode; children: ReactNode; error?: string }) {
  return <><header className="page-head"><h1>{title}</h1><div className="row">{actions}</div></header>{error && <p className="notice bad" role="alert">{error}</p>}{children}</>;
}

export const Card = ({ title, children, actions, className = '' }: { title?: ReactNode; children: ReactNode; actions?: ReactNode; className?: string }) =>
  <section className={`card ${className}`}>{(title || actions) && <div className="card-head">{title && <h2>{title}</h2>}{actions}</div>}{children}</section>;

/** A table that shows its loading and empty states. */
export function Table({ head, rows, empty, children }: { head: ReactNode[]; rows: Row[] | undefined; empty: string; children: (row: any) => ReactNode }) {
  if (!rows) return <p className="empty">Loading</p>;
  if (rows.length === 0) return <p className="empty">{empty}</p>;
  return <div className="table"><table><thead><tr>{head.map((h, i) => <th key={i} scope="col">{h}</th>)}</tr></thead><tbody>{rows.map(children)}</tbody></table></div>;
}

export function Search({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const [text, setText] = useState(value);
  useEffect(() => { const t = setTimeout(() => onChange(text), 300); return () => clearTimeout(t); }, [text]);
  return <input type="search" className="search" placeholder={label} aria-label={label} value={text} onChange={(e) => setText(e.target.value)} />;
}

export function Tabs<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: [T, string][] }) {
  return <div className="tabs" role="group">{options.map(([v, label]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>{label}</button>)}</div>;
}

/** Runs an action once, and reports the result where the person is looking. */
export function useAction() {
  const notify = useContext(Toast);
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (action: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    try { await action(); if (done) notify(done, false); return true; } catch (error) { notify((error as Error).message, true); return false; } finally { setBusy(false); }
  }, [notify]);
  return { busy, run };
}

export function Button({ children, action, done, kind = '', disabled }: { children: ReactNode; action: () => Promise<unknown>; done?: string; kind?: string; disabled?: boolean }) {
  const { busy, run } = useAction();
  return <button type="button" className={`button ${kind}`} disabled={busy || disabled} onClick={() => run(action, done)}>{children}</button>;
}

export interface Field { name: string; label: string; type?: 'text' | 'number' | 'tel' | 'email' | 'textarea' | 'select' | 'datetime-local' | 'checkbox' | 'time'; options?: [string, string][]; value?: string | number | boolean; optional?: boolean; hint?: string; placeholder?: string; min?: number }

export function Fields({ fields }: { fields: Field[] }) {
  return <>{fields.map((f) => <label key={f.name} className={f.type === 'checkbox' ? 'check' : 'field'}>
    {f.type !== 'checkbox' && <span>{f.label}{f.optional && <small> optional</small>}</span>}
    {f.type === 'select' ? <select name={f.name} defaultValue={String(f.value ?? '')} required={!f.optional}>{f.options!.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      : f.type === 'textarea' ? <textarea name={f.name} rows={3} defaultValue={String(f.value ?? '')} required={!f.optional} placeholder={f.placeholder} />
      : f.type === 'checkbox' ? <><input type="checkbox" name={f.name} defaultChecked={Boolean(f.value)} />{f.label}</>
      : <input name={f.name} type={f.type ?? 'text'} step="any" min={f.min} defaultValue={f.value === undefined ? '' : String(f.value)} required={!f.optional} placeholder={f.placeholder} />}
    {f.hint && <small>{f.hint}</small>}</label>)}</>;
}
export const formValues = (form: HTMLFormElement) => Object.fromEntries([...new FormData(form)].filter(([, v]) => v !== '')) as Record<string, string>;

interface FormDialog { title: string; text?: string; fields: Field[]; submit: string; danger?: boolean; done?: string; onSubmit: (values: Record<string, string>) => Promise<unknown> }
const Toast = createContext<(text: string, bad: boolean) => void>(() => {});
const Dialog = createContext<(d: FormDialog) => void>(() => {});
/** Opens a small form over the page, for anything that needs a reason or a few details. */
export const useDialog = () => useContext(Dialog);

export function Providers({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ text: string; bad: boolean } | null>(null);
  const [form, setForm] = useState<FormDialog | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const notify = useCallback((text: string, bad: boolean) => { setToast({ text, bad }); clearTimeout(timer.current); timer.current = setTimeout(() => setToast(null), 5000); }, []);
  const open = useCallback((d: FormDialog) => { setError(''); setForm(d); }, []);
  useEffect(() => { if (form) dialog.current?.showModal(); }, [form]);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setError('');
    try { await form!.onSubmit(formValues(e.currentTarget)); dialog.current?.close(); if (form!.done) notify(form!.done, false); } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }
  return <Toast value={notify}><Dialog value={open}>
    {children}
    {form && <dialog ref={dialog} onClose={() => setForm(null)}><form onSubmit={submit}>
      <h2>{form.title}</h2>{form.text && <p className="muted">{form.text}</p>}<Fields fields={form.fields} />{error && <p className="notice bad" role="alert">{error}</p>}
      <div className="row end"><button type="button" className="button plain" onClick={() => dialog.current?.close()}>Cancel</button><button className={`button ${form.danger ? 'danger' : ''}`} disabled={busy}>{form.submit}</button></div>
    </form></dialog>}
    <div className={`toast ${toast?.bad ? 'bad' : ''} ${toast ? 'show' : ''}`} role="status">{toast?.text}</div>
  </Dialog></Toast>;
}

/** Job pictures open full size; voice notes play in place. */
export function MediaList({ items, names }: { items: Row[]; names: Record<string, string> }) {
  return <div className="media">{items.map((m) => <figure key={m.id}>
    {String(m.content_type ?? 'image').startsWith('image') ? <a href={`/api/media/${m.id}`} target="_blank" rel="noreferrer"><img src={`/api/media/${m.id}`} alt={names[m.kind] ?? m.kind} loading="lazy" /></a> : <audio controls preload="none" src={`/api/media/${m.id}`} />}
    <figcaption>{names[m.kind] ?? m.kind}</figcaption></figure>)}</div>;
}
