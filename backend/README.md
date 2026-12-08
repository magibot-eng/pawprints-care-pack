# Staged Amplify Gen 3 backend

`campaign-schema.sql` implements the cloud data layer. It lives outside `migrations/` until the account backend is explicitly enabled. `test-sql.mjs` applies it to real PostgreSQL via PGlite and verifies access controls and contest rules. No AWS Auth or PostgREST endpoint is provisioned or tested by this project yet.

`make-campaign-seed.mjs` creates an inspectable SQL transaction from a validated local five-case manifest. It does not run the SQL, start a campaign or mutate AWS. See [backend setup](../docs/aws-backend.md).
