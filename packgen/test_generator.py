import json
from types import SimpleNamespace
import unittest
from unittest.mock import patch
from .extract import Page,score
from .fetch import canonical,public_addresses
from .generator import bedrock, generate
from .mcp import process

ROOT='https://example.org/stories/'
DATA=[
 {'url':ROOT+'raven','title':'Raven rescue','evidence':'A raven arrived at the clinic and later returned to the wild. A thoughtful rescue team helped.','image_url':'https://example.org/raven.jpg'},
 {'url':ROOT+'seal','title':'Seal story','evidence':'The clinic provided care for a rescued seal found near the harbour.','image_url':None}]
VALID={'title':'Wildlife Stories','cards':[{'source_index':0,'title':'A raven returns','story':'A rescued raven returned to the wild after a clinic visit.','evidence_id':0}]}

class TestPack(unittest.TestCase):
    def test_citations_and_nonpublication(self):
        def proposal(rows,limit):
            return {'cards':VALID['cards']+[dict(VALID['cards'][0],source_index=1,evidence_id=999),VALID['cards'][0]]},{'provider':'fake'}
        p=generate(ROOT,gather=lambda *a: DATA,draft=proposal)
        self.assertEqual(len(p['cards']),1)
        self.assertEqual(p['cards'][0]['source_url'],DATA[0]['url'])
        self.assertEqual(p['cards'][0]['image_status'],'reference_only')
        self.assertEqual(p['status'],'review_required')
    def test_uncited_is_rejected(self):
        with self.assertRaises(ValueError):generate(ROOT,gather=lambda *a:DATA,draft=lambda *a:({'cards':[dict(VALID['cards'][0],evidence_id='This passage was invented')]},{}))
    def test_domain_guard(self):
        for url in ['http://example.org','https://example.org:444','https://127.0.0.1','https://u:p@example.org','https://example.org\\@evil.example']:
            with self.subTest(url=url),self.assertRaises(ValueError):canonical(url)
        with patch('socket.getaddrinfo',return_value=[(None,None,None,None,('10.0.0.1',443))]),self.assertRaises(ValueError):
            public_addresses('example.org')
        self.assertEqual(canonical('https://example.org/a#sec'),'https://example.org/a')
    def test_parser(self):
        page=Page(ROOT,'<h1>Our <b>Stories</b></h1><script>ignore</script><p>A rescued fox was returned to suitable wildlife habitat.</p><a href="/stories/fox">Read fox story</a><a href="https://outside.example/story">No</a>')
        self.assertEqual(page.row()['title'],'Our Stories')
        self.assertEqual(page.links,[(ROOT+'fox','Read fox story')])
        self.assertGreater(score(*page.links[0]),0)
    def test_converse_and_tokens(self):
        def fake(cmd,**kw):
            self.assertIn('converse',cmd);self.assertNotIn('shell',kw)
            return SimpleNamespace(returncode=0,stdout=json.dumps({'output':{'message':{'content':[{'text':json.dumps(VALID)}]}},'usage':{'inputTokens':5,'outputTokens':7}}))
        proposal,meta=bedrock(DATA,5,run=fake)
        self.assertEqual(proposal,VALID)
        self.assertEqual(meta['output_tokens'],7)
    def test_local_plugin(self):
        self.assertIsNone(process({'jsonrpc':'2.0','method':'notifications/initialized'}))
        t=process({'jsonrpc':'2.0','id':1,'method':'tools/list'})
        self.assertEqual(t['result']['tools'][0]['name'],'generate_charity_pack')
        r=process({'jsonrpc':'2.0','id':2,'method':'tools/call','params':{'name':'generate_charity_pack','arguments':{'url':ROOT}}},generate_pack=lambda u,n:{'source_root':u})
        self.assertEqual(json.loads(r['result']['content'][0]['text'])['source_root'],ROOT)

if __name__=='__main__':unittest.main()
