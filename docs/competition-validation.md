# Pawprints: judging and screen acceptance

The demo is a charity-story discovery tool, not a payment processor. A person unfamiliar with an organization should be able to discover a real case, understand what it was about, and reach the official page. The charity is not asked to enter duplicate data. The competition claim is **discovery**, not donations raised or outcomes delivered.

## Four equal judging criteria

| Criterion | Proof, not a promise |
| --- | --- |
| Technical innovation | Point the same agent tool at two public charity story pages; make review-ready packs with independent source URLs, evidence line, and image references. Show actual Bedrock operation separately from crawling. Verify an Amplify account can recover its collection in another browser once hosted. |
| Craft | Open the public link signed out. Keep one screen per job, touch and mouse equivalent, cancel and resume the rip without losing inventory, use text/reduced-motion alternatives. Add a clean README and failure modes for source changes or auth outages. |
| Usefulness and impact | Compare official navigation versus Pawprints with 5–8 volunteers on a defined task: find and correctly describe one case and open its original appeal. Record median time, completion, and mistaken donation assumptions. Separately compare manual card preparation time against reviewing a generated pack. No donor claims based on clicks. |
| Storytelling | Start with a visitor missing a real story, then show a live URL-to-pack draft with evidence, one deliberate rip, and the official appeal. The aha: the pack is a reusable way to find out who needs help, not a second donation CMS. Use original assets or cleared material in the video. |

Use `docs/release-checklist.md` for the actual submission dates and rules. The public judging experience must remain playable after any timed campaign. No simulated or guest points count toward a hosted leaderboard.

## Screen ownership

This pass applies [Unity's game UI guidance](https://unity.com/blog/video-game-ui-ux-basics) and our approved-screen consistency rule: the intended player action is the largest object, feedback appears where the action happened, nonessential information appears only when asked for, and all transitions keep context. Validate it in the running app, not only the component library.

- **Rip:** opening table centered, cards/foil large, one primary action; tap reveals a story, dragging exposes the next face. No price, storefront, campaign ledger, or profile panel.
- **Pack Shop:** wrapper preview, scope, quantity, total, checkout and unopened tray. Choose a pack here and arrive back at the opening table focused on it. Mock purchase only.
- **Collection:** card index and story details, no shop controls. **Profile:** account and campaign data revealed only on purpose. A single right-aligned HUD supplies points, profile and menu; the point pulse near the rip backs up the total.
- **Regression gate:** buy two, select the second, half-pull without spending the pack, continue a reveal through Back/Forward/reload, inspect a card, return, and reopen collection. At 1366×768 and 390×844, the opening action has no horizontal overflow and no competing sales controls.

## General-purpose agent generator

Run `python3 -m packgen https://medical.spca.bc.ca/ --output /tmp/care-pack.json` on a machine with HTTPS egress and the AWS CLI configured for `bedrock:InvokeModel`. Add `--sources-only` to inspect source candidates without a model invocation.

Optional **local MCP stdio** integration (at repository root):

```toml
[mcp_servers.pawprints_packgen]
command = "python3"
args = ["-m", "packgen.mcp"]
cwd = "/absolute/path/to/pawprints-care-pack"
```

Ask the agent to call `generate_charity_pack` with a public HTTPS stories URL and `limit` from 1 to 5. The tool returns a review-only `pawprints.pack.v1` JSON package with exact evidence passages, story drafts, source URLs, image references, sample date, and Bedrock token counts. It does not upload or give rights to images. HTTPS, address and redirect checks; robots rules; a page and byte cap; and the same-origin boundary limit the fetch. JS-only, blocked, private and source-inadequate sites can fail honestly; use an accessible case listing where one exists. The tool cannot publish a pack, accept payments or run arbitrary browser actions.

For the showcase, do not layer in checkout, donor receipts, wallet balances, or card resale. The official external support path remains the appropriate donation action. A real payment integration would require the charity's authorized funds flow and what its processor can verify; AWS hosting is not itself a payment processor.

Current prompt-driven setup: [Launch the Pawprints MCP server](agent-integration.md). The current server requires a launch-time approved source; use that guide rather than any older example above.
