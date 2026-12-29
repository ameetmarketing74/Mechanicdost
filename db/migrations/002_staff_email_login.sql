-- CRM staff sign in with email and password. Drivers and mechanics keep their mobile number and code.
alter table staff
  add column email text unique check (email = lower(email)),
  add column password_hash text,
  add column login_tries int not null default 0,
  add column login_tries_since timestamptz not null default now();
-- Staff may have no mobile number. Drivers and mechanics always do, because they sign in with it.
alter table users alter column phone drop not null;
alter table users add check (phone is not null or roles <@ '{staff}');
