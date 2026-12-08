# Pawprints — The Care Pack

An independent animal-story discovery prototype: open a pet-themed pack, reveal five cards, read each animal's original BC SPCA appeal, and keep a collection. It is not a BC SPCA service or a donation processor.

## Run

Requires Node.js 22.12+ and Python 3. `curl` is used for the source refresh; the optional private photo review also requires Pillow.

```sh
npm run refresh   # fetch current public listings and five linked appeals
npm run build     # generate dist/index.html from the saved snapshot
python3 -m http.server 8080 --directory dist
```

The normal build is dependency-free and uses original animal illustrations. It reads a dated snapshot; it does **not** automatically refresh while a visitor uses the site. For the private visual review only:

```sh
npm run review    # refresh + local source photos + private-review/index.html
```

Do not publish `private-review/` or `.private-photos/` as part of the public repo or Amplify artifact. Those files are excluded from both upload and git patterns. Public photo usage and redistribution scope are not represented as cleared.

## Architecture and current boundary

- `src/`: independently written UI and interactions, no carry-over project source.
- `tools/sync.py`: bounded public-source discovery, plain text extraction and last-good snapshot.
- `data/appeals.json`: checked date, source IDs, source links and short source excerpts.
- `tools/build.mjs`: self-contained static artifact, public/private output modes.
- `amplify.jsonc`: AWS Amplify **Gen 3**, frontend-only, build output `dist`.
- Browser collection/progress is local until the account backend sprint is implemented. A local profile is not a cloud account; local points are not a shared leaderboard.

The C$5 split is illustrative. No funds are collected, divided, verified or attributed to individual animals. Source appeal links and the separate BC SPCA external support action are deliberately distinct.

## Delivery

[Deployment runbook](docs/deployment.md) · [Hackathon and source checklist](docs/release-checklist.md) · [Accounts and campaigns design](docs/accounts-campaigns.md) · [Unexecuted SQL sketch](backend/README.md)

No live AWS URL or GitHub publication is asserted until deployment output and signed-out QA verify them. The public demo should demonstrate its real source-refresh path, not describe a fixed snapshot as a live integration.

## Pack-flow benchmark

The opening sequence and purchase-to-collection decisions are captured in [NBA Top Shot benchmark](docs/top-shot-benchmark.md). This demo does not take payments. The number shown in the shop is illustrative; supporting the charity is a separate action on its official site.

## Toolkit evidence

AWS CLI 2.43.5 installed the official `aws-amplify` v3 skill for Codex. The installed skill's frontend-only workflow produced `amplify.jsonc` with `aws amplifygen3 local init --type frontend-only`; its preview workflow was used for the real Amplify deployment. The initial Amplify deployment ID was `gcf5ds61jp`. Document the exact final deployment ID and reproduce the signed-out ship gate before submission.

## Pack generator and judging evidence

See [competition and UX acceptance](docs/competition-validation.md) for the local Bedrock CLI/MCP tool, its limitations, and how to verify the judging criteria.

## Reusable 3D asset

The [foil pack source kit](assets/pawprints-pack/) includes an editable Blender/glTF model, separate peel strip, front/back textures, a UV template and instructions for recoloring or replacing the artwork. It contains no animal photographs from charity appeals.
