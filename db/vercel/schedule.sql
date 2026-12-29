-- Only for hosting on Vercel, where the worker cannot run all the time. Not a migration: run it once in the
-- Supabase SQL editor, after replacing the API address. Running it again changes the address.
-- When the worker runs on a server again, run db/vercel/stop.sql.
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- The database makes the secret itself, so nobody has to see or copy it.
do $$ begin
  if not exists (select 1 from vault.secrets where name = 'mechanicdost_background') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'mechanicdost_background');
  end if;
end $$;

create schema if not exists background;
revoke all on schema background from public;
create or replace function background.call(path text, body jsonb) returns bigint language sql set search_path = '' as $$
  select net.http_post(
    url := 'https://API_ADDRESS/internal/' || path, body := body, timeout_milliseconds := 25000,
    headers := jsonb_build_object('content-type', 'application/json', 'authorization',
      'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'mechanicdost_background')))
$$;
revoke all on function background.call(text, jsonb) from public;

-- Every 5 seconds, but the API is called only when a search or a message is due.
select cron.schedule('mechanicdost-due', '5 seconds', $$
  select background.call('background', '{}') where exists (select 1 from public.jobs where status = 'matching' and (wave_ends_at is null or wave_ends_at <= now()))
    or exists (select 1 from public.notifications where status = 'queued' and send_after <= now()) $$);
-- Every minute: late mechanics, e-way bills, reminders, payment checks and clean-up.
select cron.schedule('mechanicdost-slow', '* * * * *', $$ select background.call('background', '{"slow": true}') $$);
-- The scheduler writes a line for every run. Keep one day of them.
select cron.schedule('mechanicdost-tidy', '17 21 * * *', $$ delete from cron.job_run_details where end_time < now() - interval '1 day' $$);
