# Charity Pack Framework

This reusable framework is the hackathon submission. Turn a charity’s public stories into collectible packs: open five cards, read the original stories, and keep a collection. [Pawprints](https://preview-nfru--pawprints-aws.amplify.app/?release=real-spca-cards) is the working demo, using nine BC SPCA appeals. It is independent of BC SPCA and does not take live payments.

## Run locally

Requires Node.js 22.12+ (with npm 10+) and Python 3.10+. The local build does not need an AWS account or API key.

```sh
git clone https://github.com/magibot-eng/pawprints-care-pack.git
cd pawprints-care-pack
npm ci
npm test
npm run build
python3 -m http.server 8080 --directory dist
```

Open [localhost:8080](http://localhost:8080). If the archived sample campaign is closed, use **Open a free demo pack**. Collecting and points in a local guest build stay in that browser. You do not have to fetch photos, invoke a model, or refresh the example data.

To see where your own name and stories go, try the fictional configuration:

```sh
PAW_CAMPAIGN_FILE=examples/fictional-campaign.json npm run build
```

The fictional **Watershed Stories** edition runs without code edits, an AWS account or a payment provider. Reload the local page and choose **Open a free demo pack** to see the full five-card flow. Its example links are fictional and donations are disabled.

## Make a campaign for your charity

1. **Bring your source.** Choose an authorized public HTTPS listing of the charity’s stories and, optionally, the official donation page. Set the approved campaign name and an explicit 7–14 day window.
2. **Draft, then review.** Use [the operator workflow](backend/operator/README.md) or [start from a prompt with the local MCP server](docs/agent-integration.md). The Bedrock option drafts from real source evidence. A person checks the stories, dates, links and intended use before the campaign is staged. You can also supply reviewed stories yourself.
3. **Build and test.** Follow the [charity setup and deploy guide](docs/charity-deploy.md) to provide your campaign config. Build locally and verify that the shop, five-card reveal, story links and CTA show your charity rather than the sample. If an official donation URL is omitted, the donate button is hidden.
4. **Go from local to AWS.** In your own AWS account, use the same guide to stage an Amplify Gen 3 **preview** with Postgres migrations, Better Auth and the Data API. Import the reviewed edition into that preview; verify signed-in order, reload, collection, and opt-in standings. Production is a separate decision. [Check or roll back a release](docs/preview-release.md).

### Choose a donation setup (optional)

Start with no payment account, link an existing charity checkout (including Fundraise Up), or use the [payment provider guide](docs/payment-providers.md) to set up Pledge or Benevity. The included payment planner validates configuration and prepares the widget or allocation handoff locally. It does not connect accounts, take payments, or verify a real donation.

### Hand the setup to another agent

Install the [Pawprints MCP server](docs/agent-integration.md), then use the prompt below. The agent prepares work for review; it does not get permission to publish, charge anyone or create AWS resources merely by being given a URL.

> Set up a campaign with the Charity Pack Framework for **[charity name]** using **[approved public story listing URL]**. Inspect the source first, use the approved Bedrock model only if I enabled it, and return an evidence-linked draft for human review. Use **[start and end with timezone]** and **[official donation URL or none]**. Prepare the local build and preview checklist. Stop before applying a database seed, connecting a paid service, or publishing.

## What is real and what is simulated

| Part | What it does |
| --- | --- |
| Amplify preview | Hosts the static experience, supports a separate preview deploy and reversible frontend releases. |
| Better Auth + Postgres + Data API | Saves signed-in orders, collections and scores. Only the owner sees their private records; the leaderboard requires opt-in. |
| Bedrock + MCP | Drafts candidate stories from known sources through the operator’s AWS credentials. The optional native AWS connection is separate. Review remains human, and the MCP is not an anonymous web API. |
| Donation link | Opens the charity’s official page, when configured. The charity or its provider processes the donation and any receipts. |
| Pack checkout and split | Pawprints simulates checkout. Each of five positions represents one illustrative share, including duplicate draws. No money is charged or routed. |
| Payment provider handoff | Optional setup and offline planning for Pledge and Benevity. Live checkout requires the deployer’s own provider account and integration. |

See [deployment evidence and rollback](docs/preview-release.md), [Bedrock handoff](docs/bedrock-integration.md), [privacy and data design](docs/accounts-campaigns.md), and the [editable foil-pack asset kit](assets/pawprints-pack/). The repo has no bundled appeal photographs or account secrets. Use the image staging option appropriate to your approved demo assets; do not commit private photos.

## Developer checks

```sh
npm test
node tools/campaign-build-test.mjs
npm run build
```

Browser, database and MCP fixture checks are documented alongside their workflows. Run hosted smoke checks separately; a local test is not proof of OTP email delivery, a production deploy, or a real transfer.
