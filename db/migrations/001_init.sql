-- MechanicDost schema. Plain PostgreSQL 15+ with PostGIS; no provider-specific features.
-- Money is integer paise. Timestamps are timestamptz (stored in UTC, shown in IST).

-- Supabase publishes everything in "public", so extensions go in its "extensions" schema when there is one.
do $$
declare place text := case when to_regnamespace('extensions') is null then 'public' else 'extensions' end;
begin
  execute format('create extension if not exists postgis with schema %I', place);
  execute format('create extension if not exists pgcrypto with schema %I', place);
end $$;

create type user_role as enum ('driver', 'owner', 'mechanic', 'staff');
create type staff_role as enum ('admin', 'dispatcher', 'verifier', 'finance', 'sales');
create type lang as enum ('hi', 'en');
create type fault as enum ('engine', 'tyre', 'battery', 'clutch', 'brake', 'electrical', 'overheating', 'other');
create type vehicle_class as enum ('lcv', 'icv', 'mcv', 'hcv', 'trailer');
create type job_status as enum (
  'matching', 'no_supply', 'accepted', 'en_route', 'arrived', 'estimate_sent', 'estimate_approved',
  'repairing', 'work_done', 'completed', 'paid', 'closed', 'cancelled', 'tow_required', 'disputed');
create type attempt_response as enum ('pending', 'accepted', 'rejected', 'expired', 'lost');
create type kyc_status as enum ('not_submitted', 'pending', 'approved', 'refused');

-- People -------------------------------------------------------------------
create table users (
  id uuid primary key default gen_random_uuid(),
  phone text not null unique,
  name text,
  language lang not null default 'hi',
  roles user_role[] not null default '{}',
  push_token text,
  blocked_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  check (phone ~ '^\+91[6-9][0-9]{9}$' or deleted_at is not null)
);

create table otp_codes (
  id bigint generated always as identity primary key,
  phone text not null,
  code_hash text not null,
  attempts int not null default 0,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index on otp_codes (phone, created_at desc);

create table sessions (
  token_hash text primary key,
  user_id uuid not null references users on delete cascade,
  app text not null check (app in ('driver', 'mechanic', 'admin')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table staff (
  user_id uuid primary key references users on delete cascade,
  role staff_role not null,
  active boolean not null default true
);

create table consents (
  id bigint generated always as identity primary key,
  user_id uuid not null references users on delete cascade,
  purpose text not null,
  version text not null,
  granted boolean not null,
  created_at timestamptz not null default now()
);

create table mechanic_profiles (
  user_id uuid primary key references users on delete cascade,
  garage_name text,
  photo_id uuid,
  vehicle_number text,
  base geography(point, 4326),
  last_location geography(point, 4326),
  last_seen_at timestamptz,
  radius_km int not null default 25 check (radius_km between 1 and 50),
  skills fault[] not null default '{}',
  brands text[] not null default '{}',
  night_available boolean not null default false,
  tools text[] not null default '{}',
  holiday_until date,
  shift_start time,
  shift_end time,
  online boolean not null default false,
  missed_alerts int not null default 0,
  id_check kyc_status not null default 'not_submitted',
  skill_checked boolean not null default false,
  suspended_at timestamptz,
  upi_id text,
  rating_avg numeric(3, 2) not null default 0,
  rating_count int not null default 0,
  jobs_completed int not null default 0
);
create index mechanic_base_idx on mechanic_profiles using gist (base);
create index mechanic_location_idx on mechanic_profiles using gist (last_location);

create table kyc_documents (
  id uuid primary key default gen_random_uuid(),
  mechanic_id uuid not null references mechanic_profiles on delete cascade,
  kind text not null check (kind in ('pan', 'driving_licence', 'voter_id', 'address_proof', 'reference')),
  media_id uuid not null,
  status kyc_status not null default 'pending',
  refusal_reason text,
  reviewed_by uuid references users,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

-- Fleet ----------------------------------------------------------------------
create table fleets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references users,
  name text not null,
  approval_limit_paise bigint not null default 200000 check (approval_limit_paise >= 0),
  created_at timestamptz not null default now()
);

create table fleet_drivers (
  fleet_id uuid not null references fleets on delete cascade,
  driver_id uuid not null references users on delete cascade,
  added_at timestamptz not null default now(),
  primary key (fleet_id, driver_id)
);

create table preferred_mechanics (
  fleet_id uuid not null references fleets on delete cascade,
  mechanic_id uuid not null references mechanic_profiles on delete cascade,
  primary key (fleet_id, mechanic_id)
);

create table vehicles (
  id uuid primary key default gen_random_uuid(),
  registration text not null unique,
  fleet_id uuid references fleets,
  driver_id uuid references users,
  make text not null,
  model text,
  class vehicle_class not null,
  bs_stage text,
  created_by uuid not null references users,
  archived_at timestamptz,
  created_at timestamptz not null default now()
);

-- Pricing --------------------------------------------------------------------
create table settings (
  id boolean primary key default true check (id),
  wave_radii_km int[] not null default '{10,25,50}',
  wave_seconds int not null default 60 check (wave_seconds between 10 and 300),
  commission_bps int not null default 1500 check (commission_bps between 0 and 5000),
  night_start time not null default '21:00',
  night_end time not null default '06:00',
  night_fee_paise bigint not null default 30000,
  visit_base_paise bigint not null default 20000,
  visit_per_km_paise bigint not null default 1500,
  reapproval_bps int not null default 2000,
  location_retention_days int not null default 30,
  helpline text not null default ''
);
insert into settings default values;

create table rate_cards (
  fault fault not null,
  class vehicle_class not null,
  labour_min_paise bigint not null,
  labour_max_paise bigint not null,
  primary key (fault, class),
  check (labour_min_paise >= 0 and labour_max_paise >= labour_min_paise)
);

-- Jobs -----------------------------------------------------------------------
create table corridor_segments (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  highway text not null,
  name_en text not null,
  name_hi text not null,
  path geography(linestring, 4326) not null,
  live boolean not null default false
);

create sequence job_number_seq start 1001;
create table jobs (
  id uuid primary key default gen_random_uuid(),
  number bigint not null unique default nextval('job_number_seq'),
  client_key uuid not null unique,               -- makes a retried SOS safe
  driver_id uuid references users,
  vehicle_id uuid not null references vehicles,
  fleet_id uuid references fleets,
  created_by uuid not null references users,
  caller_phone text,
  status job_status not null default 'matching',
  fault fault not null,
  note text,
  location geography(point, 4326) not null,
  accuracy_m int,
  landmark text,
  segment_id uuid references corridor_segments,
  injury boolean not null default false,
  safe_spot boolean,
  loaded boolean,
  hazardous boolean not null default false,
  range_min_paise bigint not null,
  range_max_paise bigint not null,
  night boolean not null,
  eway_expires_at timestamptz,
  mechanic_id uuid references mechanic_profiles,
  arrival_code text not null,
  share_token text not null unique,
  wave int not null default 0,
  wave_ends_at timestamptz,
  eta_minutes int,
  distance_m int,
  risk_flags text[] not null default '{}',
  cancel_reason text,
  cancelled_by uuid references users,
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  arrived_at timestamptz,
  completed_at timestamptz,
  closed_at timestamptz,
  rework_of uuid references jobs
);
create index on jobs (status, wave_ends_at);
create index on jobs (driver_id, created_at desc);
create index on jobs (fleet_id, created_at desc);
create index on jobs (mechanic_id, created_at desc);
create index jobs_location_idx on jobs using gist (location);
-- One open job per truck, and per mechanic.
create unique index one_open_job_per_vehicle on jobs (vehicle_id)
  where status not in ('paid', 'closed', 'cancelled', 'tow_required', 'disputed');
create unique index one_open_job_per_mechanic on jobs (mechanic_id)
  where mechanic_id is not null and status in
    ('accepted', 'en_route', 'arrived', 'estimate_sent', 'estimate_approved', 'repairing', 'work_done');

create table job_events (
  id bigint generated always as identity primary key,
  job_id uuid not null references jobs on delete cascade,
  type text not null,
  actor_id uuid references users,
  data jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index on job_events (job_id, id);

create table dispatch_attempts (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references jobs on delete cascade,
  mechanic_id uuid not null references mechanic_profiles on delete cascade,
  wave int not null,
  manual boolean not null default false,
  distance_m int not null,
  eta_minutes int not null,
  response attempt_response not null default 'pending',
  reject_reason text,
  notified_at timestamptz not null default now(),
  responded_at timestamptz,
  unique (job_id, mechanic_id)
);
create index on dispatch_attempts (mechanic_id, response);

create table location_pings (
  id bigint generated always as identity primary key,
  job_id uuid not null references jobs on delete cascade,
  location geography(point, 4326) not null,
  created_at timestamptz not null default now()
);
create index on location_pings (job_id, created_at desc);

create table media (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references users,
  job_id uuid references jobs on delete cascade,
  kind text not null check (kind in
    ('fault_photo', 'voice_note', 'diagnosis', 'before', 'after', 'old_part', 'part', 'part_bill',
     'kyc', 'profile', 'evidence')),
  content_type text not null,
  storage_key text not null unique,
  size_bytes int not null,
  created_at timestamptz not null default now()
);
alter table mechanic_profiles add foreign key (photo_id) references media;
alter table kyc_documents add foreign key (media_id) references media;

create table messages (
  id bigint generated always as identity primary key,
  job_id uuid not null references jobs on delete cascade,
  sender_id uuid not null references users,
  body text,
  media_id uuid references media,
  created_at timestamptz not null default now(),
  check (body is not null or media_id is not null)
);
create index on messages (job_id, id);

create table audits (
  job_id uuid primary key references jobs on delete cascade,
  result text not null check (result in ('ok', 'issue')),
  note text,
  audited_by uuid not null references users,
  created_at timestamptz not null default now()
);

-- Money ----------------------------------------------------------------------
create table estimates (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references jobs on delete cascade,
  version int not null,
  labour_paise bigint not null check (labour_paise >= 0),
  visit_paise bigint not null check (visit_paise >= 0),
  night_paise bigint not null check (night_paise >= 0),
  parts_paise bigint not null check (parts_paise >= 0),
  total_paise bigint generated always as (labour_paise + visit_paise + night_paise + parts_paise) stored,
  note text,
  status text not null default 'sent' check (status in ('sent', 'approved', 'rejected', 'replaced')),
  needs_owner boolean not null,
  decided_by uuid references users,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  unique (job_id, version)
);

create table estimate_parts (
  id uuid primary key default gen_random_uuid(),
  estimate_id uuid not null references estimates on delete cascade,
  name text not null,
  quantity int not null check (quantity > 0),
  unit_paise bigint not null check (unit_paise >= 0),
  photo_id uuid references media,
  bill_id uuid references media
);

create table payments (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references jobs,
  kind text not null default 'job' check (kind in ('job', 'visit_fee')),
  method text not null check (method in ('upi', 'cash')),
  amount_paise bigint not null check (amount_paise > 0),
  reference text,
  paid_by uuid references users,
  payer_confirmed_at timestamptz,
  mechanic_confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (job_id, kind)
);

-- Append-only. Positive = mechanic owes the platform; negative = settled or credited.
create table commission_ledger (
  id bigint generated always as identity primary key,
  mechanic_id uuid not null references mechanic_profiles,
  job_id uuid references jobs,
  kind text not null check (kind in ('commission', 'settlement', 'adjustment')),
  amount_paise bigint not null,
  note text,
  created_by uuid references users,
  created_at timestamptz not null default now()
);
create unique index one_commission_per_job on commission_ledger (job_id) where kind = 'commission';

create sequence invoice_seq;
create table invoices (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  job_id uuid not null unique references jobs,
  estimate_id uuid not null references estimates,
  total_paise bigint not null,
  issued_at timestamptz not null default now()
);

-- Trust ----------------------------------------------------------------------
create table ratings (
  job_id uuid not null references jobs on delete cascade,
  from_user uuid not null references users,
  to_user uuid not null references users,
  score int not null check (score between 1 and 5),
  details jsonb not null default '{}',
  comment text,
  voice_id uuid references media,
  created_at timestamptz not null default now(),
  primary key (job_id, from_user)
);

create table disputes (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references jobs,
  raised_by uuid not null references users,
  kind text not null check (kind in ('same_fault', 'wrong_bill', 'behaviour', 'payment', 'other')),
  description text not null,
  status text not null default 'open' check (status in ('open', 'resolved')),
  resolution text,
  adjustment_paise bigint not null default 0,
  resolved_by uuid references users,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

create table audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid references users,
  action text not null,
  entity text not null,
  entity_id text,
  data jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create table notifications (
  id bigint generated always as identity primary key,
  user_id uuid references users on delete cascade,
  phone text,
  channel text not null check (channel in ('push', 'sms', 'voice')),
  template text not null,
  data jsonb not null default '{}',
  status text not null default 'queued' check (status in ('queued', 'sent', 'failed')),
  attempts int not null default 0,
  error text,
  send_after timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index on notifications (send_after) where status = 'queued';

-- CRM ------------------------------------------------------------------------
create table leads (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('mechanic', 'fleet')),
  name text not null,
  phone text not null,
  city text,
  details jsonb not null default '{}',
  source text not null default 'website',
  stage text not null default 'new' check (stage in ('new', 'contacted', 'interested', 'onboarding', 'won', 'lost')),
  assigned_to uuid references users,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on leads (stage, created_at desc);

create table lead_activities (
  id bigint generated always as identity primary key,
  lead_id uuid not null references leads on delete cascade,
  kind text not null check (kind in ('note', 'call', 'task', 'stage')),
  body text not null,
  due_at timestamptz,
  done_at timestamptz,
  created_by uuid references users,
  created_at timestamptz not null default now()
);
