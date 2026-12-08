"""Discover five current listings on the public BC SPCA Medical Emergency homepage."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from html import unescape
from io import BytesIO
import json, re, subprocess, argparse
from pathlib import Path
from urllib.parse import urlparse

BASE='https://medical.spca.bc.ca'
ROOT=Path(__file__).resolve().parent.parent
def get(url, max_bytes=3_000_000):
    p=urlparse(url)
    if p.scheme!='https' or p.netloc!='medical.spca.bc.ca':
        raise ValueError('Unexpected source domain')
    return subprocess.check_output(['curl','--proto','=https','-fsS','--max-time','18','--max-filesize',str(max_bytes),'--retry','1','--retry-max-time','22',url],timeout=45)
def clean(s):
    return re.sub(r'\s+',' ',unescape(re.sub(r'<[^>]*>', ' ', s))).strip()
def get_case(pair):
    i,case_id=pair
    url=f'{BASE}/animal/{case_id}/'
    h=get(url).decode('utf-8','replace')
    title=re.search(r'<h1[^>]*>(.*?)</h1>',h,re.S)
    body=re.search(r'class="animal-story-wysiwyg"[^>]*>(.*?)</div>',h,re.S)
    gallery=re.search(r'class="animal-gallery[^"]*"[^>]*>(.*?)</ul>',h,re.S)
    if not(title and body and gallery):
        raise ValueError(f'Unexpected appeal markup: {case_id}')
    image=re.search(r'<img[^>]*src="([^"]+)"',gallery[1])
    if not image:
        raise ValueError(f'Gallery has no picture: {case_id}')
    name=re.sub(r'^Medical Emergency Fund for\s+','',clean(title[1]),flags=re.I)
    narrative=clean(body[1])
    dog=bool(re.search(r'\b(?:dogs?|puppy|puppies|pups?|canine)\b',narrative[:350],re.I))
    cat=bool(re.search(r'\b(?:cats?|kittens?|feline)\b',narrative[:350],re.I))
    species='Dog' if dog and not cat else 'Cat' if cat and not dog else 'Animal'
    # Source excerpt, not a claim of present urgency or a purported translation.
    excerpt=re.split(r'(?<=[.!?])\s+',narrative,maxsplit=1)[0]
    if len(excerpt.split())>21: excerpt=' '.join(excerpt.split()[:21]).rstrip(',;:')+'…'
    photo_url=unescape(image[1])
    if not photo_url.startswith(BASE+'/wp-content/uploads/'):
        raise ValueError('Unexpected gallery path')
    return dict(id=case_id,name=name,species=species,need='Medical Emergency',story=excerpt,tone=['clay','olive','blue','gold','rose'][i],url=url,photoUrl=photo_url)
def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('--private-photos',action='store_true')
    args=ap.parse_args()
    doc=get(BASE+'/').decode('utf-8','replace')
    ids=list(dict.fromkeys(case_id for classes,case_id in re.findall(r'<div class="([^"]*\banimal-wrapper\b[^"]*)" id="animal-(\d+)"',doc) if 'special' not in classes.split()))[:5]
    if len(ids)!=5: raise SystemExit('Expected at least five listings; previous snapshot untouched.')
    with ThreadPoolExecutor(max_workers=3) as pool:
        rows=list(pool.map(get_case,enumerate(ids)))
    checked=datetime.now(timezone.utc).isoformat()
    (ROOT/'data').mkdir(exist_ok=True)
    p=ROOT/'data'/'appeals.json'
    p.with_suffix('.tmp').write_text(json.dumps(dict(checked=checked,rows=rows),ensure_ascii=False,indent=2)+'\n')
    p.with_suffix('.tmp').replace(p)
    print('Refreshed', ', '.join(x['name'] for x in rows), 'at', checked, flush=True)
    if args.private_photos:
        from PIL import Image, ImageOps
        out=ROOT/'.private-photos'
        out.mkdir(exist_ok=True)
        def save(row):
            with Image.open(BytesIO(get(row['photoUrl'], 8_000_000))) as source:
                img=ImageOps.exif_transpose(source).convert('RGB')
                img.thumbnail((760,760))
                img.save(out/f"{row['id']}.webp", quality=85)
        with ThreadPoolExecutor(max_workers=2) as pool: list(pool.map(save,rows))
        print('Prepared five source photos for private review only.')
if __name__=='__main__': main()
