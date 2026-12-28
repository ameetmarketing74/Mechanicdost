'use client';

import { FAULTS, faultName } from '@md/web';
import { useRouter } from 'next/navigation';
import { useRef, useState, type FormEvent } from 'react';
import { Card, Fields, formValues, Page, useAction } from '@/components/ui';
import { send } from '@/lib/api';
import { CLASSES, MAKES } from '@/lib/names';

/** Reads "28.095, 76.63" or a Google Maps link that carries coordinates. */
function readPoint(text: string): { lat: number; lng: number } | null {
  const m = /@(-?\d+\.\d+),(-?\d+\.\d+)/.exec(text) ?? /[?&](?:q|query|destination)=(-?\d+\.\d+)(?:,|%2C)(-?\d+\.\d+)/i.exec(text) ?? /^\s*(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)\s*$/.exec(text);
  return m ? { lat: Number(m[1]), lng: Number(m[2]) } : null;
}

/** For drivers who phone the helpline instead of using the app. */
export default function NewJob() {
  const router = useRouter();
  const { busy, run } = useAction();
  const [problem, setProblem] = useState('');
  // One key per form, so pressing the button twice cannot create two jobs.
  const key = useRef(typeof crypto === 'undefined' ? '' : crypto.randomUUID());
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = formValues(e.currentTarget);
    const point = readPoint(v.location!);
    if (!point) return setProblem('The location needs two numbers, for example 28.095, 76.63, or a Google Maps link that contains them.');
    setProblem('');
    await run(async () => {
      const job = await send('POST', 'admin/jobs', {
        clientKey: key.current, ...point, fault: v.fault, landmark: v.landmark, note: v.note, callerPhone: v.phone, callerName: v.name,
        vehicle: { registration: v.registration, make: v.make, model: v.model, class: v.class }, injury: v.injury === 'on', hazardous: v.hazardous === 'on', loaded: v.loaded === 'on',
      });
      router.push(`/jobs/${job.id}`);
    });
  }
  const yes = [['injury', 'Someone is hurt'], ['hazardous', 'Carrying dangerous goods'], ['loaded', 'The truck is loaded']] as const;
  return <Page title="New job for a caller"><form onSubmit={submit} className="form-page">
    <Card title="Who is calling?"><div className="fields"><Fields fields={[{ name: 'name', label: 'Driver name' }, { name: 'phone', label: 'Mobile number', type: 'tel' }]} /></div></Card>
    <Card title="Which truck?"><div className="fields"><Fields fields={[{ name: 'registration', label: 'Truck number', placeholder: 'HR 55 AB 1234' }, { name: 'make', label: 'Make', type: 'select', options: MAKES.map((m) => [m, m]) }, { name: 'model', label: 'Model', optional: true }, { name: 'class', label: 'Size', type: 'select', value: 'hcv', options: Object.entries(CLASSES) }]} /></div></Card>
    <Card title="What happened, and where?"><div className="fields"><Fields fields={[
      { name: 'fault', label: 'Fault', type: 'select', options: FAULTS.map((f) => [f, faultName(f)]) }, { name: 'landmark', label: 'Landmark', placeholder: 'Toll plaza, dhaba or km stone' },
      { name: 'location', label: 'Location', hint: 'Coordinates, or a Google Maps link the driver sends on WhatsApp.', placeholder: '28.095, 76.63' }, { name: 'note', label: 'Note for the mechanic', type: 'textarea', optional: true }]} /></div>
      <div className="row">{yes.map(([name, label]) => <label key={name} className="check"><input type="checkbox" name={name} />{label}</label>)}</div>
      {problem && <p className="notice bad" role="alert">{problem}</p>}
      <p className="muted">If someone is hurt, ask the caller to dial 112 first.</p></Card>
    <button className="button" disabled={busy}>Create job and find a mechanic</button>
  </form></Page>;
}
