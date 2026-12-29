# Connect MechanicDost to real services

For the temporary set-up on Vercel, read [On Vercel](#on-vercel) first: it replaces steps 1 to 3.

Do these in order. Steps 1 to 5 put the product online. Steps 6 to 10 make it ready for the public.

## 1. Database

Any Postgres 16 or later with the PostGIS extension works. Choose the Mumbai region if the provider has one.

1. Create an empty database and turn on PostGIS.
2. Put its address in `DATABASE_URL`. If the provider gives a pooled and a direct address, use the direct one, because the worker uses row locks and long-lived connections.
3. From `services/api`, run `npm run migrate`, then `ADMIN_EMAIL=you@example.com npm run seed`, with the same `APP_SECRET` and `CRM_URL` as the API. It prints a one-time link where the first CRM administrator chooses a password. The link works for 24 hours, once the CRM is online. Run the command again for a new link, for example if the password is lost. Do not add `--demo` on the real database.

### On Supabase

Tested on Supabase's own Postgres 17 image. Do these instead of steps 1 and 2 above, then step 3.

1. Create a project in the Mumbai region, `ap-south-1`. The migration turns on PostGIS by itself, in the `extensions` schema.
2. In the dashboard, open **Connect** and copy the **Session pooler** address (port 5432). It works from any host. The direct address needs IPv6. Do not use the transaction pooler (port 6543) here; it is only for Vercel.
3. In Database settings, turn on **Enforce SSL**. On the server set `DATABASE_SSL=supabase` and leave `sslmode` out of the address. The connection is then encrypted and checked against Supabase's own certificate, which is in the code.
4. The session pooler allows 15 connections in total by default. Set `DATABASE_POOL_MAX` to 8 for the API and 4 for the worker.
5. After `npm run migrate`, turn off the **Data API** in the project settings. We do not use it.

Supabase puts every table on a public web API. `npm run migrate` closes that each time it runs: it turns on row level security with no policies and removes the web roles' access. If you ever create a table by hand, run it again.

Photos and ID documents are not in the database. They stay in `UPLOAD_DIR`, see step 2 below.

The apps never talk to the database. Only the API and the worker do, so changing the database later means changing one setting.

## 2. API and worker

Both run from `services/api`, with the settings listed in [.env.example](../.env.example).

- API: `node src/server.ts`. Health check: `/health`.
- Worker: `node src/worker.ts`. It must always be running, because it sends the alerts. Hosting that sleeps or only runs on request does not suit it.
- Files: `UPLOAD_DIR` must be a disk that survives restarts. It holds ID documents, so back it up and keep it private. Or use a private Supabase bucket: set `SUPABASE_URL` and `SUPABASE_SECRET_KEY`.
- If the host puts a proxy in front, keep one proxy only. The API trusts it for the visitor's address used in rate limits.

`services/api/Dockerfile` builds one image for both.

## 3. Website and CRM

Build with `apps/Dockerfile`, or on a Next.js host with `apps/website` and `apps/admin` as the project folders.

| Setting | Website | CRM | Meaning |
| --- | --- | --- | --- |
| `API_URL` | yes | yes | Address of the API, used by the server |
| `NEXT_PUBLIC_API_URL` | yes | | Public address of the API, used by forms and SMS links |
| `NEXT_PUBLIC_SITE_URL` | yes | | Real address. Search engines are blocked until it is set |
| `NEXT_PUBLIC_COMPANY_NAME` | yes | | Registered company name |
| `NEXT_PUBLIC_CONTACT_EMAIL` | yes | | Support email |
| `NEXT_PUBLIC_DRIVER_APP_URL`, `NEXT_PUBLIC_MECHANIC_APP_URL` | yes | | Play Store pages. Until set, the site says the app is coming |
| `NEXT_PUBLIC_MAP_TILES`, `NEXT_PUBLIC_MAP_CREDIT` | yes | yes | Map pictures, see step 7 |

`NEXT_PUBLIC_` values are fixed when the site is built, so rebuild after a change. After launch, send `/sitemap.xml` to Google Search Console.

## On Vercel

Temporary, until there is a server. Three Vercel projects come from this one repository, each with its own **Root Directory**. Their settings are in the `vercel.json` files: functions run in Mumbai, and only `main` is deployed. The business needs Vercel's Pro plan, because the free plan is for non-commercial use.

| Project | Root Directory | Address |
| --- | --- | --- |
| Website | `apps/website` | mechanicdost.ameetpandey.com |
| CRM | `apps/admin` | crm.mechanicdost.ameetpandey.com |
| API | `services/api` | api.mechanicdost.ameetpandey.com |

What is different from a server:

- **No worker.** The database calls the API instead: every 5 seconds when a search or message is due, and once a minute for the rest. An alert can leave up to about 5 seconds later than with the worker.
- **No disk.** Files go to a private Supabase bucket. The API refuses to start without it.
- **Files above 4.5 MB are refused** by Vercel. The apps shrink photos well below that.
- **Limits on repeated tries** are counted per running copy of the API, and all CRM sign-ins count as one caller. The limit per staff account (10 tries in 15 minutes) is in the database and works as before.

Settings for the API project, for **Production** only, marked Sensitive where secret:

| Setting | Value |
| --- | --- |
| `DATABASE_URL` (secret) | Supabase, Connect, **Transaction pooler**, port 6543, with the password filled in |
| `DATABASE_SSL` | `supabase` |
| `DATABASE_POOL_MAX` | `5` |
| `APP_SECRET` (secret) | a long random text. Keep a copy: it moves to the new server |
| `WEBSITE_URL`, `CRM_URL`, `PUBLIC_API_URL` | the three addresses, with `https://` |
| `CORS_ORIGINS` | the website and CRM addresses, with a comma between |
| `FIREBASE_PROJECT_ID` | the Firebase project ID |
| `FCM_SERVICE_ACCOUNT` (secret) | step 5.7 |
| `SUPABASE_URL` | `https://<ref>.supabase.co` |
| `SUPABASE_SECRET_KEY` (secret) | Supabase, Project Settings, API Keys, a secret key |
| `CASHFREE_...` (secret) | step 9 |

The website and CRM use the settings of step 3. Never add `TEST_LOGIN`.

Then:

1. In Supabase Storage, create a **private** bucket named `uploads`.
2. In the Supabase SQL editor, run [schedule.sql](../db/vercel/schedule.sql) with the API's address filled in.
3. For the first administrator, run `select background.call('admin-link', '{"email": "you@example.com"}');`, wait a few seconds, then `select content from net._http_response order by id desc limit 1;`. Open the link and choose a password. It works once, for 24 hours. Whoever has it can sign in, so do not share it.

**Moving to a server later:** set up steps 2 and 3 there with the same `APP_SECRET`, database and `SUPABASE_` settings, start the worker, run [stop.sql](../db/vercel/stop.sql), then point the subdomains at the server. The apps have the API address built in, so keep `api.mechanicdost.ameetpandey.com` working until every installed app is updated, even with a new domain.

## 4. SMS and calls

The apps sign in with Google (step 5), so SMS is not needed to go live. The launch is without SMS, and nothing in the apps, website or CRM promises one. What carries the news instead:

- Drivers, owners and mechanics: a notification, and the app itself. An owner approves an estimate in the app. If notifications are off on their phone, the driver is asked to call them.
- Mechanics: a loud notification for a new job. There is no automated call.
- Our own team: alerts at the top of every CRM page, with a sound. A dispatcher must keep the CRM open, because nothing reaches a closed browser.

When you connect SMS, name the provider's work in the privacy policy again (`apps/website/lib/legal.ts`).

To bring back login by mobile number and code as well, connect SMS and set `SMS_LOGIN=on`. The API refuses to start if it is on without a provider.

1. Register the company, the sender name and each message text on a DLT portal. This needs PAN and GST.
2. Choose an SMS provider that supports DLT and automated calls.
3. In `services/api/src/connectors/index.ts`, write one object with `send(phone, text, template)` and set it as `connectors.sms`. `template` names the message, so it can be matched to the DLT template id. All texts are in `src/notify.ts`.
4. For automated job calls and hidden numbers, do the same with `connectors.voice`. Without it, the Call button opens the normal dialler.

## 5. Firebase: Google sign-in and notifications

Order matters: turn on Google and add the fingerprints before you download the two files.

1. In the [Firebase console](https://console.firebase.google.com), create one project for both apps. Analytics is not needed.
2. Add two Android apps: `com.ameetpandey.mechanicdost` and `com.ameetpandey.vendormechanicdost`.
3. In Project settings, add these certificate fingerprints, SHA-1 and SHA-256, to both apps:
   - the debug key of each computer that builds for a phone: `cd apps/driver/android && ./gradlew signingReport`
   - the upload key, once it exists: `keytool -list -v -keystore <file> -alias <alias>`
   - Google Play's own key, once the app is in Play Console, from its App signing page. Google signs the app again, so without this sign-in fails for everyone who installs from Play.
4. In Authentication, Sign-in method, turn on **Google** and choose a support email. Leave the other methods off.
5. Download `google-services.json` for each app and save it in `apps/driver/android/app/` or `apps/mechanic/android/app/`. The build finds it by itself. Git ignores both files, because the repository is public. Download again after adding a fingerprint.
6. On the server, set `FIREBASE_PROJECT_ID` to the project ID, for the API. It is not secret.
7. For notifications, in Project settings, Service accounts, make a new private key and put the whole JSON on one line in `FCM_SERVICE_ACCOUNT`, for the API and the worker. **This one is secret**: whoever has it controls the Firebase project. Keep it only in the server's settings. With it the API also removes a person's sign-in from Firebase when they delete their account.
8. In Google Cloud, Google Auth Platform, Branding, fill in the app name, support email, website and privacy page. In Audience, publish the app, so that everyone can sign in and not only test users.

If sign-in opens and closes again after choosing an account, a fingerprint or package name is missing, or the file is older than the fingerprint.

**Mobile numbers are not checked.** With Google sign-in people type their own number, and no code goes to it. The rules that follow from that:

- A typed number never opens a record that already exists. A driver added by a truck owner needs the code the owner sends from the app. For everyone else, support makes one in the CRM, under Mechanics or Fleets and drivers, after calling the number.
- The same code moves an account to a new Google account, for someone who lost theirs. Only an administrator can do that.
- Somebody typed a number that is not theirs: an administrator removes it with Wrong number.
- Call every new mechanic on their number before approving their ID documents.
- A bill sent to a typed number opens from its link, and does not show up in the app of whoever typed that number.

## 6. Android apps

```sh
flutter build appbundle --release \
  --dart-define=API_URL=https://api.example.in \
  --dart-define=WEBSITE_URL=https://www.example.in \
  --dart-define=MAP_TILES=... --dart-define=MAP_CREDIT=...
```

Signing: create an upload key and `android/key.properties` in each app with `storeFile`, `storePassword`, `keyAlias` and `keyPassword`. Keep both out of the repository and in a safe place, because a lost key is hard to replace.

Play Console needs (the store texts, pictures and videos are in [PLAY_STORE.md](PLAY_STORE.md)):
- the privacy page `/en/privacy` and the account deletion page `/en/delete-account`
- a declaration, with a short video, for the mechanic app's location use while a job is active
- access for the reviewer: a Google account made for the review, with its number already added and, in the mechanic app, its documents approved. Write its email and password in Play Console, App access. `REVIEW_LOGIN` works only with `SMS_LOGIN=on`

`store-icon-512.png` in each app folder is the store icon.

## 7. Maps

- Pictures: the code uses OpenStreetMap's public tiles, which are for development only. Choose a paid tile provider and set `MAP_TILES` (Flutter) and `NEXT_PUBLIC_MAP_TILES` (web) to its address, with the credit line it asks for. Check that it shows India's borders as Indian law requires.
- Road distance and arrival time: turn on the Google Routes API and set `GOOGLE_MAPS_KEY`. If Google cannot be reached, the API uses an estimate, so alerts still go out.

## 8. In the CRM, before the first real job

- Settings: helpline number, commission, visit fee, night hours.
- Bills: ask an accountant to check the GST lines and the bill numbers before the first real bill.
- Rate card: the starting prices are placeholders. Replace them with real quotes from the first highway. The website shows them too.
- Coverage: the first three stretches cover Delhi to Jaipur.
- Mechanics: approve ID documents and skills. A mechanic cannot go online before that.

## 9. Online payment with Cashfree

Drivers and owners pay the bill of an app job on its web page, by UPI, card or net banking. Cash always stays available. Until the keys are set, customers pay the mechanic directly, as before. The keys belong in the settings of the server, for both the API and the worker. Never put them in the apps, the website, this repository or a chat.

**Test first**

1. In the Cashfree dashboard, switch to the test environment and create API keys under Developers.
2. On the server set `CASHFREE_APP_ID`, `CASHFREE_SECRET_KEY`, `CASHFREE_MODE=sandbox` and `PUBLIC_API_URL`, then restart the API and the worker.
3. Under Developers, Webhooks, add `<PUBLIC_API_URL>/v1/webhooks/cashfree` with version `2026-01-01` and these events: success payment, failed payment, user dropped payment, refund.
4. Pay a bill with [Cashfree's test details](https://www.cashfree.com/docs/payments/online/resources/sandbox-environment). It appears in the CRM under Payments, Online payments. Refund it there as well.

**Go live**

1. Under Developers, Whitelisting, add the website address. Cashfree looks for contact, terms and refund pages, and services with prices in rupees. The website has these pages, but the legal texts are drafts, see step 10.
2. Put the production keys on the server, set `CASHFREE_MODE=production`, and add the same webhook in the production environment.
3. Pay one small real bill and refund it.

**The mechanic's share**

Online money comes to the company. In the CRM, Settings, Online payments, choose how the mechanic's share travels:

- We pay them and record it: the CRM shows what each mechanic is owed and their UPI ID. This is the default and needs nothing from Cashfree. The CRM records a payout but does not send money.
- Cashfree Easy Split sends it: ask Cashfree to turn on Easy Split, add each mechanic as a vendor in their dashboard, and enter the vendor ID under Payments. A mechanic without a vendor ID stays on the first way.

Ask Cashfree and an accountant which one fits your registration before going live. Holding other people's money can bring RBI payment aggregator rules and GST duties. In both ways the company carries Cashfree's fee.

A payment notice that gets lost is not a problem: the worker asks Cashfree about every open payment until it ends. Visit fees for cancelled jobs and a mechanic's bills to their own customers are not paid online.

## 10. Legal

The privacy, terms, refund and deletion pages in `apps/website/lib/legal.ts` are drafts of how the product works today. A lawyer has to review them. Add the registered company, address and grievance officer.
