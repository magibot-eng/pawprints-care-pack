"""Local stdio agent adapter. No public crawl endpoint or publish capability."""
import json
import sys
from .generator import generate

TOOL={
 'name':'generate_charity_pack',
 'description':'Draft a review-only collectible pack from a public charity stories or appeal website using Amazon Bedrock. Outputs exact evidence and original source URLs. Does not publish, contact charities, or collect funds.',
 'inputSchema':{'type':'object','properties':{'url':{'type':'string','format':'uri'},'limit':{'type':'integer','minimum':1,'maximum':5,'default':5}},'required':['url'],'additionalProperties':False},
 'annotations':{'readOnlyHint':True,'destructiveHint':False,'openWorldHint':True}
}
VERSIONS=('2025-06-18','2025-03-26','2024-11-05')
def process(m, *, generate_pack=generate):
    if not isinstance(m,dict) or m.get('jsonrpc')!='2.0':return error(None,-32600,'Invalid request')
    if 'id' not in m:return None
    mid=m['id']; method=m.get('method'); params=m.get('params') or {}
    if not isinstance(params,dict):return error(mid,-32602,'Invalid params')
    if method=='initialize':
        req=params.get('protocolVersion')
        result={'protocolVersion':req if req in VERSIONS else VERSIONS[0],
                'capabilities':{'tools':{'listChanged':False}},'serverInfo':{'name':'pawprints-pack-generator','version':'0.1.0'}}
    elif method=='ping':result={}
    elif method=='tools/list':result={'tools':[TOOL]}
    elif method=='tools/call':
        if params.get('name')!=TOOL['name']:return error(mid,-32602,'Unknown tool')
        args=params.get('arguments')
        if not isinstance(args,dict) or not isinstance(args.get('url'),str) or set(args)-{'url','limit'}:
            return error(mid,-32602,'Expected url and optional limit')
        try:
            v=generate_pack(args['url'],args.get('limit',5))
            result={'content':[{'type':'text','text':json.dumps(v,ensure_ascii=False)}]}
        except (ValueError,OSError,RuntimeError) as e:
            result={'content':[{'type':'text','text':str(e)}],'isError':True}
    else:return error(mid,-32601,'Method not found')
    return {'jsonrpc':'2.0','id':mid,'result':result}
def error(mid,code,message):return {'jsonrpc':'2.0','id':mid,'error':{'code':code,'message':message}}
def main():
    for line in sys.stdin:
        try:
            v=process(json.loads(line))
        except json.JSONDecodeError:v=error(None,-32700,'Invalid JSON')
        except Exception:v=error(None,-32603,'Pack generator failed')
        if v is not None:
            print(json.dumps(v,ensure_ascii=False),flush=True)
if __name__=='__main__':main()
