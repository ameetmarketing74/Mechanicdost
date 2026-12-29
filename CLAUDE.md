# MechanicDost (com.ameetpandey.mechanicdost, com.ameetpandey.vendormechanicdost)

Highway breakdown help for Indian truck drivers: driver app, mechanic app, website, CRM, API. Hindi and English.

## Stack
- Flutter 3.50 (Android), Next.js 16 (website, CRM), Node 22 + Fastify + TypeScript API and worker, Postgres 16/17 + PostGIS (Supabase in production)

## Layout
- `apps/driver`, `apps/mechanic` Flutter apps; `packages/md_core` their shared code
- `apps/website`, `apps/admin` Next.js; `packages/web` shared code
- `services/api` API (:4000) and worker; `db/migrations` SQL
- `docs/CONNECT.md` live services. Long docs: grep, never read whole.

## Commands
- Run on this PC with the phone on USB: `sh .local/start.sh` (local PGlite database on :55432, API, worker, `adb reverse`)
- Website / CRM: `npm run dev --workspace mechanicdost-website` (:3000), `mechanicdost-admin` (:3001)
- API tests: `cd services/api && TEST_DATABASE_URL='postgres://...?application_name=md_test' npx vitest run --hookTimeout 60000 2>&1 | tail -30`
- Apps: `flutter analyze 2>&1 | tail -30`, `flutter test`
- Phone build: `flutter build apk --debug --target-platform android-arm64 --dart-define=API_URL=http://127.0.0.1:4000 --dart-define=WEBSITE_URL=http://127.0.0.1:3000 2>&1 | tail -20`

## Rules
- Node older than 22.18 needs `NODE_OPTIONS=--experimental-strip-types`.
- Demo logins are in README; in the apps use Continue with Google and `<number>@example.com` (test login, refused in production; needs `TEST_LOGIN=on` when `FIREBASE_PROJECT_ID` is set). Never put demo data in the Supabase database.
- Typing with `adb shell input text` drops digits. Tap the phone's own keyboard instead (`.local/phone.py`, `num:`).
- The test phone is a personal phone. Only touch the MechanicDost apps.
- Money is whole paise. Prices, commission and timings are changed in the CRM, not in code.

## Feature notes
- Handover notes live in `docs/features/` (index: `docs/features/README.md`). Read only the note for the feature you're working on.
