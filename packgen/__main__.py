import argparse,json,sys
from pathlib import Path
from .generator import discover, generate
from .render import preview
p=argparse.ArgumentParser(description='Draft a source-grounded charity story pack. Does not publish or take payments.')
p.add_argument('url',help='A public HTTPS charity story listing or appeal URL')
p.add_argument('--limit',type=int,choices=range(1,6),default=5)
p.add_argument('--output',type=Path)
p.add_argument('--preview',type=Path,help='Write a standalone evidence-review HTML sheet')
p.add_argument('--sources-only',action='store_true',help='Inspect candidates without invoking Bedrock')
a=p.parse_args()
try:
    v=discover(a.url,a.limit) if a.sources_only else generate(a.url,a.limit)
    content=json.dumps(v,ensure_ascii=False,indent=2)+'\n'
    if a.preview and not a.sources_only:a.preview.write_text(preview(v),encoding='utf-8')
    if a.output:a.output.write_text(content,encoding='utf-8')
    else:sys.stdout.write(content)
except (ValueError,OSError,RuntimeError) as e:
    print('Pawprints: '+str(e),file=sys.stderr);raise SystemExit(1)
