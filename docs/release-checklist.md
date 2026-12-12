# Source and hackathon release checklist

## Competition requirements and remaining evidence

[About](https://builder.aws.com/build/hackathons/f6996585-e410-3e91-911c-cffaf779e7ae/amplify-your-ideas) · [Official rules](https://builder.aws.com/build/hackathons/f6996585-e410-3e91-911c-cffaf779e7ae/amplify-your-ideas?tab=rules). Summary checked December 12, 2026; official terms govern.

Submit by **January 15, 2027 at 11:59 p.m. Pacific**. Keep the submission publicly accessible through **February 12, 2027 at 11:59 p.m. Pacific**.

- [ ] Verify individual eligibility and one entry per person or team, with at most five people on a team.
- [ ] Resolve the original, previously unpublished work requirement. The repository and a preview date to December 8. Neither proves when anyone first accessed the app, nor does the event define how a development preview counts. Do not infer eligibility from a new commit, a different URL or a repository creation date.
- [ ] Validate category fit. Social Good identifies underserved communities in education, health or climate resilience. Animal welfare alone does not establish this fit.
- [ ] Review the [Amplify run log](amplify-skill-runs.md) against the actual source, Toolkit install receipt, commands and artifact digests. Keep hosted deployment evidence separate. A tick, an installed skill or a configuration file alone does not document use. See [evidence limits](deployment.md).
- [ ] Verify the free tier and capture the final Amplify URL in a fresh signed-out browser. Verify again after campaign close: no signup, payment or timed gate on the free pack. Test all five reveals, story links and recap. Local check: `npm run build && node tools/shop-browser-test.cjs` covers the close and the final minute of availability, not the hosted service.
- [ ] Confirm the public GitHub commit matches the app, runs from its README, has an OSI-approved license (this repo uses MIT), contains no secrets, and has the necessary permissions for all third-party marks and copyrighted work, including article and video.
- [ ] Publish a public video under three minutes on a supported platform. Say the competition name aloud and begin its description with `#AWSAmplifyCompetition`.
- [ ] Prepare the 500+ word build article with app, repository and video links, the problem, implementation, turning point, resource, lessons and cost. Verify links signed out.

## Source and image handling

- [x] Source discovery uses real public BC SPCA homepage listings and their direct appeals.
- [x] The snapshot records a check time and stable case IDs.
- [x] Real appeal photos may be prepared in the private review output; not called original generated art or asserted licensed for public redistribution.
- [ ] Confirm allowed public photo use, credit/crop requirements and video/article scope before publishing real photos; keep originals out of the repo unless that scope is granted.
- [ ] Verify no cropped image contains an inappropriate medical close-up; choose a clear animal portrait where available.
- [ ] No logo, partnership or official sponsorship claim without approval.
- [ ] Say appeal/status checked, not that a reachable page proves an animal still urgently needs funds.
- [ ] Use “Read original appeal” per card; keep the support action clearly separate.
- [ ] Never describe the C$5 example as money actually allocated or raised.
- [ ] Foil/rareness is cosmetic; it does not rank animals by worthiness or care priority.

The shared footer donation link is general. Individual appeals can contain separate dynamic fundraising widgets. Their existence or absence cannot be inferred from the footer alone; route users to the original appeal for case-specific options.

## Evidence to save

Toolkit install/version and a real skill-driven build command; first-source commit; dated sync manifest; local tests and QA screenshots; Amplify plan and deployment result; signed-out live app check; final repo link; actual costs/usage screenshot. Keep account IDs, tokens and private user records out of public proof.
