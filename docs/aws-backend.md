# AWS backend: implementation and activation

**Local SQL verified. Cloud backend not enabled.** AWS Amplify Gen 3 Basic already has a managed Postgres, Auth and Data API allowance; no separate Cognito, Lambda, paid hosting or payment service is required for this milestone. The current static preview remains usable without a backend.

## What works in the staged SQL

- A published campaign lasts 7–14 days, with exactly five pinned public case records and no overlapping published periods. The database freezes the campaign and cards on publication.
- A signed-in account can save one pack per campaign. The RPC derives its account from the session, not a client ID, and issues the five pinned cards with a server timestamp. The owner's locked profile row plus unique constraints serialize repeat opens; five unique point grants survive retries without duplication.
- `open_campaign_pack(p_campaign_id,p_idempotency_key)` returns opening ID, campaign ID, ordered cards, the opening's point total (legacy field `new_points`) and `points_awarded_this_call`. A retry with the original UUID after the deadline retrieves that opening without awarding points; a new request after the deadline is rejected.
- Collection records survive campaign close. Other signed-in users and anonymous users cannot read an owner's collection, point ledger or profile. Collection browsing can join the owner rows to public campaign cards by campaign/ID.
- Standings are a minimal public projection of opted-in profiles. The UI should label a display name as a **public pseudonym** before consent. No auth ID, email, internal case status or donor/payment data appears there. Opt-out removes all public rows synchronously; authenticated users cannot flip consent by direct table update.
- No browser can grant itself cards, assign arbitrary points, publish a pack or alter standings. The two authenticated RPCs have fixed operations and resolve the user from trusted session context, with a pinned search path; direct owner access still follows RLS.

### Activation checklist

1. Sign into the intended AWS account with temporary, scoped access and verify Amplify Basic. Keep cloud deployment in preview until there is approved production release scope.
2. In a clean worktree, run `aws amplifygen3 local backend add`. Inspect generated files and verify frontend build/settings are preserved. This project currently leaves that config unchanged. Use Docker/Finch for `aws amplifygen3 local run`.
3. Generate a new migration using `aws amplifygen3 local migration create --description "Pawprints campaign accounts"`; copy the reviewed SQL file into that migration. Do not overwrite an already applied migration. Run `aws amplifygen3 local migration apply` and check the migration list.
4. Enable email OTP explicitly under `backend.auth.plugins.emailOtp.enabled`; give Auth app name `Pawprints` and preserve the supported email/password default if adding a full auth config. Use exact trusted origins only. Test email delivery in local Mailpit first. Keep the same settings in preview and check the applied config before calling cloud auth done.
5. The app initializes `createClient(backendUrl, publishableKey)` from the Amplify-generated `AMPLIFY_BACKEND_URL` and `AMPLIFY_BACKEND_PUBLISHABLE_KEY`. The **publishable** key is allowed client-side with RLS; AWS credentials, provider secrets and database passwords are not. A user signs in with the AWS email OTP SDK, then the app reads their profile, inserts `{display_name}` if missing, or updates only `display_name` if existing. Do not upsert `id`, because UPDATE on the primary key is deliberately not granted.
6. Generate an explicit-date seed for local testing, inspect it, and apply as the campaign operator rather than an end-user. Do not schedule a real campaign by changing the local test clock:

   ```sh
   node backend/make-campaign-seed.mjs 2027-01-04T09:00:00-08:00 10 "QA Care Pack" > /tmp/pawprints-qa-seed.sql
   ```

7. Test in two clean browser profiles plus signed out via the **real Amplify Data API**, not only an administrative SQL shell. Confirm cross-device access, expired sessions, response shape, auth retries, close boundary, opt-out and no leaked photo URLs. Confirm same-origin or explicitly trusted cross-origin settings from the Amplify preview. Direct browser requests must fail to write private tables. Validate 429/retry handling before public launch. Do not present accounts as live before these checks.

### Reproduce the SQL checks

Install PGlite in an isolated temporary prefix, then run:

```sh
tmp="$(mktemp -d)"
npm install --prefix "$tmp" --no-audit --no-fund @electric-sql/pglite@0.6.3
PGLITE_MODULE="$tmp/node_modules/@electric-sql/pglite/dist/index.js" node backend/test-sql.mjs
```

The local suite passed publication freeze, anonymous denial, two-user RLS isolation, rejection of expired/future opens, a five-card/50-point earn, same/new nonce retry without added points, and leaderboard opt-in/opt-out. It mocks Amplify's `auth.uid()` result using a Postgres session setting. It does **not** test actual JWT verification, OTP, hosted network or load. Public go-live still needs account deletion/retention UX, abuse-rate checks and hosted sign-in QA.

Official references: [AWS Amplify backend setup](https://docs.aws.amazon.com/amplify/latest/userguide/deploy-with-ai-agents.html), [Auth config](https://docs.aws.amazon.com/amplify/latest/userguide/backend-auth-config.html), [Passwordless sign-in](https://docs.aws.amazon.com/amplify/latest/userguide/backend-auth-passwordless.html), [Basic limits](https://docs.aws.amazon.com/amplify/latest/userguide/pricing.html).
