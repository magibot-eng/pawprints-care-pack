# Original V1 schema and local SQL checks

Historical design notes, not current deployment instructions. Do not install V1 by itself. Use the [backend guide](../backend/README.md) for the full migration chain and the [preview record](preview-release.md) for observed cloud state.

## What works in the staged SQL

- A published campaign lasts 7–14 days, with exactly five pinned public case records and no overlapping published periods. The database freezes the campaign and cards on publication.
- A signed-in account can save one pack per campaign. The RPC derives its account from the session, not a client ID, and issues the five pinned cards with a server timestamp. The owner's locked profile row plus unique constraints serialize repeat opens; five unique point grants survive retries without duplication.
- `open_campaign_pack(p_campaign_id,p_idempotency_key)` returns opening ID, campaign ID, ordered cards, the opening's point total (legacy field `new_points`) and `points_awarded_this_call`. A retry with the original UUID after the deadline retrieves that opening without awarding points; a new request after the deadline is rejected.
- Collection records survive campaign close. Other signed-in users and anonymous users cannot read an owner's collection, point ledger or profile. Collection browsing can join the owner rows to public campaign cards by campaign/ID.
- Standings are a minimal public projection of opted-in profiles. The UI should label a display name as a **public pseudonym** before consent. No auth ID, email, internal case status or donor/payment data appears there. Opt-out removes all public rows synchronously; authenticated users cannot flip consent by direct table update.
- No browser can grant itself cards, assign arbitrary points, publish a pack or alter standings. The two authenticated RPCs have fixed operations and resolve the user from trusted session context, with a pinned search path; direct owner access still follows RLS.

### Reproduce the SQL checks

Install PGlite in an isolated temporary prefix, then run:

```sh
tmp="$(mktemp -d)"
npm install --prefix "$tmp" --no-audit --no-fund @electric-sql/pglite@0.6.3
PGLITE_MODULE="$tmp/node_modules/@electric-sql/pglite/dist/index.js" node backend/test-sql.mjs
```

The local suite passed publication freeze, anonymous denial, two-user RLS isolation, rejection of expired/future opens, a five-card/50-point earn, same/new nonce retry without added points, and leaderboard opt-in/opt-out. It mocks Amplify's `auth.uid()` result using a Postgres session setting. It does **not** test actual JWT verification, OTP, hosted network or load. Public go-live still needs account deletion/retention UX, abuse-rate checks and hosted sign-in QA.

Official references: [AWS Amplify backend setup](https://docs.aws.amazon.com/amplify/latest/userguide/deploy-with-ai-agents.html), [Auth config](https://docs.aws.amazon.com/amplify/latest/userguide/backend-auth-config.html), [Passwordless sign-in](https://docs.aws.amazon.com/amplify/latest/userguide/backend-auth-passwordless.html), [Basic limits](https://docs.aws.amazon.com/amplify/latest/userguide/pricing.html).
