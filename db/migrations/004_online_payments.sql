-- Bills paid online through a payment gateway, and what the company then owes each mechanic.

alter table payments drop constraint payments_method_check, add constraint payments_method_check check (method in ('upi', 'cash', 'online')),
  add column refunded_at timestamptz;

alter table settings
  add column online_payments boolean not null default true,   -- still needs the gateway keys on the server
  add column mechanic_payout text not null default 'manual' check (mechanic_payout in ('manual', 'split'));

-- The mechanic's vendor ID at the gateway. Only used when their share is passed on automatically.
alter table mechanic_profiles add column gateway_vendor_id text;

-- One row for each time a payer opened the gateway's page for a bill.
create table online_orders (
  id uuid primary key default gen_random_uuid(),
  order_id text not null unique,               -- our number at the gateway
  invoice_id uuid not null references invoices,
  job_id uuid not null references jobs,
  amount_paise bigint not null check (amount_paise >= 100),
  session_id text not null,
  split_paise bigint check (split_paise >= 0), -- passed straight to the mechanic; empty when the company pays out
  status text not null default 'open' check (status in ('open', 'paid', 'expired')),
  gateway_payment_id text,
  payment_group text,
  paid_at timestamptz,
  -- Set when money arrived for a bill that was already paid or had changed. Finance decides, usually a refund.
  needs_review text check (needs_review in ('already_paid', 'bill_changed')),
  refund_status text check (refund_status in ('pending', 'done', 'failed')),
  refund_note text,
  refunded_by uuid references users,
  refunded_at timestamptz,
  expires_at timestamptz not null,
  next_check_at timestamptz default now() + interval '1 minute',
  checks int not null default 0,
  created_at timestamptz not null default now()
);
create index online_orders_invoice on online_orders (invoice_id);
create index online_orders_job on online_orders (job_id);
create index online_orders_refunder on online_orders (refunded_by);
create index online_orders_check on online_orders (next_check_at) where next_check_at is not null;
create unique index online_orders_payment on online_orders (gateway_payment_id);

-- Positive = mechanic owes the company; negative = the company owes the mechanic.
-- online = the customer paid the company; payout = the company paid the mechanic; refund = an online payment undone.
alter table commission_ledger drop constraint commission_ledger_kind_check,
  add constraint commission_ledger_kind_check check (kind in ('commission', 'settlement', 'adjustment', 'online', 'payout', 'refund'));
create unique index one_online_entry_per_job on commission_ledger (job_id, kind) where kind in ('online', 'refund');
