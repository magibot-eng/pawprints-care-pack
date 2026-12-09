# Local operator pack studio

Private, terminal-only review workflow; it is not a hosted endpoint. It does not authenticate users, publish a pack, mutate AWS, redistribute images, or process payments. Run it as an authorized local OS user. Do not expose a terminal or the existing loopback review service to untrusted users.

## Workflow

1. Inspect first (public HTTPS, same-origin only, robots check, bounded fetches; no model invocation):

   `python3 backend/operator/studio.py inspect https://charity.example.org/stories/`

2. Produce a draft (prompts for `GENERATE`; up to three Bedrock calls, potentially chargeable). The CLI needs AWS CLI credentials, region and Bedrock model access already configured. Never paste keys or logs into the review:

   `python3 backend/operator/studio.py draft https://charity.example.org/stories/ --output /private/path/draft.json`

3. Review one candidate at a time against the printed original link and evidence; select 5–12, edit titles/stories, explicitly confirm source use and each card, and declare image rights. Images are references only and are not fetched or copied into the export. The confirmation is the operator's declaration, not proof of permission. If fewer than five candidates survive model validation, the tool stops; try a better listing. The five-card reveal is distinct from the larger edition roster.

   `python3 backend/operator/studio.py review /private/path/draft.json --out /private/path/review-001 --start 2027-01-04T09:00:00-08:00 --days 10`

4. The new, non-overwriting directory contains original and selected drafts, a byte-hash-bound approval, an audit manifest, and **offline.sql**. Files are created read-only to discourage accidental changes; they are not cryptographically tamper-proof, so compare the manifest hashes before any separate reviewed import. The SQL includes a publication update if an authorized operator later executes it; generating it does **not** execute or publish anything. Do not apply it without separate deployment review. SQL targets `campaign-schema.sql` followed by `pack-editions-v2.sql`. Database auth, import pipeline and hosted integration remain separate.

V1 CLI, five-card import, MCP, and review-service remain unchanged. This operator-only V2 extension reuses existing pinned public-IP fetcher, source extraction, evidence validation and V1 importer checks (including cross-batch duplicates). It limits crawling to 15 total observed pages, and a maximum 12 source rows, then generates batches of at most 5. A model may return fewer than requested. Human source authorization and specific image permissions still matter.

## Fixture-only tests

`PYTHONDONTWRITEBYTECODE=1 python3 backend/operator/test_studio.py`

For the local PostgreSQL engine integration test, install PGlite separately in a throwaway test environment and set `PGLITE_MODULE` to its absolute module path:

`PGLITE_MODULE=/absolute/path/to/pglite/dist/index.js node backend/operator/test-db.mjs`

The fixtures do not call Bedrock or access charity sites. Existing service auth remains deliberately separate: it rejects browser clients and this terminal uses the guarded generator directly; no API endpoint or bearer secret is exposed.

## Preview handoff (no cloud execution)

Use the offline [Bedrock → Amplify runbook](../../docs/bedrock-integration.md). The older V3 RPC hard-codes **nine** candidate stories, so a reviewed five-, eight-, ten- or twelve-card archive remains local; it is not replayable through the deployed pack flow. The preflight emits a cloud command only for a verified nine-card archive; generating that command never calls AWS.

```sh
PGLITE_MODULE=/absolute/path/to/pglite/dist/index.js node backend/operator/test-amplify-preflight.mjs
```

For the reusable V4 starter, convert the approved archive with [the charity deploy guide](../../docs/charity-deploy.md), then use the deployment-pinned preflight with `--v4`. The nine-case-only restriction applies to the older V3 preview, not to V4.
