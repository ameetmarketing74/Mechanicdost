-- Stops the schedule from schedule.sql, for the day the worker runs on a server again.
select cron.unschedule(jobname) from cron.job where jobname like 'mechanicdost-%';
drop schema if exists background cascade;
delete from vault.secrets where name = 'mechanicdost_background';
