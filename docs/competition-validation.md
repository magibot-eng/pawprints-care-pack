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

## Prepare a campaign with an agent

Use the [current MCP launch configuration and test prompt](agent-integration.md). Set the approved source at launch. Inspect it before invoking any paid model. Keep draft stories and their evidence in human review; the agent cannot publish an edition or collect a donation.

Demonstrate the illustrative checkout separately from the optional external donation link. Amplify hosting is not a payment processor.
