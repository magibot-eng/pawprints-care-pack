# Next sprint: accounts, campaigns, collections and shared standings

Design for review, **not implemented cloud functionality**. The local prototype must label its local-only state honestly until these acceptance tests pass.

## Product rules

1. One active campaign lasts 7–14 days; start with ten. Give it explicit start/end timestamps and a timezone. Discovery can refresh but the campaign's card IDs and point rules remain immutable after activation.
2. New campaign standings begin at zero. The user's collection persists across campaigns; old cards and dated stories are not deleted at campaign end.
3. Free pack access works signed out. A visitor may create an account to save their collection across devices. Do not require payment, donation, email sharing or a charity employee to enter data.
4. Score unique discoveries, not money, need or social-platform impression claims. Start at ten points for a first card in a campaign; duplicates give no additional points. Cosmetic finishes may add a disclosed fixed collection bonus if introduced, but rules must be visible before opening.
5. Do not award points merely for opening the share sheet or copying a link: those do not prove a new person saw it. A real referral requires a distinct authenticated participant and a qualifying unique discovery, with self-referrals blocked.
6. Public profiles/leaderboard are opt-in. A private profile still has a permanent collection. Never expose email, auth IDs, donation claims or detailed activity history in standings.

## Gen 3 implementation path

Use built-in Amplify sign-in/Postgres/Data API, not separate Cognito/DynamoDB by habit. Initialize locally with `aws amplifygen3 local backend add` (or `local init --type fullstack`) and Docker/Finch; this preserves the app shape but configuration must be reviewed after scaffolding. It installs `@aws-amplifygen3/backend-client-js`; do not guess package versions. Add a normal dev-server script before `local run`.

Create migrations with `aws amplifygen3 local migration create --description "campaign collections"`, then apply and test locally. Commit only `migrations/`, app/config and code, not `.secrets/`, `amplify.local.json`, `.env*` or `.amplify/`.

Browser SDK: `createClient(backendUrl, publishableKey)` with the two generated deployment values inlined at build. The publishable key is client-safe only because grants/RLS enforce access. `createClientFromEnv()` is server-only. Each SDK query resolves with an `error` field; a policy-filtered empty result is not an exception.

## Data model and access

| Table | Essential fields | Client access |
|---|---|---|
| `profiles` | `id` = auth user text ID, display name, public opt-in, created time | Owner read/update. Public display name goes into a deliberately limited public representation only. |
| `campaigns` | ID, title, start/end, source manifest version, score-rule version, status | Read published campaign data only; admin writes. |
| `cards` | ID, campaign ID, original case ID/URL, checked time, text/photo provenance, finish | Read published campaign cards only; ingestion/admin writes. |
| `pack_openings` | UUID, owner ID, campaign ID, server-selected card IDs, idempotency key, timestamp | Owner read. Trusted server inserts/validates; no arbitrary browser issuance. |
| `collection_cards` | UUID, owner ID, card ID, first-acquired time | Owner read, public limited view only on opt-in; no browser edits to ownership or rarity. Unique `(owner_id, card_id)`. |
| `point_events` | UUID, owner ID, campaign ID, card ID, rule version, points, event type | Owner read. Server writes only. Unique `(owner_id, campaign_id, card_id, event_type)` prevents replay. |
| `campaign_standings` | campaign ID, public profile slug/name, computed score, tie-break key | Dedicated safe public projection for opted-in members; trusted aggregation writes. |

Enable RLS explicitly on every table. Write grants and policies in the same migration. Owner checks use `owner_id = (select auth.uid())`; owner IDs are text, not assumed UUIDs. An UPDATE policy needs SELECT as well, with both USING and WITH CHECK. No anonymous access to private collection rows. Do not fix failures by disabling RLS or broadly exposing private rows. A view uses `security_invoker = true`; a view cannot become a back door to private profiles.

The browser never supplies authoritative points, campaign end time, rarity, “donated” amount or opening outcomes. A trusted server action verifies the authenticated session and campaign time; creates one idempotent pack opening and grants unique cards/points in one transaction. Use database uniqueness as the final duplicate guard. A request nonce alone without a uniqueness constraint is insufficient. Rank ties use the documented stable rule, not client clock. Rate-limit the server endpoint even on Basic, which does not provide configurable WAF rate rules.

## Fresh source pipeline

Keep ingestion separate from users. A cache refresh discovers public case facts and image references, then stages the next campaign. It cannot mutate an active pack's issuance manifest. Store last-success and last-attempt timestamps separately, plus the source checksum. If fetch/parser fails, serve the last-good snapshot and make the freshness state visible. No arbitrary URL input or unrestricted image proxy; allowlist HTTPS host/path, cap bytes/concurrency, and never execute source HTML.

A public photo deployment needs its recorded usage scope. Until then the build can demonstrate fetching the live photo reference and real story privately while public output uses an original illustration. Do not silently substitute an illustration while labelling it as that animal's real photograph.

## Sharing

Native Web Share where supported, clipboard fallback otherwise. Generate an ordinary campaign or card URL with a small share preview, not a screenshot of private profile data. Show success only after the share/copy operation succeeds. A user can cancel without losing reveal position. Keep source appeal accessible alongside the app share; never imply sharing donated money.

## Acceptance tests before calling this an account platform

- User A saves cards, signs out, signs in on a second clean browser and sees the same collection.
- User B and anonymous requests cannot read/write A's private rows or change A's owner ID.
- Direct requests cannot award arbitrary points, inject card IDs or double-redeem a replayed opening.
- Parallel requests produce exactly one point event for the same card/campaign.
- The server rejects new openings at campaign end while old collections remain visible.
- A new campaign resets its standings without overwriting the previous campaign.
- An opted-out profile never appears in public standings or share previews.
- Password reset, verification, expired sessions, offline errors and deletion UX are tested.
- No payment or inferred donation amount enters the leaderboard.

Sources: [AWS agent deployment/backend workflow](https://docs.aws.amazon.com/amplify/latest/userguide/deploy-with-ai-agents.html). Implementation specifics were also checked against the installed official `aws-amplify` v3 references for backend start, client SDK, grants and RLS, and policy testing on 2026-12-08. This document is design, not evidence those tests have run.
