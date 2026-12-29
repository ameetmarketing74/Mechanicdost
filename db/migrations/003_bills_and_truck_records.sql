-- Bills the mechanic writes, sending a bill to the truck owner, truck papers and service records,
-- repair warranty, mechanic expenses and announcements.

-- Bills ----------------------------------------------------------------------
-- A bill now keeps its own copy of the lines, so later changes elsewhere never alter it.
-- job_id is empty for a mechanic's own customers, who did not come through the app.
alter table invoices
  alter column job_id drop not null,
  alter column estimate_id drop not null,
  add column mechanic_id uuid references mechanic_profiles,
  add column items jsonb not null default '[]',
  add column discount_paise bigint not null default 0 check (discount_paise >= 0),
  add column buyer_name text,
  add column buyer_phone text,
  add column buyer_gstin text,
  add column registration text,
  add column seller_gstin text,
  add column gst_bps int not null default 0 check (gst_bps between 0 and 2800), -- already inside the prices
  add column warranty_days int not null default 0 check (warranty_days between 0 and 365),
  add column note text,
  add column paid_method text check (paid_method in ('upi', 'cash')),  -- own customers only
  add column paid_at timestamptz,                                      -- own customers only
  add column void_at timestamptz,
  add column share_token text not null unique default replace(gen_random_uuid()::text, '-', ''),
  add check ((job_id is null) = (estimate_id is null));

update invoices i set mechanic_id = j.mechanic_id, registration = v.registration, buyer_name = coalesce(f.name, d.name),
  items = jsonb_build_array(jsonb_build_object('kind', 'labour', 'quantity', 1, 'unit_paise', e.labour_paise))
    || coalesce((select jsonb_agg(jsonb_build_object('kind', 'part', 'name', p.name, 'quantity', p.quantity, 'unit_paise', p.unit_paise) order by p.name)
         from estimate_parts p where p.estimate_id = e.id), '[]')
    || jsonb_build_array(jsonb_build_object('kind', 'visit', 'quantity', 1, 'unit_paise', e.visit_paise))
    || case when e.night_paise > 0 then jsonb_build_array(jsonb_build_object('kind', 'night', 'quantity', 1, 'unit_paise', e.night_paise)) else '[]' end
from jobs j join vehicles v on v.id = j.vehicle_id left join fleets f on f.id = j.fleet_id left join users d on d.id = j.driver_id, estimates e
where j.id = i.job_id and e.id = i.estimate_id;
alter table invoices alter column mechanic_id set not null;
create index on invoices (mechanic_id, issued_at desc);

alter table mechanic_profiles add column gstin text, add column address text;

-- A driver sends a bill to the truck owner: to pay it, to pay the driver back, or only to keep.
create table bill_shares (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references invoices on delete cascade,
  sent_by uuid not null references users,
  to_user uuid references users,
  to_phone text,
  purpose text not null check (purpose in ('pay', 'refund', 'record')),
  note text,
  seen_at timestamptz,
  settled_at timestamptz,
  created_at timestamptz not null default now(),
  unique (invoice_id, sent_by),
  check (to_user is not null or to_phone is not null)
);
create index on bill_shares (to_user);
create index on bill_shares (to_phone);

-- Warranty: the same fault on the same truck, repaired free by the same mechanic.
alter table jobs add column warranty boolean not null default false;

-- Truck records --------------------------------------------------------------
alter table media drop constraint media_kind_check;
alter table media add constraint media_kind_check check (kind in
  ('fault_photo', 'voice_note', 'diagnosis', 'before', 'after', 'old_part', 'part', 'part_bill',
   'kyc', 'profile', 'evidence', 'vehicle_paper'));

create table vehicle_papers (
  id uuid primary key default gen_random_uuid(),
  vehicle_id uuid not null references vehicles on delete cascade,
  kind text not null check (kind in ('rc', 'insurance', 'fitness', 'pollution', 'permit', 'road_tax')),
  number text,
  expires_on date,
  media_id uuid references media,
  reminded_days int,  -- the last reminder sent, in days before the expiry
  updated_by uuid references users,
  updated_at timestamptz not null default now(),
  unique (vehicle_id, kind)
);
create index on vehicle_papers (expires_on);

create table vehicle_services (
  id uuid primary key default gen_random_uuid(),
  vehicle_id uuid not null references vehicles on delete cascade,
  kind text not null check (kind in ('engine_oil', 'greasing', 'tyres', 'brakes', 'battery', 'coolant', 'filters', 'other')),
  done_on date not null,
  odometer_km int check (odometer_km between 0 and 5000000),
  cost_paise bigint not null default 0 check (cost_paise >= 0),
  next_on date,
  note text,
  reminded boolean not null default false,
  created_by uuid references users,
  created_at timestamptz not null default now()
);
create index on vehicle_services (vehicle_id, done_on desc);
create index on vehicle_services (next_on) where not reminded;

-- Mechanic's own accounts ----------------------------------------------------
create table mechanic_expenses (
  id uuid primary key default gen_random_uuid(),
  mechanic_id uuid not null references mechanic_profiles on delete cascade,
  kind text not null check (kind in ('parts', 'fuel', 'tools', 'food', 'rent', 'other')),
  amount_paise bigint not null check (amount_paise > 0),
  spent_on date not null,
  note text,
  created_at timestamptz not null default now()
);
create index on mechanic_expenses (mechanic_id, spent_on desc);

-- Notes from the office, shown on the home screen of the apps ------------------
create table announcements (
  id uuid primary key default gen_random_uuid(),
  audience text not null check (audience in ('all', 'driver', 'mechanic')),
  title_hi text not null,
  title_en text not null,
  body_hi text not null,
  body_en text not null,
  ends_at timestamptz not null,
  created_by uuid references users,
  created_at timestamptz not null default now()
);
create index on announcements (ends_at);
