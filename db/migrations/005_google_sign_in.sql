-- Drivers and mechanics sign in with Google through Firebase. They type their mobile number, so nobody has checked it.
alter table users
  add column firebase_uid text unique,
  add column email text,                       -- of the Google account, so support can tell people which one they used
  add column phone_verified_at timestamptz,    -- set only by a login code sent to the number
  -- Lets one person take over a record that already has their number, for example a driver added by a truck owner.
  add column join_code_hash text,
  add column join_code_tries int not null default 0,
  add column join_code_expires_at timestamptz;

-- Everyone who has signed in to an app so far did it with a code on their phone.
update users u set phone_verified_at = u.created_at
  where phone is not null and exists (select 1 from sessions s where s.user_id = u.id and s.app <> 'admin');

-- Someone new has no number between signing in and typing it. The API lets them do nothing else in the meantime.
alter table users drop constraint users_check1,
  add constraint users_phone_or_google check (phone is not null or firebase_uid is not null or roles <@ '{staff}');
