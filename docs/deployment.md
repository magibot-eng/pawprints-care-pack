# Amplify Gen 3 delivery runbook

Checked 2026-12-08. This is a runbook, not a record of completed cloud deployment.

## Verified locally

AWS CLI 2.43.5 includes `amplifygen3`. The official AWS Agent Toolkit installed `aws-amplify` v3 for Codex in an isolated tooling HOME. Its instructions were read and used for `aws amplifygen3 local init --type frontend-only`, which generated the current `amplify.jsonc`. No cloud credentials are configured in this environment and GitHub CLI is signed out. No AWS app has been created by this work.

Configuration is Gen 3, not Gen 2: use `aws amplifygen3`, not `amplify init`, `amplify push`, or `npx ampx`. `npm run build` writes only `dist/index.html`; the public source and private review files remain outside that artifact.

## Account and deployment sequence

Use the intended AWS account's temporary session or named profile, not a pasted access key. Choose its supported Amplify region before creating the app and retain that region for later commands.

```sh
aws login --profile pawprints
export AWS_PROFILE=pawprints
# Set AWS_REGION to the selected supported region.
aws sts get-caller-identity
aws amplifygen3 app list
aws amplifygen3 app get --app pawprints-aws
```

The last command should report no such app for a new project. If it finds an existing app, inspect ownership/creation date instead of overwriting it. Confirm the generated app name is appropriate before creation.

```sh
npm run refresh
npm run build
aws amplifygen3 create --name pawprints-aws
aws amplifygen3 deploy
```

`deploy` without an environment deploys **preview**, not production. Take the URL from its `Visit` output, never infer one. Inspect the account's Amplify plan in the console: Basic, no paid upgrade or overage. Check the actual deployed artifact signed out, including a reload, source links, cards, split close, collection persistence, reduced motion and loading failures. Keep it accessible throughout judging.

If using the isolated CLI installation, the executable path is recorded in `/tmp/pawprints-aws-path`; that temporary path is not portable. Install the CLI normally on the durable build machine and capture the Toolkit install/use evidence there. AWS documents restarting the agent after installing its skill; preserve a fresh worker session using the skill before claiming that workflow proof is complete.

## GitHub (after authenticated handoff)

```sh
gh auth login
git init
git add src tools data package.json amplify.jsonc .gitignore .amplifyignore README.md docs backend
git diff --cached --stat
# Inspect staged content for secrets and private images before committing.
git commit -m "Build Pawprints care-pack prototype from scratch"
gh repo create pawprints-care-pack --private --source . --push
```

A private repo is the working default. Before submission, verify the organizer's code-access requirement and deliberately grant judge/public access as needed; do not claim a private repo is judge-accessible. Connecting the repo with `aws amplifygen3 app edit --git . --git-branch main` enables production deploys from pushes to main, so do that only when ready to authorize this publication path. CLI preview deploy is enough for the first QA loop.

## Permissions contract

No private BC SPCA access is required: only HTTPS GET to `medical.spca.bc.ca` and its public upload paths. Do not run an open URL proxy or accept arbitrary domains. No charity account, payment credentials, donor records, adoption applicants or form submissions are needed.

Use Amplify app/deployment/environment read and write permissions for this app in the intended account and region. The CLI may need to create its environment role; that role's scope must be reviewed before cloud setup, not silently grant AdministratorAccess. No IAM policy is asserted to have been installed. The runtime needs no AWS data integrations in the static sprint. A GitHub connection needs only this repository, not all repos. Do not grant billing purchase or paid plan-change permissions to the runtime.

The exact read actions documented for checking the plan are `user-subscriptions:GetCurrentPlanDetails`, `user-subscriptions:ListUsagesAndLimits`, `user-subscriptions:ListEntitlements`, `user-subscriptions:GetOverageConfig`. These are read-only; they do not authorize plan purchase.

## Real source refresh, without charity data entry

Current `npm run refresh` performs one public homepage fetch and at most five case-page fetches, maximum three concurrent requests, HTTPS allowlist, 18-second per-request timeout, one retry and bounded response sizes. It rejects the homepage's special recurring-gift tile rather than treating it as a pet. The optional private photo pass adds five bounded image downloads. Extracted content is escaped when rendered; source HTML/scripts are not executed.

For a convincing live demo, implement a same-origin server endpoint with one cached source-refresh result per 15 minutes, a single in-flight refresh and stale-on-error fallback. All visitors share that cache: opening a pack must not trigger six origin requests per visitor. Show `Source checked` and `Using last successful snapshot` states. A manual demo refresh must call that actual path. This needs a supported server adapter/runtime; it is **not yet part of this frontend-only static build**. A scheduled build refresh is a cheaper alternative but should be described as periodically refreshed, not live per-request data.

Freeze the five case IDs and card metadata for an active campaign so each refresh cannot erase a collector's cards or alter points. Use newly discovered cases for the next 7–14 day campaign. If an appeal vanishes, preserve a dated archival collection record with a source-unavailable label rather than inventing a current status.

## Cost boundary

Basic is USD $0/month and includes bounded hosting, sign-in and Postgres capacity. Overages are not available on Basic, but usage exhaustion can pause service. Connected services such as S3 or Bedrock and CloudWatch Logs can be billed separately. No custom domain, connected paid service or plan upgrade is required for this demo. Monitor shared account allowances before judging.

Sources: [AWS agent deployment](https://docs.aws.amazon.com/amplify/latest/userguide/deploy-with-ai-agents.html), [AWS pricing and limits](https://docs.aws.amazon.com/amplify/latest/userguide/pricing.html).
