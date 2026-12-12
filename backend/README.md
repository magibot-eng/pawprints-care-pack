# Amplify Gen 3 backend

The default local build is a guest experience. Signed-in packs need a separately staged Amplify preview with Better Auth, PostgreSQL and the Data API.

- [New charity](../docs/charity-deploy.md) · [Existing preview](preview/README.md) · [Deployment record](../docs/preview-release.md)
- V1 (`campaign-schema.sql`) is the original schema. V2 adds editions, V3 repeated draws and V4 reviewed rosters. Do not apply the V1 seed alone to a new workspace.
- V5 and V6 cover the [protected creator workspace](../docs/creator-workspace.md) and earlier stories. Check the actual migration list, then provision the owner separately.
- [Operator tools](operator/README.md) produce reviewed campaign artifacts. Keep raw evidence and credentials outside web output.

After installing the optional dependencies in the [README](../README.md), run the local SQL and preview tests from the repo root:

```sh
for test in backend/test-*.mjs backend/pack-import-test.mjs backend/preview/test-stage-v2.mjs; do node "$test" || exit 1; done
```

These tests do not demonstrate email delivery or hosted access controls.
