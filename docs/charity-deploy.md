# Deploy an independent Pawprints charity campaign

Publishing an Amplify app, using Bedrock, and linking to a charity donation form are separate actions. The static default does not call Bedrock or take payments.

## 1. Prepare an approved campaign

Use the [operator studio](../backend/operator/README.md) only with a source approved for use. Review the actual facts and quotations, source URLs, date window, and imagery permissions. Use the approved-archive converter (tools/prepare-campaign.mjs) to emit the public campaign manifest; retain the original approval archive privately. Compare the manifest edition ID, case IDs/URLs and dates with the offline SQL preflight before staging. Do not republish unedited model results, raw archives, private photos or evidence logs.

The public contract is pawprints.campaign.v1: schema, charityName, sourceOrigin, donationUrl (or null), title, startsAt, endsAt, id and rows. Each row is exactly {id,name,species,need,story,tone,url}. Use importer IDs (numeric or normalized 14-hex), exact public HTTPS case links on the source origin, reviewed plain text and neutral art. The review importer accepts 5–12 cases; V4 accepts published rosters of 5–200 distinct source cases. The pack itself still has five slots and may repeat a case.

The donor destination is optional. Independently verify that the charity identifies that exact HTTPS form as its donation channel, including when the form is hosted by a processor on a different domain. Record who reviewed it privately, and submit --donation-origin separately at staging. URL shape alone does not prove the recipient relationship. With no independently verified link, use null and omit --donation-origin. Funds and donor data never pass through Pawprints. The charity or its processor determines eligibility and issues receipts. Show the C$5 split as an example, never real allocation or a claim about how a charity spends donations.

## 2. Create or verify the target, then stage

Use the current AWS CLI and Amplify Toolkit. Confirm the authorized account’s Basic plan/usage on the Amplify console. For an explicitly approved **new** app only, use a unique lowercase hyphenated name and the intended scope:

~~~sh
aws amplifygen3 create --name "$APP" --profile "$PROFILE" --region "$REGION"
aws amplifygen3 deploy --app "$APP" --env preview --profile "$PROFILE" --region "$REGION"
aws amplifygen3 env get --app "$APP" --env preview --profile "$PROFILE" --region "$REGION" --query Url --output text
~~~

If the environment already reports its preview URL, use that and skip the bootstrap deploy. Where AWS needs a first deploy to allocate a URL, the bootstrap is not your campaign release. For an existing app, verify app ownership, active deployment and observed URL rather than creating another. Never derive a preview hostname or install a paid plan. From the clone, stage a reviewed committed revision into a new private temp directory:

~~~sh
node backend/preview/stage.mjs "$REVIEWED_COMMIT" "$NEW_ABSOLUTE_STAGING_DIR" "$VERIFIED_PREVIEW_URL" \
  --app "$APP" --campaign-override "$ABSOLUTE_APPROVED_PUBLIC_JSON" \
  --donation-origin "$EXACT_APPROVED_DONATION_ORIGIN"
cd "$NEW_ABSOLUTE_STAGING_DIR"
cat preview-stage.json
npm ci
npm test
npm run build
~~~

Omit the final option if donationUrl is null. The staging script matches the selected app and exact HTTPS origin, pins V1–V6 migration hashes, and writes only the normalized campaign to the upload. Files from the review archive are not copied. Do not combine the original hackathon photo option with a new campaign. Test the signed-out site and check the charity name and donation target, no old campaign images/links, and desktop/phone layouts.

The V4 preflight below validates the roster format; V5 and V6 also ship for the [creator workspace](creator-workspace.md). Access requires separate owner provisioning.

After explicit review of this preview upload:

~~~sh
aws amplifygen3 deploy --app "$APP" --env preview --config amplify.preview.jsonc \
  --logs --profile "$PROFILE" --region "$REGION"
~~~

Record real deployment ID, Visit/Monitor URLs and verification. Confirm V1–V6 against that preview branch then use only the approved archive’s deployment-pinned seed. Apply the command printed by V4 preflight; if Docker/Finch is not installed, use `--psql /absolute/path/to/psql` (v16 or later). Do not copy the BC SPCA example seed from the backend runbook into a different charity’s preview. Check backend health, sign in with an approved OTP QA account, order/reveal/replay, verify collection isolation in a second session, and retest signed-out discovery on deployed preview. See the [Amplify backend runbook](../backend/preview/README.md) for commands. Never substitute offline tests for hosted proof.

## 3. Optional native Amplify Bedrock, not part of normal deploy

The existing CLI-driven operator workflow can use approved Bedrock access without adding a server route to this website. Native integration is useful only with a separately built **protected Amplify server**. Connecting alone neither invokes a model nor runs it through a static web deployment. Bedrock charges are separate from Amplify Basic. AWS may require the account to invoke/activate a new model first; that is also a separately approved, potentially billable action.

The server-only helper tools/campaign-bedrock.mjs exports planBedrockPreview(), which produces command arguments for one authorized profile/region and a pinned model ARN. It never spawns the CLI. For separately approved native integration, inspect the dedicated integration then run:

~~~sh
aws amplifygen3 integration get --name "$INTEGRATION" --profile "$PROFILE" --region "$REGION"
aws amplifygen3 integration connect bedrock --name "$INTEGRATION" --app "$APP" \
  --arn "$APPROVED_SINGLE_MODEL_ARN" --env preview --profile "$PROFILE" --region "$REGION"
~~~

Never omit --arn (that would allow all models). Never connect production by accident. The protected host can install @aws-sdk/client-bedrock-runtime and import draftReviewedCase(). It remains off unless server-only PAWPRINTS_NATIVE_BEDROCK=1 and the injected BEDROCK_REGION/BEDROCK_MODEL_ID match the independent model pin. The server must authenticate the operator, verify the approved job/evidence hash, claim it once atomically, and reserve quota before calling. The helper’s input flags alone are not authentication and it must never be put behind an unprotected route. With those guarantees, it performs a bounded, no-retry, time-limited Converse request as the app role; it rejects invalid/extraneous output or quotes absent from evidence. It emits a review-required draft only. Human approval and offline import still happen before any publication. Local mocks do not prove this runtime was deployed, authenticated or paid for.

## Roll back an approved preview upload

Record current and known-good IDs with aws amplifygen3 deployment list --app "$APP" --env preview before changing anything. If the new deployment fails and rollback is approved:

~~~sh
aws amplifygen3 rollback --app "$APP" --env preview --id "$FAILED_ACTIVE_DEPLOYMENT_ID" \
  --profile "$PROFILE" --region "$REGION"
aws amplifygen3 deployment get --app "$APP" --env preview --profile "$PROFILE" --region "$REGION" --output json
~~~

The --id guard only switches traffic if the failed deployment is still active. Check the result against the recorded good deployment. This does **not** undo migrations, seeds, or integration configuration; immutable deployment URLs may still serve their own build. Treat database and provider changes as separately reviewed operations.

AWS references: [Amplify CLI deployment](https://docs.aws.amazon.com/cli/latest/reference/amplifygen3/deploy.html) · [Basic allowances](https://docs.aws.amazon.com/amplify/latest/userguide/pricing.html) · [Bedrock integration](https://docs.aws.amazon.com/amplify/latest/userguide/integrations-amazon-bedrock.html) · [Preview rollback](https://docs.aws.amazon.com/cli/latest/reference/amplifygen3/rollback.html).


### Operator command reference

Convert the approved review archive to the public JSON, with both donation options present or both omitted:

~~~sh
node tools/prepare-campaign.mjs "$REVIEW_DIR" "$CHARITY_NAME" "$APPROVED_JSON" --donation-url "$APPROVED_URL" --donation-origin "$APPROVED_ORIGIN"
~~~

After verifying the staged migrations V1–V6 applied on the same preview database branch, run the offline preflight pinned to the confirmed deployment:

~~~sh
node backend/operator/amplify-preflight.mjs "$REVIEW_DIR" "$APP" "$DEPLOYMENT_ID" "$PROFILE" "$REGION" --v4
~~~

Running preflight is not authorization for the printed seed command. The staged deployment makes only the validated public campaign.override.json uploadable; the repository's ignore rules and non-campaign payloads remain unchanged.
