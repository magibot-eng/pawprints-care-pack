# Pawprints preview release and rollback

The public test environment is [Amplify preview](https://preview-nfru--pawprints-aws.amplify.app). The source repository is public. The separate hackathon preview uses the nine original case photographs; the owner-only playtest is separate. Never put the photo bytes, raw source credentials, operational secrets, or QA passwords into Git. Do not reuse this photo staging mode for production.

## Deployment history, checked December 12, 2026

The repository was created December 8 at 13:11:37 Pacific. The Amplify app and preview environment were created at 13:11:42; the earliest recorded successful deployment, `gcf5ds61jp`, is timestamped 13:12:14. These are infrastructure records, not first visitor logs or an eligibility decision.

At the check, `lihetxpqst` was the successful active preview. The backend reported ready, database and authentication applied, five migrations and none pending. That count alone does not establish which source files were included or whether a creator account is provisioned. The check did not return a plan. Verify the free tier, live target and source revision before relying on this preview; repository HEAD does not imply deployment.

## Historical December 8 snapshot (not first or current)

- **Hosting and preview:** CLI deployment `dc8dyvvbrq` in `us-east-2` from source `625e5493c0e7171115357003fcd702943b7dc4fe`. No production deployment or automatic production Git push was enabled.
- **PostgreSQL and Data API:** Three versioned migrations (campaign auth, sealed packs, duplicate positions) and one photo-free, nine-case edition. At order time the server locks five draw slots; repeated recipients receive another illustrative dollar, and only the first discovery earns points. Annual or live donations are not implemented; no money moves.
- **Auth:** Better Auth email-code form is served by the preview. Only a signed-in owner can access their orders and collection; signing in does not move the guest inventory. Public standings are opt-in.
- **Integrations:** The audited Bedrock operator flow drafts case cards from approved public sources. It is not a public endpoint or native live model integration. That build could render only the pinned catalog; using a new charity roster requires streaming approved campaign metadata into the client and separately validating the full published flow. Never restore payment/donation claims by hiding the demo label.

## Verify before and after deploying

1. Keep the active benchmark and previous successful deployment IDs in your release evidence. For the hackathon build, stage with `node backend/preview/stage.mjs <sha> <new-stage-dir> https://preview-nfru--pawprints-aws.amplify.app/ --hackathon-photos <absolute-dir-of-nine-reviewed-WebPs>`. This option fails if any photo is missing or the target is not the approved preview. Verify nine real photos, original excerpts, and the account bundle in the result. Do not overwrite the playtest with a photo-free build. Apply migrations only on preview and never alter earlier migration files.
2. Run unit, duplicate pack, and account browser checks; deploy using the CLI with `--app pawprints-aws --env preview --region us-east-2` and the staged config. Check the exact URL from the deployment output. A successful Git push is not proof of a hosted release.
3. On the actual preview, confirm the build, active migration list and pending count, check health and the published catalog, then run a signed-out flow plus cross-account checks using disposable accounts. Verify study data stays private and score listings opt-in.

## Roll back the hosted frontend if needed

Inspect the active deployment first with `aws amplifygen3 env get --app pawprints-aws --env preview --region us-east-2`. Confirm the fallback was successful and remains compatible with the current database. If the active preview is still the broken deploy, use:

```sh
aws amplifygen3 rollback --app pawprints-aws --env preview --id <active-broken-id> --region us-east-2
```

To target a particular previously verified **preview** build, use `aws amplifygen3 deployment promote --app pawprints-aws --env preview --id <verified-preview-id> --region us-east-2`. Rollback only changes the served deployment, **not Postgres or migrated data**. Do not roll back to a pre-account frontend without communicating that the preview sign-in surface will temporarily disappear. Fix schema mistakes via reviewed forward migrations. There was no need to switch live traffic for the initial build-key failure: AWS kept the prior successful artifact serving while the build was retried.

[AWS guidance on promotion and migrations](https://docs.aws.amazon.com/amplify/latest/userguide/deploy-your-app-promote.html) · [CLI rollback reference](https://docs.aws.amazon.com/cli/latest/reference/amplifygen3/rollback.html)
