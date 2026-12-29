# Block and report in the chat

**Status:** built for Google Play's user generated content policy. Needs migration `006_block_and_report.sql`.

- Server: `services/api/src/safety.ts`; routes `/jobs/:id/chat`, `/block`, `/report` and `/me/blocks` in `routes/jobs.ts`; `/admin/user-reports` in `routes/admin.ts`.
- Apps: `packages/md_core/lib/src/chat.dart` (menu, flag, closed chat) and `safety.dart` (report form, blocked people).
- CRM: `app/(desk)/user-reports`, for dispatchers and admins. Only an admin can close an account there.
- A block works both ways. `blockedPair` in `dispatch.ts` keeps the pair apart in the search, warranty calls, manual assignment and late accepts. An owner's block covers the whole fleet.
- A job they already share goes on: steps, calls and payment work, only messages stop, and dispatchers are told. The sender sees that the chat is closed, so no message is lost silently.
- The apps read `/jobs/:id/chat`. `/jobs/:id/messages` shows everything and is for staff only.
- Terms are accepted on the consent screen since consent version 2. People who agreed to version 1 are asked again.
- Staff hear about reports and blocks through `/admin/alerts` and `components/desk-alerts.tsx` in the CRM.
- Not covered: the note a driver adds when sending a bill to an owner still arrives after a block.
