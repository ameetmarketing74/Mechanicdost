'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

const MESSAGES: Record<string, string> = {
  offline: 'The server cannot be reached. Trying again.', forbidden: 'Your role does not allow this.', wrong_login: 'The email or password is wrong.',
  too_many_tries: 'Too many tries. Wait 15 minutes.', link_expired: 'This link has expired or was already used. Ask for a new one.', email_taken: 'Another staff member has this email.', phone_taken: 'Another person has this mobile number.', no_access: 'Turn on sign-in for this person first.',
  too_many_requests: 'Too many tries. Wait 10 minutes.', mechanic_unavailable: 'This mechanic is no longer free.',
  wrong_status: 'The job has moved on. The page now shows the latest state.', already_reviewed: 'Someone else reviewed this already.', already_resolved: 'This is already resolved.',
  vehicle_has_open_job: 'This truck already has an open job.', invalid_input: 'Some details are not right. Check the form.', own_account: 'You cannot change your own access.',
  open_job: 'This person has an open job. Finish it first.', already_refunded: 'This payment is already being refunded.', online_off: 'Online payment is not connected.', gateway_down: 'The payment gateway did not answer. Try again.',
  mechanic_busy: 'This mechanic already has a job.', reason_required: 'Give a reason.', not_found: 'This record no longer exists.',
};
export class ApiError extends Error {
  constructor(public code: string) { super(MESSAGES[code] ?? 'Something went wrong. Try again.'); }
}

export async function send<T = any>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api/${path}`, { method, ...(body !== undefined && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) }).catch(() => { throw new ApiError('offline'); });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401 && path !== 'login') { location.href = '/login'; }
  if (!response.ok) throw new ApiError(data.error ?? 'server_error');
  return data;
}

/** Loads a list or record and keeps it fresh while the page is open, or also behind other windows with `whenHidden`. */
export function useApi<T = any>(path: string | null, everySeconds = 0, whenHidden = false) {
  const [state, set] = useState<{ path: string | null; data?: T; error?: string }>({ path });
  const current = useRef(path);
  current.current = path;
  const reload = useCallback(async () => {
    if (!path) return;
    try {
      const data = await send<T>('GET', path);
      if (current.current === path) set({ path, data });
    } catch (error) {
      if (current.current === path) set((s) => ({ path, data: s.path === path ? s.data : undefined, error: (error as Error).message }));
    }
  }, [path]);
  useEffect(() => {
    void reload();
    if (!everySeconds) return;
    const timer = setInterval(() => { if (whenHidden || !document.hidden) void reload(); }, everySeconds * 1000);
    return () => clearInterval(timer);
  }, [reload, everySeconds, whenHidden]);
  return { data: state.path === path ? state.data : undefined, error: state.path === path ? state.error : undefined, reload };
}
