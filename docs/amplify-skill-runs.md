# Amplify build evidence

Append one row per verified run. Never backfill unknown activity. Record the source and changes, skill version and digest, references used, observed commands/results, output digest and deployment ID or “not deployed.” Add a separate row for a cloud deployment or correction. Keep raw account data, local paths, keys and user material out of this file.

| UTC | Source + change | Skill + references | Work and checks | Artifact | Hosted deployment |
| --- | --- | --- | --- | --- | --- |
| 2026-12-12 14:53:58–14:54:04 | `b3e8392061198a6824f3b2fe252e2546a36c1f6c` plus four-file patch A | AWS Amplify v3, SKILL.md SHA-256 `14ff3d0279a0b3cd783ef6f13881cd97fbfe05a9ff7fe2bf0679a6974cfff551`, core-app and deployment-deploy | Gen 3 locked install, preview exclusions and image allowlist. Config-driven `npm ci`, `npm run build`, `npm test`, ignore and staging tests below passed locally. | Guest manifest SHA-256 `3e3a958764a9a05e9be72aa193c484decb59cc5caac38afbccd6e5bde46baacc` | Not deployed |

## Run A: lock the build and keep local review material out of source uploads

**Install.** At 14:49:35 UTC the AWS Agent Toolkit in AWS CLI 2.43.5 reported “Installed aws-amplify (v3) to Codex” in an isolated development home. The installed-skills listing included aws-amplify. A separate build worker read that installation, not a manually reconstructed prompt. [AWS setup guide](https://docs.aws.amazon.com/amplify/latest/userguide/deploy-with-ai-agents.html). This records work on December 12 only.

**Decision.** The existing amplify.jsonc selects Gen 3. The skill's references/core-app.md (SHA-256 `1f918b9c945faa71b8ca9ea9fea18facff3043f1f7c824a03cbfbd9541a268b0`) describes the install override and warns that deploy.exclude_files is ignored. References/deployment-deploy.md (SHA-256 `a4e350386eaeadffafb207e286a830ccdd5f62e385757e9fd759b32ea10551a5`) describes working-tree uploads and both ignore files. The old directory-only patterns missed files and links. Both rule sets now exclude the local review inputs by name. Only a separately staged, explicitly requested photo preview reopens the nine named files, not a whole folder. No credentials or real photos were used for this test.

**Patch A.** SHA-256 `e44131447c6a958edf45958aeb0f5e6a6b442164926c73a7d4dc5cb5f35c5dd8` covers only the build and upload rules. From a checkout with exactly those changes applied to the base, reproduce with:

```sh
git diff --abbrev=7 b3e8392061198a6824f3b2fe252e2546a36c1f6c -- .amplifyignore .gitignore amplify.jsonc backend/preview/stage.mjs | shasum -a 256
```

**Execution.** With a fresh working tree, no backend environment, Node 26.8.1 and npm 11.19.0, the worker parsed deploy.install, deploy.build and deploy.output_directory from amplify.jsonc and executed the commands below. The package cache was warm, node_modules absent. The optional local database tests used PGlite 0.6.3 via PGLITE_MODULE, pointing to its dist/index.js outside the checkout. The normal guest build and ignore test need neither AWS access nor an installed skill.

```sh
npm ci
npm run build
npm test
python3 -B tools/amplify-upload-test.py
node backend/preview/test-stage-v2.mjs  # requires PGlite
shasum -a 256 dist/* | shasum -a 256
```

- npm installed 61 packages, with a warning about esbuild's postinstall allow-list. The renderer bundled successfully. Lockfile SHA-256 remained `061b70324a645aa5521aef4dd16f2288ef1edf33833bc0f490990c53d2567b40`.
- Payment, campaign, account, portable build, offline preflight and nine generator/MCP tests passed. PGlite checked five reveals for a separate fixture plus the six migration and staging checks.
- Each ignore file was evaluated independently via Git matching: eight ordinary files, eight directories and sixteen links excluded; public control included. Nine dummy IDs passed only in photo staging. An extra file and a private link stayed blocked. This tests patterns, not AWS's remote packager.
- A targeted scan of 129 source files, the new ignore test and two outputs flagged no selected credential patterns, private paths or embedded case-photo bytes. This is not a comprehensive secret audit. The guest output showed C$0.00 due and no charge. A separate external charity link is not in-app settlement.

| Guest file | Bytes | SHA-256 |
| --- | ---: | --- |
| index.html | 291205 | `d5a8775f5f57db86113629bdeaad7dd40962d2108db70c5d03960aee81df538f` |
| rip3d.js | 576754 | `d2b9221bbd9284cb729cc7f804b5e194ac866d52096cd35e37add10fdf6daed5` |

**Not established.** A separate read-only check on December 12 saw npm install in the existing cloud app settings and V1–V5 applied in preview. No Git link was visible in the returned settings. V6 was tested locally only. No deployment, cloud migration, hosted sign-in or free-tier cost verification took place in this run. A Git push alone is not evidence of deployment. This record documents actual local skill use, not a decision by the organizer.
