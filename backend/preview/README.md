# Amplify Gen 3 account activation: preview only

For a new charity/app name, a reviewed neutral catalog, or optional Bedrock, use the [portable charity deployment runbook](../../docs/charity-deploy.md).

## Approval and scope

Use the owner's approved AWS account/region and the verified existing Pawprints app. Confirm the account's Amplify plan is **Basic** before enabling the managed backend. No separately connected AWS services, plan purchase, overage, production deploy, IAM expansion, or access-control changes are in this runbook. Enabling the app's Amplify backend is a real cloud change even on Basic; get approval for preview activation if the owner's authorization does not already cover it. Review the commit and payload before deployment. App creation or discovery of a different existing app is not authorization to overwrite it.

The browser gets the normal signed-out opener. The public source browsing/demo should still work without login, and the AWS backend only enables account save/standings. Use the existing preview URL from the app's successful deployment output, never invent it. AWS automatically trusts its own live and recent preview URLs; this package additionally pins only the verified preview origin. Do not disable access control to achieve a signed-out check without separate approval.

## Build the reviewed package

Run in the source repo, with a reviewed commit that contains this package and the application. The output folder must not already exist:

```sh
node backend/preview/stage.mjs <reviewed-commit> <new-absolute-temp-folder> https://<verified-preview-host>/
cd <new-absolute-temp-folder>
npm ci
npm test
npm run build
cat preview-stage.json
```

The packager uses the committed archive, not the live working tree or private review files. It copies the tested SQL into a real `migrations/` folder, pins each append-only migration's identity and SHA-256, and writes a preview config while preserving frontend build settings. It does not change the main checkout, contact AWS, seed users or create resources. Review the built signed-out HTML; do not use `--prebuilt` for this backend bootstrap because the application needs Amplify's build-time backend URL/key when compiling the account SDK.

The staged migration order is accounts (V1), nine-case sealed packs (V2), five independently sampled slots with replacement (V3), and orders against validated 5–200 case rosters (V4). V5 adds the [creator workspace](../../docs/creator-workspace.md) and followed updates. V6 keeps earlier-edition stories available in the creator update picker. Existing migration bytes and IDs are unchanged. V3 preserves existing sealed slot outcomes and first-collection provenance. New packs permit repeat appeals; each slot carries an illustrative C$1 share, and repeat cards earn no additional points. No money is collected or allocated by the demo.

Run the package and duplicate-slot tests locally before review:

```sh
PGLITE_MODULE=<path-to-installed-pglite-module> node backend/preview/test-stage-v2.mjs
PGLITE_MODULE=<path-to-installed-pglite-module> node backend/test-pack-duplicates-v3.mjs
```

## Verify target before activating

```sh
aws sts get-caller-identity --profile "$PROFILE"
aws amplifygen3 app get --app "$APP" --profile "$PROFILE" --region "$REGION" --output json
aws amplifygen3 env get --app "$APP" --env preview --profile "$PROFILE" --region "$REGION" --output json
```

Match `$APP` to the staged manifest. If there's already a backend, inspect `migration list`, active branch and ordering before using the staged first migration. If Git-connected preview fork PRs are enabled, AWS refuses to add a backend; stop and review rather than silently changing environment triggers. Never pass `--yes`, `--allow-destroy`, or `--create-publishable-key` as a workaround.

## Approved preview activation

From the staged folder, and never while another worker is deploying the same preview:

```sh
aws amplifygen3 deploy --app "$APP" --env preview --config amplify.preview.jsonc \
  --logs --profile "$PROFILE" --region "$REGION"
```

`--config` is supported by Amplify Gen 3. The CLI reads that relative path and sends it as `amplify.jsonc` only inside the uploaded payload; no source checkout is edited. The first CLI preview deploy adds the managed backend and runs `migrations/`; a plain Git push cannot create the backend. Capture the deployment ID, `Visit` and `Monitor` outputs. This command is repeatable for the same migration ID/content, but **not request-idempotent**: each successful invocation creates another deployment and usage. If waiting times out, read the existing deployment rather than launching a duplicate. Never change an applied migration in place.

```sh
aws amplifygen3 deployment get --app "$APP" --env preview --id "$DEPLOYMENT_ID" \
  --profile "$PROFILE" --region "$REGION" --output json
aws amplifygen3 migration list --app "$APP" --env preview --profile "$PROFILE" --region "$REGION"
API=$(aws amplifygen3 deployment get --app "$APP" --env preview --id "$DEPLOYMENT_ID" \
  --profile "$PROFILE" --region "$REGION" --query "EnvironmentVariables[?Key=='AMPLIFY_BACKEND_URL'].Value | [0]" --output text)
KEY=$(aws amplifygen3 deployment get --app "$APP" --env preview --id "$DEPLOYMENT_ID" \
  --profile "$PROFILE" --region "$REGION" --query "EnvironmentVariables[?Key=='AMPLIFY_BACKEND_PUBLISHABLE_KEY'].Value | [0]" --output text)
test -n "$API" && test "$API" != None && test -n "$KEY" && test "$KEY" != None
curl --fail --silent --show-error --header "apikey: $KEY" "${API%/}/health"
```

Do not paste live key output in chat or source control. The publishable key may be injected into the app bundle by Amplify's build; credentials/database passwords are never in the bundle. The deployment status should report Backend READY, applied migration and healthy endpoint.

## Seed one QA campaign from reviewed data

First verify the target **preview** branch and absence of an overlapping campaign. Generate an explicit Vancouver start time and an approved local manifest, then inspect the SQL before doing any cloud write. Example (replace dates with the actual test window):

```sh
node backend/make-pack-edition-v2-seed.mjs 2027-01-04T09:00:00-08:00 10 "The Care Pack QA" data/care-pack-edition.json > /tmp/pawprints-reviewed-seed.sql
aws amplifygen3 backend seed --app "$APP" --env preview --deployment-id "$DEPLOYMENT_ID" \
  --file /tmp/pawprints-reviewed-seed.sql --profile "$PROFILE" --region "$REGION"
```

The seed is not migration code; reusing it may hit a duplicate/overlap guard. Do not rerun after ambiguous completion without checking preview campaign rows. A trusted signed-out demo opens without any seed; only the cloud-save flow requires a current seeded campaign.

## Acceptance proof

1. Open live preview signed out. Verify full shop/reveal/story/split/recap and donation-link flow with no login gate and no personal info displayed.
2. Use a QA account with OTP and your own verified email. Order a demo pack, then reveal its five sealed slots. Reload a clean browser and sign in again; the same slots, collection, and points appear.
3. Replayed orders keep their original pack IDs. Replaying a reveal or drawing an already collected card yields zero `points_awarded_this_call`. Two slots with the same appeal count as C$2 in the illustrative split, not two collection rewards. A second account cannot read the first account's profile or collection. The leaderboard contains only people opting in and retracts their visible row immediately on opt-out.
4. Verify expired campaign rejects a new opening, while saved collection remains readable.
5. Record the Basic plan, command output/actual URLs, migration/result checks and interactive QA. Never represent local PGlite role tests as live AWS account tests.

References: [Gen 3 deploy CLI](https://docs.aws.amazon.com/cli/latest/reference/amplifygen3/deploy.html), [agent deployment and backend](https://docs.aws.amazon.com/amplify/latest/userguide/deploy-with-ai-agents.html), [passwordless sign-in](https://docs.aws.amazon.com/amplify/latest/userguide/backend-auth-passwordless.html), [Basic usage](https://docs.aws.amazon.com/amplify/latest/userguide/pricing.html).
