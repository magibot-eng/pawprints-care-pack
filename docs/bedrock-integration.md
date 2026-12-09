# Bedrock → reviewed edition → Amplify preview

## What is wired

Pawprints has two different surfaces. A **trusted local operator** uses the Bedrock draft tool and approves publication data. The **existing Amplify app** consumes published editions via its normal account/shop views for known case IDs. Unfamiliar charity stories work at the database RPC layer but are not fully wired to browser rendering yet. There is no public generate-from-URL API. The local tool calls Amazon Bedrock Converse with the CLI's authenticated role, not an Amplify application runtime role. Human review is required even for a source on an already approved site. No authorization is inferred from a public listing.

Operator proof to capture (use a previously captured, clearly dated Bedrock session if you do not have approval to call again): approved source URL, retrieval time, grounded draft evidence and model ID, acceptance/edit of each card, offline preflight status, and then a signed-in deployed preview with five slots only for an edition that the frontend actually supports. Never expose raw logs, generated-but-unapproved content, provider credentials, original photographs without permission, or a live seed command with account-specific details in the public submission. PGlite proof is local validation, not hosted proof or a model invocation.

## Use the operator handoff

1. Duplicate neither provider infrastructure nor public pages. Use the [local pack studio](../backend/operator/README.md) to inspect an already-authorized charity HTTPS listing then, only with approved model use, generate a draft. Discovery obeys robots rules, limits responses, uses TLS with public IP pinning, and never follows off-origin case links. A source may provide too few valid stories. Existing draft mode can produce 5–12 reviewed stories. The original V3 preview requires exactly nine; the portable V4 preview handles all reviewed roster sizes supported by the operator. A mismatched build must hold the archive offline. The draw from the edition remains five slots and may include repeats.
2. Approve distinct same-origin stories and the campaign dates, verify each exact quote against its original source, and explicitly declare source/asset permissions. Keep the whole review archive private. Only the normalized approved facts, same-origin appeal URLs, finishes, and campaign metadata enter offline SQL; proof and photo references stay in the archive. No funds are collected or represented as allocated.
3. Verify you are on the authorized account and preview deployment. Check the app, active preview deployment, and migration list with the read-only commands in the [preview runbook](../backend/preview/README.md). V1–V4 must be applied to the same target branch for the reusable setup. Check preview for overlapping published windows and the actual campaign start/end before approving a seed. Work in a private operator directory accessible only to you.

   ```sh
   node backend/operator/amplify-preflight.mjs \
     "$REVIEW_DIR" "$APP" "$PREVIEW_DEPLOYMENT_ID" "$PROFILE" "$REGION" --v4
   ```

   Preflight verifies file hashes and exact selected evidence and regenerates the SQL before comparing bytes. On unsupported size it returns `hold_offline` with exit 2 and emits no deploy command. On a valid approved roster for the declared version it returns `ready_for_review` and prints a shell-quoted `aws amplifygen3 backend seed` command pinned to the preview deployment. There is no automatic execution or target validation against live AWS. Check the SQL digest immediately before using it. The operator review archive is a traceable, local artifact, not a digital signature or authorization to deploy.
4. **Separate action:** after explicit authorization for that preview seed, run the printed command yourself using temporary, scoped credentials. The CLI can add and freeze the edition through the existing schema. The current browser still requires each revealed `source_case_id` in its local story catalog; **do not seed an unfamiliar charity roster into the shared preview for a user demo yet**. A database-only fixture belongs in local/isolated QA. Do not apply the same statement twice: immutable edition IDs are deterministic, and the duplicate/overlap guards may refuse replay. If outcome is ambiguous, read state rather than submitting again.
5. For an edition with confirmed browser catalog coverage, verify off the preview URL (not a standalone mock): sign in as an approved QA account, confirm the expected edition title/dates, order one demo pack, and reveal all five slots. Check names and appeal links against the approved handoff, with five slots even if the same story appears twice. Then reload and verify collection persistence. Signed-out onboarding, visual assets and donation wording must not imply a partnership for other charities. The frozen guest/local fallback may still be the BC SPCA edition, independent of the cloud edition.

## Remaining external-edition browser gate

`src/shop.js` resolves a freshly revealed account card through `accountCard(raw)`, requiring its `source_case_id` in the bundled local `stories` catalog. The account and reveal queries can return an approved story from another charity, yet the shop cannot render it. A signed-in campaign-catalog bootstrap must make the **selected edition** authoritative and render server-returned approved title/story/source/finish for non-local IDs. Use neutral first-party art without asset permission; do not preload unrevealed outcomes. Keep bundled BC SPCA data as a labeled practice/fallback path, not as validation of a different roster. Before claiming support, test a second authorized domain with nine unfamiliar IDs in browser: shop order, reveal each slot, view an original appeal, save/reload, and ensure no mismatched BC SPCA text or fundraising link. Until that passes, the generic demonstration ends at the database RPC.

## Native Amplify Bedrock integration: separate cloud action

If Pawprints adds protected server compute later, prefer the native Gen 3 connection under a single-model role, never a public browser integration. A connected integration supplies `BEDROCK_REGION` and (with a pinned ARN) `BEDROCK_MODEL_ID` on deployments. Merely connecting it does **not** route the local operator call through Amplify, invoke the model, or make the public static website an operator endpoint. Do not set `AWS_PROFILE`, org secrets, an IAM key, or a Bedrock key in browser code or public environment variables.

A future approved native setup would pin the exact model ARN proven usable in the same authorized account and region. Do not use wildcard model permissions, add production, do an automatic paid model activation, or enable a paid plan. Use temporary credentials and check the existing integration to avoid new duplicates. Example (illustrative only, not executed):

```sh
aws amplifygen3 integration connect bedrock --name pawprints-nova-preview \
  --app "$APP" --arn "$APPROVED_MODEL_ARN" --env preview --profile "$PROFILE" --region "$REGION"
aws amplifygen3 integration get --name pawprints-nova-preview --profile "$PROFILE" --region "$REGION"
```

A native end-to-end capability claim would require trusted server-side compute using the app role and those injected variables, authenticating an explicit operator principal before any invocation, enforcing a preauthorized source job and metering limit, then returning only an unpublished review draft. Verify unauthorized account rejection, signed-out denial, single-command cost evidence and manual publication separation before describing it as working. The current local workflow intentionally does not add this runtime or broaden the public attack surface.

Official references: [Amplify Gen 3 Bedrock integration](https://docs.aws.amazon.com/amplify/latest/userguide/integrations-amazon-bedrock.html) and [deployment-pinned Amplify database seed](https://docs.aws.amazon.com/cli/latest/reference/amplifygen3/backend/seed.html).
