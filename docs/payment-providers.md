# Connect a donation provider

The Charity Pack Framework runs without payment credentials. **Pawprints is the demo:** its checkout and C$5 allocation are simulated. No provider account, card charge, donation tracking, or tax receipt is connected to that demo.

| Choose | What you need | What the framework gives you |
| --- | --- | --- |
| Demo / no payment | Nothing | Playable pack flow and illustrative split. Don’t add a provider. |
| Existing checkout link (e.g., Fundraise Up) | An approved official donation URL from the charity | An outbound donation button using the campaign manifest. The charity’s provider handles the gift. |
| Pledge | Your deploying organization’s Pledge account and one configured fundraiser | A handoff to Pledge’s hosted checkout widget. Campaign creators use the deployer’s integration, not individual merchant accounts. |
| Benevity | A Benevity Giving partner account, prepaid API access, and eligible recipient IDs | A handoff with exact integer-cent allocations for one intended transaction. The deployer connects a server and checkout. |

## Try the handoff offline

Run the examples from the repository root. They use fixture data; they don’t make network requests, take payments, or check recipient eligibility. Replace the examples with provider settings approved for your campaign before using the output. Never put private API credentials or card information in these files.

```sh
node tools/payment-plan.mjs examples/payments/demo.json
node tools/payment-plan.mjs examples/payments/manual.json
node tools/payment-plan.mjs examples/payments/pledge.json
node tools/payment-plan.mjs examples/payments/benevity.json 101 102 103 104 101
```

The Benevity example repeats a card so you can see how shares are grouped. A local plan is not authorization to charge or proof that money was paid out. The MCP that prepares campaign stories does not run checkout. Keep secrets and payment execution out of agent configuration and the public campaign manifest.

## Manual: use the charity’s existing checkout

1. Ask the charity for its official campaign or fund checkout link and confirm the recipient, minimum gift and reporting. If the charity already uses Fundraise Up, it can set up the page in its own dashboard; the framework needs no Fundraise Up account or credentials. If it has no provider, it can choose one and create its own official link, or leave donations off.
2. Set the manifest’s `donationUrl` and pass the exact approved `--donation-origin` at staging. If using the review archive converter, pass both `--donation-url` and `--donation-origin` to it too. See the [campaign deployment steps](charity-deploy.md#1-prepare-an-approved-campaign).
3. Confirm the button opens the correct checkout. Keep pack play independent of the gift. Don't count redirects or link clicks as completed donations; use the charity’s campaign report if you need verified totals.

Fundraise Up can let donors choose up to five designations on an enabled Campaign Page. The documented URL API presets one designation, not a whole pack split, and the campaign minimum applies per designation. Offer the charity’s chosen fund by default and don't claim that a card represents a verified allocation. [Campaign pages](https://fundraiseup.com/docs/campaign-page/) · [Designations](https://fundraiseup.com/docs/multiple-designations/) · [Checkout links](https://fundraiseup.com/docs/url-api/)

## Pledge: create a fundraiser and use hosted checkout

1. If you don’t have an account, start with [Pledge’s developer onboarding](https://developer.pledge.to/guides/getting-started/) to open an organization account and access Impact Hub. Obtain the public partner key under the widgets settings and an API key if managing fundraisers programmatically. The API key is for the backend or a trusted local MCP client only; the partner key is the identifier the widget expects in the browser. [Key setup](https://developer.pledge.to/widgets/embed-script/)
2. Use the [Pledge MCP setup](https://developer.pledge.to/guides/mcp/) or its API to find eligible recipients and create a fundraiser, or use an existing one. Put the returned fundraiser identifier and browser-safe partner key in your private working copy of the Pledge example. Mount the generated markup with the provider’s [donation form integration](https://developer.pledge.to/widgets/donation-forms/) in the live checkout you own. The tool does not do this for you.
3. Test in Pledge’s sandbox. Before offering real donations, confirm the fundraiser's recipients, fees, payout schedule and receipting. Pledge’s [receipt guidance](https://help.pledgeling.com/support/solutions/articles/36000100248-do-i-receive-tax-receipts-for-my-donation-) describes U.S. receipts; don’t promise Canadian tax receipts. Its [payout guidance](https://help.pledgeling.com/support/solutions/articles/36000088563-how-often-are-donations-processed-and-how-are-they-paid-out-) says its partner normally sends funds for Canadian recipients around the middle of the following month.

The example targets a preconfigured fundraiser. It does **not** promise a custom weighted split derived from each pack. For verified totals, use provider reporting or [verified webhooks](https://developer.pledge.to/guides/verifying-webhooks/), not a browser message alone.

## Benevity: send exact amounts to eligible recipients

1. If you don’t have a partner account, [request API access from Benevity](https://developer.benevity.org/guides/obtaining-access/obtaining-access.html). Ask for prepaid Giving access, staging credentials, and your company code. Confirm that your program can use the intended currencies and recipients and that it permits the minimum gift **per allocation**. Keep the client secret and tokens on the server only. Benevity’s [public nonprofit MCP](https://causeshelp.benevity.org/hc/en-us/articles/43364091494164-Benevity-nonprofit-MCP-server) is for discovery, not payment.
2. Map campaign cards to Benevity cause, project or portfolio IDs approved for your program. A story about an individual animal is not automatically a payable designation. If more than one card maps to the same eligible fund, group those shares together and show donors the actual recipient. Validate this mapping and each cent amount against the campaign on the server.
3. Use the [prepaid Giving card flow](https://developer.benevity.org/guides/giving/pre-paid-donations/make-credit-card-donation.html) to obtain a payment configuration, mount BlueSnap Hosted Payment Fields, and send the planner’s allocation amounts after donor confirmation. This project supplies the plan only. The deployer must implement tokenization, payment capture and a reconciliation path for payment failures, refunds and retries before turning it on. Keep raw card data out of your servers and agents.
4. Test a small multi-recipient charge and receipt in staging, plus a refund where supported. Benevity requires an integration review before issuing production access. Don’t assume five C$1 allocations will meet your program's minimums. Report payment confirmation separately from payout: Benevity’s foundation partner can issue a receipt at payment confirmation and normally grants funds in a monthly cycle. [Fund flow](https://developer.benevity.org/) · [Go-live checklist](https://developer.benevity.org/guides/before-you-go-live/go-live.html)
