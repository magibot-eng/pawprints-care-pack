"""Operator-only loopback JSON adapter for the existing Pawprints CLI."""
import argparse
import hmac
import json
import os
import re
import signal
import socket
import subprocess
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from packgen.fetch import canonical
from packgen.render import preview

MAX_BODY = 4096
MAX_RESULT = 256 * 1024


class RequestError(Exception):
    def __init__(self, status, code, message):
        self.status, self.code, self.message = status, code, message


def input_for(raw):
    def object_pairs(pairs):
        obj = {}
        for k, v in pairs:
            if k in obj:
                raise RequestError(400, "duplicate_field", "Each field may appear only once.")
            obj[k] = v
        return obj
    try:
        value = json.loads(raw.decode("utf-8"), object_pairs_hook=object_pairs)
    except (ValueError, UnicodeError, RecursionError):
        raise RequestError(400, "invalid_json", "Send a UTF-8 JSON object.") from None
    if type(value) is not dict:
        raise RequestError(400, "invalid_json", "Send a UTF-8 JSON object.")
    if set(value) - {"url", "limit", "mode"}:
        raise RequestError(400, "unknown_field", "Only url, limit, and mode are accepted.")
    if not isinstance(value.get("url"), str):
        raise RequestError(400, "invalid_url", "url must be a public HTTPS URL string.")
    try:
        url = canonical(value["url"])
    except (ValueError, UnicodeError):
        raise RequestError(400, "invalid_url", "Use a public HTTPS hostname without credentials or a custom port.") from None
    limit = value.get("limit", 5)
    if type(limit) is not int or not 1 <= limit <= 5:
        raise RequestError(400, "invalid_limit", "limit must be an integer from 1 to 5.")
    mode = value.get("mode", "inspect")
    if mode not in ("inspect", "draft"):
        raise RequestError(400, "invalid_mode", 'mode must be "inspect" or "draft".')
    return url, limit, mode


def generator_cli(url, limit, mode, timeout):
    command = [sys.executable, "-m", "packgen", "--limit", str(limit)]
    if mode == "inspect":
        command.append("--sources-only")
    command.append(url)
    env = {k:v for k,v in os.environ.items() if k != "PAWPRINTS_REVIEW_TOKEN"}
    with subprocess.Popen(command, cwd=ROOT, text=False, stdin=subprocess.DEVNULL, env=env,
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE, start_new_session=True) as proc:
        try:
            stdout, stderr = proc.communicate(timeout=timeout)
        except subprocess.TimeoutExpired:
            try:
                os.killpg(proc.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            proc.communicate()
            raise RequestError(504, "run_timeout", "Inspection exceeded the run limit; try a more focused source URL.") from None
    if proc.returncode:
        for line in stderr[:4096].decode("utf-8", "replace").splitlines():
            if line.startswith("Pawprints: "):
                msg = "".join(c for c in line[11:] if c.isprintable())[:300]
                raise RequestError(422, "source_or_draft_error", msg)
        raise RequestError(502, "generator_error", "The generator could not complete this run.")
    if len(stdout) > MAX_RESULT:
        raise RequestError(502, "oversize_result", "Generator output exceeded the review response limit.")
    try:
        return json.loads(stdout)
    except (ValueError, UnicodeError):
        raise RequestError(502, "generator_result", "The generator did not return usable JSON.") from None


class ReviewServer(HTTPServer):
    request_queue_size = 2
    def __init__(self, port, token, *, runs=12, timeout=50, allow_model=False, run=generator_cli):
        self.token, self.runs, self.timeout, self.allow_model = token, runs, timeout, allow_model
        self.run_generator = run
        super().__init__(("127.0.0.1", port), Handler)

    def get_request(self):
        conn, addr = super().get_request()
        conn.settimeout(4)
        return conn, addr


class Handler(BaseHTTPRequestHandler):
    server_version = "PawprintsReview"
    sys_version = ""

    def log_message(self, *_):
        pass  # Neither source URLs nor authentication headers belong in operator logs.

    def send_json(self, status, body):
        data = json.dumps(body, ensure_ascii=False).encode("utf-8")
        if len(data) > MAX_RESULT:
            status = 502
            data = b'{"error":{"code":"oversize_result","message":"Review response exceeded the size limit."}}'
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
        self.send_header("Connection", "close")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def review_request(self):
        expected = f"127.0.0.1:{self.server.server_port}"
        hosts = self.headers.get_all("Host") or []
        if hosts != [expected] or self.headers.get_all("Origin") or self.headers.get_all("Sec-Fetch-Site"):
            raise RequestError(403, "not_local_operator", "Use the loopback URL from a trusted local terminal; browsers are not clients.")
        prefixes = self.headers.get_all("Authorization") or []
        wanted = ("Bearer " + self.server.token).encode("ascii")
        received = prefixes[0].encode("latin-1") if len(prefixes) == 1 else b""
        if not hmac.compare_digest(received, wanted):
            raise RequestError(401, "operator_token_required", "A valid operator Bearer token is required.")
        if self.path != "/v1/review":
            raise RequestError(404, "not_found", "POST JSON to /v1/review.")
        length = self.headers.get_all("Content-Length") or []
        if self.headers.get_all("Transfer-Encoding") or len(length) != 1 or not re.fullmatch(r"[0-9]{1,8}", length[0]):
            raise RequestError(411, "length_required", "Use one fixed Content-Length and no Transfer-Encoding.")
        size = int(length[0])
        if size > MAX_BODY:
            raise RequestError(413, "body_too_large", f"Request body cannot exceed {MAX_BODY} bytes.")
        if self.headers.get_content_type() != "application/json":
            raise RequestError(415, "unsupported_media_type", "Use Content-Type: application/json.")
        try:
            raw = self.rfile.read(size)
        except (TimeoutError, socket.timeout):
            raise RequestError(408, "body_timeout", "The request body did not arrive in time.") from None
        if len(raw) != size:
            raise RequestError(400, "incomplete_body", "The request body was incomplete.")
        url, limit, mode = input_for(raw)
        if mode == "draft" and not self.server.allow_model:
            raise RequestError(403, "draft_disabled", "Draft generation is disabled; use inspect mode, or explicitly enable Bedrock when starting the service.")
        if self.server.runs <= 0:
            raise RequestError(429, "run_limit", "This operator session used its allowed runs; restart it deliberately.")
        self.server.runs -= 1
        result = self.server.run_generator(url, limit, mode, self.server.timeout)
        body = {"status":"review_required", "mode":mode, "remaining_runs":self.server.runs}
        if mode == "draft":
            if type(result) is not dict or result.get("status") != "review_required":
                raise RequestError(502, "generator_result", "No reviewable draft was returned.")
            body.update(draft=result, preview_html=preview(result))
        else:
            if not isinstance(result, list):
                raise RequestError(502, "generator_result", "No reviewable sources were returned.")
            body.update(sources=result)
        return body

    def do_POST(self):
        try:
            status, result = 200, self.review_request()
        except RequestError as exc:
            status, result = exc.status, {"error":{"code":exc.code, "message":exc.message}}
        except Exception:
            status, result = 502, {"error":{"code":"review_failure", "message":"Could not prepare the review; use the CLI for diagnosis."}}
        try:
            self.send_json(status, result)
        except OSError:
            pass

    def no_method(self):
        self.send_json(405, {"error":{"code":"method_not_allowed", "message":"Only POST JSON is supported."}})

    do_GET = do_OPTIONS = do_HEAD = do_PUT = do_PATCH = do_DELETE = no_method


def bounded(lo, hi):
    def value(raw):
        n = int(raw)
        if not lo <= n <= hi:
            raise argparse.ArgumentTypeError(f"Expected {lo}–{hi}.")
        return n
    return value


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--port", type=bounded(1024,65535), default=8787)
    p.add_argument("--max-runs", type=bounded(1,30), default=12)
    p.add_argument("--timeout", type=bounded(5,90), default=50)
    p.add_argument("--allow-model", action="store_true", help="Enable explicit draft calls to Bedrock (can incur costs).")
    a = p.parse_args()
    token = os.environ.get("PAWPRINTS_REVIEW_TOKEN", "")
    if not re.fullmatch(r"[A-Za-z0-9_-]{32,128}", token):
        p.error("Set PAWPRINTS_REVIEW_TOKEN to a random URL-safe token (32–128 characters).")
    with ReviewServer(a.port, token, runs=a.max_runs, timeout=a.timeout, allow_model=a.allow_model) as server:
        print(f"Review only: http://127.0.0.1:{a.port}/v1/review", file=sys.stderr, flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
