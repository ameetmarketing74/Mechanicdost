# MechanicDost

Highway breakdown help for Indian truck drivers. A driver presses SOS, nearby checked mechanics get a loud alert, one accepts, sends an estimate, repairs the truck and is paid directly.

| Folder | What it is |
| --- | --- |
| `apps/driver` | Flutter app for drivers and truck owners, `com.ameetpandey.mechanicdost` |
| `apps/mechanic` | Flutter app for mechanics, `com.ameetpandey.vendormechanicdost` |
| `apps/website` | Public website in Hindi and English (Next.js) |
| `apps/admin` | CRM for the operations team (Next.js) |
| `services/api` | API and dispatch worker (Node 22, TypeScript, Fastify) |
| `db/migrations` | Postgres 16 + PostGIS tables |
| `packages/md_core`, `packages/web` | Shared Flutter code, shared web code |
| `store`, `tools/store` | Play Store texts and pictures, and the scripts that make them ([guide](docs/PLAY_STORE.md)) |
| `tools/screenshots` | Pictures of every screen, and the end-to-end check |

To connect the real database, hosting, SMS, notifications, maps and Play Store, follow [docs/CONNECT.md](docs/CONNECT.md).

## Run it on a computer

You need Node 22.18 or later, Postgres 16 with PostGIS, and Flutter 3.50 or later.

```sh
createdb md && export DATABASE_URL=postgres://localhost/md
npm install && npm install --prefix services/api
cd services/api
npm run migrate
npm run seed -- --demo   # demo people, trucks and jobs
npm start            # API on :4000
npm run worker       # in a second terminal: alerts, reminders, clean-up
```

```sh
npm run dev --workspace mechanicdost-website   # http://localhost:3000
npm run dev --workspace mechanicdost-admin     # http://localhost:3001
cd apps/driver && flutter run                  # Android emulator reaches the API on 10.0.2.2:4000
cd apps/mechanic && flutter run
```

The CRM opens with `admin@example.com` and the password `mechanicdost-demo`. In the apps, choose Continue with Google and type the number below followed by `@example.com`, for example `9811000010@example.com`. This test login exists only while `NODE_ENV` is not `production`. When `FIREBASE_PROJECT_ID` is set on your computer, add `TEST_LOGIN=on` to keep it.

| Demo login | Who |
| --- | --- |
| 9811000001 | Truck owner with four trucks |
| 9811000010 to 9811000013 | Drivers: mechanic on the way, estimate waiting, no mechanic found, free |
| 9800000010 to 9800000015 | Mechanics: 9800000012 is free, 9800000015 waits for ID review |

## Checks

```sh
cd services/api && npm run typecheck && npm test                     # needs a database called md_test
npm run typecheck --workspaces --if-present
cd packages/md_core && flutter test
cd apps/driver && flutter analyze && flutter test
cd apps/mechanic && flutter analyze
node tools/screenshots/apps.mjs en screenshots b-repair              # one full repair through both apps
```

`tools/screenshots` needs `npm install --no-save playwright` and Chrome.

## Rules the code keeps

- Money is whole paise. Times are stored in UTC and shown in Indian time.
- Drivers and mechanics sign in with Google and type their mobile number. Nobody has checked that number, so it never opens an existing record without a join code.
- A mechanic sees the customer's number only while a job is open, and their live position is shared only on the way to a job.
- Work cannot start without an approved estimate. A total more than 20% above the approved one needs a new approval, and one above the owner's limit needs the owner.
- A job cannot be finished without a photo of the work, and a photo and bill for each part.
- A bill for an app job copies the approved estimate, so it can be lower but never higher. It is locked once a payment is recorded. A mechanic's own bills are cancelled, never deleted, and the CRM does not show them.
- A bill is paid online only when Cashfree's server confirms the amount to ours. What the browser says is never trusted. Cash and online payment of the same bill cannot both count: the later online one is held for a refund in the CRM.
- A positive balance means the mechanic owes the company commission. A negative one means the company owes the mechanic their share of online payments.
- GST is inside the prices and appears only when the mechanic has a GSTIN. Commission is on labour, visit and night fee, less any discount.
- Under warranty, the first alert goes only to the mechanic who did the repair, and their labour and visit are free.
- Prices, commission, alert timing and night hours are changed in the CRM, not in code.
