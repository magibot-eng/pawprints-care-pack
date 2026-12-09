# Creator workspace

The Charity Pack Framework includes a protected `/#creator` workspace on the same Amplify application. It is for one pre-provisioned charity operator, not an open signup page. The collector sign-in is unchanged. Pawprints remains a no-charge demo.

## Enable one creator

1. Deploy the reviewed Amplify preview with migrations V1–V6. Confirm the active backend branch and V6 in the migration list.
2. Have the creator use the existing sign-in. Match that verified Better Auth user ID to the charity account out of band. In the intended database only, have the deployment operator add one row to `private.creator_workspace(owner_id, source_origin, charity_name)`. The origin is the specific HTTPS site that will supply stories, not a path, and must be unique in this install. A standard collector cannot grant creator access or read drafts. Do not put real account IDs in Git.
3. The signed-in creator gets **Creator workspace** in the menu. Enter an edition title and choose a non-overlapping 7–14 day window in UTC. The app currently serves one live edition at a time per deployment.

## From evidence to a pack

- From a listing the charity approves, create a private `pawprints.pack.v1` draft with the [MCP workflow](agent-integration.md) or, with Bedrock already configured, `python3 -m packgen <approved-story-listing> --output evidence.json`. Use **Import evidence draft** in the workspace. Browser import does not call Bedrock or fetch arbitrary URLs. Manually adding reviewed text is supported, too.
- Compare the title and description with the quote and the original story. Check each card you'd include, set its finish, and save the draft. Edit a title, summary, or link and the screen asks you to confirm the revised card again. Preview all five draws without changing any inventory. The displayed percentages are per slot. [How to tune odds](../README.md#set-your-campaigns-drop-odds).
- Publish the demo edition to the selected window. The server rechecks the creator, draft revision, dates, exact approved origin, and at least five distinct approved stories. Edition cards and already issued draws are immutable. To retire a card or adjust odds, change the draft and publish a new, non-overlapping edition. The browser supports simple same-origin story paths without query strings or fragments; stories from sources with a different URL scheme can use the offline operator workflow.
- The signed-in shop reads the published edition. A configured guest campaign is still staged from an approved manifest as a separate step; publishing from the workspace does not replace its art, photos, or landing page. New operator editions use the default story card artwork; licensed campaign photos can be staged separately. The illustrative checkout does not move money.

## Give collectors a reason to come back

Readers can follow a signed-in card, view **Followed stories** in Collection, or share a published card link with someone who isn't signed in. Shared links open a card directly; they don't disclose who owns it or which other cards they pulled.

A creator can reimport a draft for a story already published, including a retired story under **Earlier stories**. The review panel shows the refreshed excerpt and can use its proposed text. Nothing changes until the creator checks the update and publishes it. The current update appears on a returning reader's card and in their followed list without changing the printed story or any previous draw. This version holds the latest update, not a public history or an email notification subscription.

The workspace reports demo packs ordered, card story views, and clicks to the original story. View and click counts are directional, count signed-in interactions only, and are deduplicated per story per browser tab. They are not independently audited unique visitor counts or confirmed donations.

## Verify the flow before sharing

```sh
PGLITE_MODULE=/path/to/pglite/dist/index.js node backend/test-creator-workspace-v5.mjs
npm run build
PGLITE_MODULE=/path/to/pglite/dist/index.js node tools/creator-browser-test.mjs
```

The second command group tests desktop and phone-sized Chrome against the actual migration in a local database. The browser fixture supplies test identities instead of a cloud sign-in. On Amplify, repeat the creator/collector/no-account check on the intended preview with real identities, and open an already sealed Pawprints pack to rule out a regression. No actual beneficiary records or live payments are needed for the test.
