import http.client
import json
import threading
import unittest
from serve import ReviewServer, RequestError, input_for

TOKEN = "x" * 32
URL = "https://animals.example/story"
PACK = {"title":"Safe <draft>", "source_pages":1, "status":"review_required", "cards":[
    {"source_url":URL,"title":"<script>bad</script>","story":"A dog found a home.","evidence_quote":"Dogs find homes through the centre."}
]}


class ReviewTests(unittest.TestCase):
    def setUp(self):
        self.calls = []
        def fixture(url, limit, mode, timeout):
            self.calls.append((url, limit, mode, timeout))
            if url.endswith("/fail"):
                raise RequestError(504,"run_timeout","Fixture timeout")
            return PACK if mode == "draft" else [{"url":url,"title":"Adoptable stories"}]
        self.server = ReviewServer(0, TOKEN, runs=2, run=fixture)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(1)

    def call(self,obj=None,*,headers=None,method="POST",raw=None):
        h={"Authorization":"Bearer "+TOKEN, "Content-Type":"application/json"}
        h.update(headers or {})
        b=raw if raw is not None else json.dumps(obj or {"url":URL})
        with_conn=http.client.HTTPConnection("127.0.0.1", self.server.server_port,timeout=2)
        try:
            with_conn.request(method,"/v1/review",body=b,headers=h)
            r=with_conn.getresponse()
            return r.status, json.loads(r.read()), dict(r.getheaders())
        finally:
            with_conn.close()

    def test_inspect_budget_and_auth(self):
        self.assertEqual(self.call(headers={"Authorization":"Bearer wrong"})[0],401)
        status,body,h=self.call()
        self.assertEqual((status,body["status"],body["remaining_runs"]),(200,"review_required",1))
        self.assertNotIn("Access-Control-Allow-Origin",h)
        self.assertEqual(self.calls[0],(URL,5,"inspect",50))
        self.assertEqual(self.call()[0],200)
        self.assertEqual(self.call()[0],429)

    def test_host_origin_media_method(self):
        for header in [{"Host":"malicious.example"}, {"Origin":"https://malicious.example"},{"Sec-Fetch-Site":"cross-site"}]:
            self.assertEqual(self.call(headers=header)[0],403)
        self.assertEqual(self.call(headers={"Content-Type":"text/plain"})[0],415)
        self.assertEqual(self.call(method="OPTIONS")[0],405)
        self.assertFalse(self.calls)

    def test_input_errors(self):
        for raw,code in [(b"{", "invalid_json"),(b'{"url":"a","url":"b"}',"duplicate_field"),
                         (b'{"url":"http://site.example"}',"invalid_url"), (b'{"url":"https://site.example","limit":true}',"invalid_limit"),
                         (b'{"url":"https://site.example","mode":[]}',"invalid_mode"), (b"x"*4097,"body_too_large")]:
            _,body,_=self.call(raw=raw)
            self.assertEqual(body["error"]["code"],code)
        self.assertFalse(self.calls)

    def test_draft_opt_in_escapes_preview(self):
        self.assertEqual(self.call({"url":URL,"mode":"draft"})[1]["error"]["code"],"draft_disabled")
        self.assertFalse(self.calls)
        self.server.allow_model=True
        status,body,_=self.call({"url":URL,"mode":"draft","limit":2})
        self.assertEqual((status,self.calls[0][1:3]),(200,(2,"draft")))
        self.assertNotIn("<script>",body["preview_html"])
        self.assertIn("&lt;script&gt;",body["preview_html"])
        self.assertEqual(body["draft"]["status"],"review_required")

    def test_run_failure_counts(self):
        self.assertEqual(self.call({"url":"https://animals.example/fail"})[1]["error"]["code"],"run_timeout")
        self.assertEqual(self.call()[1]["remaining_runs"],0)


if __name__=="__main__":
    unittest.main()
