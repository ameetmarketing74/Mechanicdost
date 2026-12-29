-- One person no longer wants to deal with another. Works both ways: no messages between them and no new job together.
create table user_blocks (
  blocker_id uuid not null references users on delete cascade,
  blocked_id uuid not null references users on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index on user_blocks (blocked_id);

-- Our team hides a message that breaks the rules. The CRM still shows it.
alter table messages add column removed_at timestamptz;

create table user_reports (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references jobs on delete cascade,
  reporter_id uuid not null references users,
  reported_id uuid not null references users,
  message_id bigint references messages on delete set null,   -- empty when the person was reported, not one message
  reason text not null check (reason in ('abuse', 'threat', 'sexual', 'fraud', 'spam', 'other')),
  note text,
  status text not null default 'open' check (status in ('open', 'resolved')),
  resolution text,
  resolved_by uuid references users,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  check (reporter_id <> reported_id)
);
create index on user_reports (status, created_at desc);
create index on user_reports (reported_id);
-- A repeated tap or a weak network must not make a second report.
create unique index one_open_report on user_reports (reporter_id, reported_id, job_id, coalesce(message_id, 0)) where status = 'open';
