# Bedrock → reviewed edition → Amplify preview

Bedrock drafts stories for a trusted operator; the public site does not accept crawl targets or invoke the model. Use the [MCP workflow](agent-integration.md) or the [local operator tools](../backend/operator/README.md) on the approved source. Keep the evidence file and provider metrics private until reviewed, and compare proposed wording with the original before publication.

Import the resulting `pawprints.pack.v1` evidence file into the [creator workspace](creator-workspace.md) for review, pack preview, and demo publication. Alternatively follow the [preview deployment runbook](../backend/preview/README.md) for a reviewed manifest and deployment-pinned seed. The signed-in shop uses the selected edition's approved server catalog; the guest shop uses the configured build-time manifest. Neither path implies a charity partnership or settlement. Test live browser reveal and approved imagery before describing a specific campaign as running on AWS.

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
