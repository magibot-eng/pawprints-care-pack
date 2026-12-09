"""Fixture-only subprocess tests; optional official mcp SDK interoperability."""
import hashlib
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import unittest

from .mcp import StudioMCP,serve
ROOT=Path(__file__).resolve().parents[1]
URL='https://example.org/appeals/'
def fixture_server(enabled=True):
    def inspect(u,n):
        return [{'url':u+'story-'+str(i+1),'title':'Story '+str(i+1),
                 'evidence':'The volunteers recorded that the animal needed shelter before receiving care at the clinic. '*2} for i in range(9)]
    def draft(rows,n):
        return {'title':'Stories of Care','cards':[{'source_index':i,'evidence_id':0,
                'title':r['title'],'story':'Volunteers helped an animal find shelter before the clinic provided care.'} for i,r in enumerate(rows)]},{'provider':'fixture'}
    return StudioMCP([URL],2 if enabled else 0,inspect,draft)

class ProtocolTest(unittest.TestCase):
    def test_subprocess_and_handshake(self):
        with subprocess.Popen([sys.executable,'-B','-m','packgen.test_mcp','--fixture-server'],cwd=ROOT,
                              stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True) as p:
            def rpc(mid,method,params=None):
                obj={'jsonrpc':'2.0','method':method,'params':params or {}}
                if mid is not None:obj['id']=mid
                p.stdin.write(json.dumps(obj)+'\n');p.stdin.flush()
                if mid is not None:
                    r=json.loads(p.stdout.readline());self.assertEqual(r['id'],mid);return r
            def tool(mid,name,args):return rpc(mid,'tools/call',{'name':name,'arguments':args})['result']
            self.assertEqual(rpc(1,'initialize',{'protocolVersion':'2025-11-25'})['result']['protocolVersion'],'2025-11-25')
            rpc(None,'notifications/initialized')
            self.assertEqual(len(rpc(2,'tools/list')['result']['tools']),3)
            ptext=rpc(3,'prompts/get',{'name':'prepare_charity_pack','arguments':{'url':URL}})['result']['messages'][0]['content']['text']
            self.assertIn('Bedrock call budget',ptext)
            self.assertTrue(tool(4,'inspect_charity_source',{'url':'https://example.org/another/'})['isError'])
            self.assertTrue(tool(5,'generate_charity_pack',{'inspection_id':'wrong'})['isError'])
            evidence=tool(6,'inspect_charity_source',{'url':URL})['structuredContent']
            self.assertEqual(evidence['model_calls_required'],2)
            self.assertEqual(len(evidence['sources']),9)
            got=tool(7,'generate_charity_pack',{'inspection_id':evidence['inspection_id']})['structuredContent']
            self.assertEqual(got['remaining_model_calls'],0)
            self.assertEqual(tool(8,'generate_charity_pack',{'inspection_id':evidence['inspection_id']})['structuredContent'],got)
            handoff=tool(9,'plan_charity_pack_review',{'draft_id':got['draft_id']})['structuredContent']
            self.assertFalse(handoff['can_publish'])
            self.assertEqual(hashlib.sha256(handoff['draft_json'].encode()).hexdigest(),handoff['draft_sha256'])
            self.assertEqual(len(json.loads(handoff['draft_json'])['cards']),9)
            self.assertEqual(rpc(10,'tools/call',{'name':'publish','arguments':{}})['error']['code'],-32602)
            p.stdin.close();self.assertEqual(p.wait(timeout=5),0)
    def test_model_disabled(self):
        s=fixture_server(False)
        it=s.call('inspect_charity_source',{'url':URL})
        with self.assertRaisesRegex(ValueError,'disabled'):
            s.call('generate_charity_pack',{'inspection_id':it['inspection_id']})
    @unittest.skipUnless(importlib.util.find_spec('mcp'),'Optional official Python MCP SDK not installed')
    def test_official_stdio_sdk(self):
        import asyncio
        from mcp import ClientSession,StdioServerParameters
        from mcp.client.stdio import stdio_client
        async def run():
            params=StdioServerParameters(command=sys.executable,args=['-B','-m','packgen.test_mcp','--fixture-server'],cwd=str(ROOT))
            async with stdio_client(params) as streams:
                async with ClientSession(*streams) as cli:
                    await cli.initialize()
                    self.assertEqual(len((await cli.list_tools()).tools),3)
                    self.assertEqual(len((await cli.list_prompts()).prompts),1)
                    await cli.get_prompt('prepare_charity_pack',{'url':URL})
                    ins=await cli.call_tool('inspect_charity_source',{'url':URL})
                    dra=await cli.call_tool('generate_charity_pack',{'inspection_id':ins.structuredContent['inspection_id']})
                    out=await cli.call_tool('plan_charity_pack_review',{'draft_id':dra.structuredContent['draft_id']})
                    self.assertEqual(out.structuredContent['candidate_count'],9)
        asyncio.run(run())

if __name__=='__main__':
    if sys.argv[1:]==['--fixture-server']:serve(fixture_server())
    else:unittest.main(verbosity=2)
