# Amplify Gen 3 delivery

**Local guest build:** follow the [README](../README.md). The two static files in `dist/` are `index.html` and `rip3d.js`. Serve both from the same origin. This does not enable sign-in.

**Your own charity:** use the [portable deployment guide](charity-deploy.md). Verify account, app, region, Basic plan and usage before making any cloud change. Stage the approved campaign outside the repository. Never upload private source archives or unrelated media. To add operator access, follow the [creator guide](creator-workspace.md); normal sign-in does not grant publishing rights.

**Existing Pawprints preview:** use the [preview staging instructions](../backend/preview/README.md), then the [verification and rollback guide](preview-release.md). A static upload alone is not a migration. Match the staged frontend, auth origin, database branch and approved roster before testing. The CI check runs tests and builds; it does not deploy. The separate scheduled source-refresh workflow updates metadata, not photographs or hosted code. Verify any external Git connections independently.

## Historical setup evidence

Commit `c89c1d6` records AWS CLI 2.43.5 and the AWS Agent Toolkit installing `aws-amplify` v3 for Codex in an isolated home. It describes using that skill for `aws amplifygen3 local init --type frontend-only`. The generated `amplify.jsonc` is present. The original session transcript and install receipt are not in the repository. A separate December 12 Toolkit install of v3 is evidence for that installation only, not proof of the December 8 session.

For the separate December 12 build and checks, see the [Amplify run log](amplify-skill-runs.md). Before claiming skill compliance, retain a redacted install/version record and a real task showing the agent following the official skill with the resulting change or verified output. Do not reinitialize an existing project for evidence.

## Permissions contract

No private BC SPCA access is required: only HTTPS GET to `medical.spca.bc.ca` and its public upload paths. Do not run an open URL proxy or accept arbitrary domains. No charity account, payment credentials, donor records, adoption applicants or form submissions are needed.

Use Amplify app/deployment/environment read and write permissions for this app in the intended account and region. The CLI may need to create its environment role; that role's scope must be reviewed before cloud setup, not silently grant AdministratorAccess. No IAM policy is asserted to have been installed. The standalone guest build needs no AWS integration. A GitHub connection needs only this repository, not all repos. Do not grant billing purchase or paid plan-change permissions to the runtime.

The exact read actions documented for checking the plan are `user-subscriptions:GetCurrentPlanDetails`, `user-subscriptions:ListUsagesAndLimits`, `user-subscriptions:ListEntitlements`, `user-subscriptions:GetOverageConfig`. These are read-only; they do not authorize plan purchase.
