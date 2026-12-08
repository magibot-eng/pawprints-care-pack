# Pawprints source-review adapter

The existing `python3 -m packgen` and stdio agent tool remain the simplest options for single operators. This optional adapter supports a trusted local script that needs predictable JSON error responses and, with explicit approval for model use, one response containing both the review draft and its standalone evidence HTML. It does not belong in the web app or any hosted endpoint.

Run it from the repository in a private terminal session:

```sh
export PAWPRINTS_REVIEW_TOKEN="$(python3 -c 'import secrets; print(secrets.token_urlsafe(32))')"
python3 backend/review-service/serve.py
```

Use the same environment variable in a separate shell for the local caller. Do not paste the token into a browser, URLs, screenshots, chat, or logs. Defer to the CLI if you cannot safely share a local environment. The JSON body defaults to source inspection, which does not invoke Bedrock:

```sh
printf 'header = "Authorization: Bearer %s"\n' "$PAWPRINTS_REVIEW_TOKEN" |
  curl --config - --silent --show-error --fail-with-body http://127.0.0.1:8787/v1/review \
  -H 'Content-Type: application/json' \
  --data '{"url":"https://medical.spca.bc.ca/","limit":5,"mode":"inspect"}'
```

- `inspect` returns evidence candidates and their source URLs. It opens only public pages permitted by the existing crawler.
- With explicitly approved Bedrock access and budget, restart using `--allow-model`, then submit `"mode":"draft"`. This calls the existing generator once and returns `draft` and `preview_html`. Use a focused appeal listing to minimize cost and irrelevant extraction. A draft may incur model charges; leaving the flag off blocks all model runs.
- Hand the `draft` JSON to the pack-import operator only after checking each story against its evidence quote and actual page. Do not treat images as licensed, infer charity affiliation or donation handling, or publish directly. The service returns no files, modifies no catalog and does not sign in, message a charity, or collect funds. To inspect HTML, save the returned `preview_html` field as a local file; never insert source evidence as raw HTML in another tool. Keep source excerpts private until cleared as necessary.

Only local `POST /v1/review` is served. Exact Host, operator Bearer token, no browser Origin or Fetch Metadata, and no CORS allowlist prevent normal browser cross-site calls. Never expose the port with tunneling, proxies, shared browser sessions, containers binding externally or proxy auto-forwarding. One run executes at a time; 4 KiB input, 256 KiB response, 50-second subprocess deadline, and 12 runs per process are the defaults. The subprocess limit includes the existing crawler and optional model request. Error responses have `error.code` and `error.message`; input mistakes, gated drafts, exhausted runs and timeouts are distinguishable.

Fixture-only tests (no source site or Bedrock traffic):

```sh
python3 -B backend/review-service/test_service.py
```
