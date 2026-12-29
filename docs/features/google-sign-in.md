# Google sign-in and Firebase

**Status:** works against the test login; a real Firebase project has not been tried yet.

- App: `packages/md_core/lib/src/google.dart` (account list, Firebase token), `auth_flow.dart` (`SignInScreen`, `NumberScreen`), `push.dart`.
- Server: `services/api/src/connectors/google.ts` checks the token, `auth.ts` has `signInGoogle`, `setPhone`, `joinCode`.
- CRM: `components/sign-in-help.tsx`, used on Mechanics and Fleets and drivers.
- One Google account is one person in both apps. Sessions are ours; Firebase is used only to prove who signed in.
- A typed number is never proof. It opens an existing record only with a join code. `phone_verified_at` is set by SMS codes alone.
- Test login: `TEST_LOGIN`, refused when `NODE_ENV=production`. SMS login: `SMS_LOGIN=on`, needs a provider.
- `google-services.json` and the service account never go into git. Setup and fingerprints: `docs/CONNECT.md` step 5.
