#!/usr/bin/env python3
"""Local human-in-the-loop charity pack studio. No publishing or cloud mutations."""
import argparse, datetime, hashlib, json, math, os, re, subprocess, sys
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from packgen.fetch import canonical, Fetcher
from packgen.extract import Page, score
from packgen.generator import bedrock, validate

MAX_DRAFT = 512_000
MAX_TEXT = 900

def error(message):
    raise ValueError(message)

def valid_draft(draft):
    if not isinstance(draft,dict) or draft.get('schema')!='pawprints.pack.v1' or draft.get('status')!='review_required':
        error('Expected an unpublished pawprints.pack.v1 draft.')
    root=canonical(draft.get('source_root'))
    if root != draft.get('source_root'): error('Source root is not canonical.')
    cards=draft.get('cards')
    if not isinstance(cards,list) or not 5 <= len(cards) <= 12: error('Review needs 5–12 candidates; choose a more focused source with at least five usable stories.')
    seen=set()
    for c in cards:
        if not isinstance(c,dict): error('Invalid candidate.')
        u=canonical(c.get('source_url'))
        if u != c['source_url'] or urlsplit(u).netloc != urlsplit(root).netloc or urlsplit(u).path=='/':
            error('Every source must be a canonical, specific page on the source origin.')
        if u in seen or c.get('id') != hashlib.sha256(u.encode()).hexdigest()[:14]:
            error('Duplicate source or incorrect candidate ID.')
        seen.add(u)
        for field in ('title','story','evidence_quote'):
            if not isinstance(c.get(field),str) or not 1 <= len(c[field]) <= MAX_TEXT:
                error('Candidate text or evidence is missing or too long.')
        img=c.get('image_reference')
        if img:
            # A reference may come from a CDN, but it is never fetched or copied here.
            if canonical(img)!=img: error('Image reference is not a canonical HTTPS URL.')
    return draft

def safe_print(value):
    # Remote text must never inject terminal escape/control sequences.
    return ''.join(c if c.isprintable() or c=='\n' else ' ' for c in str(value))

def ask(label, default=None, *, reader=input):
    suffix=' ['+safe_print(default)+']' if default else ''
    v=reader(label+suffix+': ').strip()
    return v or default or ''

def review(draft_bytes, *, reader=input, output=print):
    if len(draft_bytes)>MAX_DRAFT: error('Draft exceeds 512 KB.')
    try: draft=valid_draft(json.loads(draft_bytes))
    except (ValueError,UnicodeError,RecursionError) as e: error('Invalid draft: '+str(e))
    output('\nREVIEW REQUIRED — nothing is published, paid or distributed.')
    output('Source root: '+safe_print(draft['source_root'])+'\nRetrieved: '+safe_print(draft.get('retrieved_at','unknown')))
    output('Review each source and its evidence; models may misstate or omit facts.')
    for i,c in enumerate(draft['cards'],1):
        output('\n['+str(i)+'] '+safe_print(c['title'])+'\n  STORY: '+safe_print(c['story'])+
               '\n  EVIDENCE: '+safe_print(c['evidence_quote'])+'\n  SOURCE: '+safe_print(c['source_url'])+
               '\n  IMAGE REFERENCE (not downloaded): '+safe_print(c.get('image_reference') or 'none'))
    if ask('Type AUTHORIZED to confirm permission to use this source and its stories',reader=reader)!='AUTHORIZED':
        error('Source use not explicitly authorized; nothing exported.')
    pick=ask('Select 5–12 candidate numbers, comma separated',reader=reader)
    try: indices=[int(x.strip())-1 for x in pick.split(',')]
    except ValueError: error('Selection must be five distinct candidate numbers.')
    if not 5<=len(indices)<=12 or len(set(indices))!=len(indices) or any(not 0<=i<len(draft['cards']) for i in indices):
        error('Select 5–12 distinct valid candidate numbers.')
    title=ask('Campaign title',draft.get('title','Charity Story Pack'),reader=reader)
    cards=[]
    for i in indices:
        c=draft['cards'][i]
        output('\nREVIEWING '+safe_print(c['source_url'])+'\nEvidence: '+safe_print(c['evidence_quote']))
        card_title=ask('Approved title',c['title'],reader=reader)
        card_story=ask('Approved story',c['story'],reader=reader)
        finish=ask('Finish (standard/foil/gold)','standard',reader=reader)
        if finish not in ('standard','foil','gold'): error('Unsupported finish.')
        if ask('Type VERIFIED to confirm source, facts and edit',reader=reader)!='VERIFIED':
            error('Card not explicitly approved; nothing exported.')
        cards.append(dict(draft_card_id=c['id'],source_url=c['source_url'],approved=True,title=card_title,story=card_story,finish=finish))
    output('\nImage policy: references are never exported as assets. Document verified permission if assets will be used later.')
    rights=ask('Asset rights (no-assets / permission-obtained)',reader=reader)
    if rights not in ('no-assets','permission-obtained'): error('Choose no-assets or permission-obtained.')
    rights_note=ask('Rights evidence (required for permission-obtained)',reader=reader) if rights=='permission-obtained' else ''
    if rights=='permission-obtained' and len(rights_note)<8: error('Provide traceable rights evidence.')
    # Freeze selected cards as a new draft and tie approval to its exact bytes;
    # preserve original separately. The V2 adapter checks 5–12 via V1 guards.
    selected=dict(draft)
    selected['cards']=[draft['cards'][i] for i in indices]
    selected_bytes=(json.dumps(selected,ensure_ascii=False,indent=2)+'\n').encode()
    approval=dict(schema='pawprints.pack.approval.v1',approved=True,draft_sha256=hashlib.sha256(selected_bytes).hexdigest(),title=title,cards=cards)
    if ask('Type APPROVE EXPORT to create a local immutable review archive',reader=reader)!='APPROVE EXPORT':
        error('Export not approved.')
    return selected_bytes, approval, dict(source_use='operator-declared-authorized',asset_rights=rights,rights_evidence=rights_note,original_draft_sha256=hashlib.sha256(draft_bytes).hexdigest())

def export(out, original, selected, approval, rights, start, days):
    # Validate all schedules, text and links using the existing importer *before*
    # writing a single artifact. It emits offline SQL and never contacts a DB.
    if not re.fullmatch(r'\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d)?(?:Z|[+-]\d\d:\d\d)', start): error('Start must be an ISO timestamp with timezone.')
    if days not in range(7,15): error('Duration must be 7–14 days.')
    import tempfile
    approval_bytes=(json.dumps(approval,ensure_ascii=False,indent=2)+'\n').encode()
    with tempfile.TemporaryDirectory(prefix='paw-review-') as temp:
        d=Path(temp)/'draft.json'; a=Path(temp)/'approval.json'
        d.write_bytes(selected);a.write_bytes(approval_bytes)
        p=subprocess.run(['node',str(ROOT/'backend/operator/import-v2.mjs'),str(d),str(a),start,str(days),'--approve-offline'],
                         cwd=ROOT,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=15)
        if p.returncode: error('Import validation refused: '+p.stderr.decode('utf-8','replace')[:1000])
        sql=p.stdout
    manifest=dict(schema='pawprints.operator.export.v1',created_at=datetime.datetime.now(datetime.timezone.utc).isoformat(),campaign_start=start,duration_days=days,
       **rights, artifacts={k:hashlib.sha256(v).hexdigest() for k,v in {'original-draft.json':original,'selected-draft.json':selected,'approval.json':approval_bytes,'offline.sql':sql}.items()},
       note='Local review artifact only. SQL is NOT applied; images are NOT exported.')
    artifacts={'original-draft.json':original,'selected-draft.json':selected,'approval.json':approval_bytes,'offline.sql':sql,
               'manifest.json':(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n').encode()}
    out=Path(out)
    out.mkdir(mode=0o700)  # exclusive: never overwrite an earlier approval
    try:
        for name,data in artifacts.items():
            fd=os.open(out/name,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o400)
            with os.fdopen(fd,'wb') as f: f.write(data)
    except Exception:
        # Do not silently remove partially created audit evidence.
        raise
    return manifest

def discover_v2(url, limit=12):
    """Reuse pinned HTTPS/robots/budget and Page/score logic; at most 15 pages."""
    f=Fetcher(canonical(url))
    first,raw=f.get(f.start); first_page=Page(first,raw)
    rows={}; seen={first}; queue={}
    def add(page):
        for u,label in page.links:
            v=score(u,label)
            if v>0 and u not in seen:queue[u]=max(v,queue.get(u,0))
    add(first_page)
    if len(first_page.row()['evidence'])>=100:rows[first]=first_page.row()
    while queue and len(seen)<15 and len(rows)<limit:
        u=max(queue,key=lambda x:queue[x]);queue.pop(u);seen.add(u)
        try:
            final,raw=f.get(u);page=Page(final,raw);add(page);row=page.row()
            if row['title'] and len(row['evidence'])>=100:rows[final]=row
        except (ValueError,OSError):continue
    if not rows:error('No usable source pages found.')
    return list(rows.values())

def run_generator(url,mode,output):
    url=canonical(url)
    output('Inspecting public pages with bounded same-origin fetcher…')
    rows=discover_v2(url)
    if mode=='inspect':return (json.dumps(rows,ensure_ascii=False,indent=2)+'\n').encode()
    output('Up to '+str(math.ceil(len(rows)/5))+' Bedrock calls may incur charges.')
    cards=[]; provenance=[]
    for offset in range(0,len(rows),5):
        batch=rows[offset:offset+5]
        proposed,meta=bedrock(batch,min(5,len(batch)))
        part=validate(url,batch,proposed,meta,len(batch))
        cards.extend(part['cards']);provenance.append(meta)
        output('Reviewed by model: '+str(min(offset+5,len(rows)))+'/'+str(len(rows))+' source pages.')
    result={'schema':'pawprints.pack.v1','status':'review_required','source_root':url,
       'retrieved_at':datetime.datetime.now(datetime.timezone.utc).isoformat(),
       'title':'Charity Story Pack','generated_by':provenance,'source_pages':len(rows),
       'requested_cards':len(rows),'cards':cards,
       'editorial_note':'AI draft only; no payment, rights, urgency, or charity affiliation inferred.'}
    return (json.dumps(result,ensure_ascii=False,indent=2)+'\n').encode()

def main():
    ap=argparse.ArgumentParser(description=__doc__)
    sub=ap.add_subparsers(dest='cmd',required=True)
    p=sub.add_parser('inspect',help='Discover sources, no Bedrock');p.add_argument('url')
    p=sub.add_parser('draft',help='Generate draft using Bedrock after explicit confirmation');p.add_argument('url');p.add_argument('--output',required=True)
    p=sub.add_parser('review',help='Interactively review a local draft and export offline artifacts');p.add_argument('draft');p.add_argument('--out',required=True);p.add_argument('--start',required=True);p.add_argument('--days',type=int,required=True)
    a=ap.parse_args()
    if a.cmd=='inspect':
        print(safe_print(run_generator(a.url,'inspect',print).decode('utf8')))
    elif a.cmd=='draft':
        if input('Type GENERATE to authorize up to three Bedrock calls: ').strip()!='GENERATE': error('Generation cancelled.')
        raw=run_generator(a.url,'draft',print)
        valid_draft(json.loads(raw))
        fd=os.open(a.output,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
        with os.fdopen(fd,'wb') as f:f.write(raw)
        print('Draft saved. Review before use: '+a.output)
    else:
        raw=Path(a.draft).read_bytes()
        selected,approval,rights=review(raw)
        manifest=export(a.out,raw,selected,approval,rights,a.start,a.days)
        print('Local, non-published review archive created: '+a.out)
        print('Approval SHA-256: '+manifest['artifacts']['approval.json'])
if __name__=='__main__':
    try: main()
    except (ValueError,OSError,subprocess.TimeoutExpired,EOFError,KeyboardInterrupt) as e:
        print('Studio stopped: '+str(e),file=sys.stderr);sys.exit(1)
