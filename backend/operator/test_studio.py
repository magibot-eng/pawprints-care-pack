#!/usr/bin/env python3
import hashlib, importlib.util, json, tempfile, unittest
from pathlib import Path
from unittest.mock import patch
p=Path(__file__).with_name('studio.py')
spec=importlib.util.spec_from_file_location('studio',p)
studio=importlib.util.module_from_spec(spec);spec.loader.exec_module(studio)
def fixture(n=5):
    root='https://stories.charity.example.org/'
    cards=[]
    for i in range(n):
        url=root+'story/'+str(i+1)
        cards.append(dict(id=hashlib.sha256(url.encode()).hexdigest()[:14],title='Story '+str(i+1),
          story='A volunteer helped this animal receive care.',source_url=url,
          evidence_quote='A volunteer helped this animal receive care.',image_reference=None))
    return (json.dumps(dict(schema='pawprints.pack.v1',status='review_required',source_root=root,
        retrieved_at='2026-12-08T20:30:00Z',title='Care stories',cards=cards))+'\n').encode()
def responses(rights='no-assets',confirm='APPROVE EXPORT'):
    out=['AUTHORIZED','1,2,3,4,5','','']
    # Last extra blank above is first card's title.
    out += ['','','VERIFIED']
    for _ in range(4): out+=['','','','VERIFIED']
    out += [rights,confirm]
    return iter(out)
def read_from(seq): return lambda _='':next(seq)
class StudioTests(unittest.TestCase):
    def test_complete_and_immutable(self):
        raw=fixture(); sel,approval,rights=studio.review(raw,reader=read_from(responses()),output=lambda *_:None)
        self.assertEqual(len(approval['cards']),5)
        self.assertEqual(approval['draft_sha256'],hashlib.sha256(sel).hexdigest())
        with tempfile.TemporaryDirectory() as tmp:
            out=Path(tmp)/'bundle'
            manifest=studio.export(out,raw,sel,approval,rights,'2026-12-09T00:00:00Z',10)
            self.assertEqual(set(manifest['artifacts']),{'original-draft.json','selected-draft.json','approval.json','offline.sql'})
            sql=(out/'offline.sql').read_text()
            self.assertIn('begin;',sql)
            self.assertIn('published=true',sql) # inspectable SQL only, never executed.
            with self.assertRaises(FileExistsError):studio.export(out,raw,sel,approval,rights,'2026-12-09T00:00:00Z',10)
    def test_refuse_bad_link_and_count(self):
        d=json.loads(fixture());d['cards'][0]['source_url']='https://other.charity.example.org/story/1'
        with self.assertRaisesRegex(ValueError,'origin'):studio.valid_draft(d)
        d=json.loads(fixture());d['cards']=d['cards'][:4]
        with self.assertRaisesRegex(ValueError,'5–12'):studio.valid_draft(d)
    def test_refuse_unapproved(self):
        seq=iter(['AUTHORIZED','1,2,3,4,5','','','','','NO'])
        with self.assertRaisesRegex(ValueError,'not explicitly approved'):studio.review(fixture(),reader=read_from(seq),output=lambda *_:None)
    def test_refuse_short_rights_evidence(self):
        seq=list(responses('permission-obtained'));seq[-1]='weak';seq.append('APPROVE EXPORT')
        with self.assertRaisesRegex(ValueError,'traceable rights'):studio.review(fixture(),reader=read_from(iter(seq)),output=lambda *_:None)
    def test_importer_validation_before_write(self):
        raw=fixture();sel,approval,rights=studio.review(raw,reader=read_from(responses()),output=lambda *_:None)
        approval['cards'][0]['story']='<img src=x> Donate now $10'
        with tempfile.TemporaryDirectory() as tmp:
            out=Path(tmp)/'bundle'
            with self.assertRaisesRegex(ValueError,'Import validation refused'):studio.export(out,raw,sel,approval,rights,'2026-12-09T00:00:00Z',10)
            self.assertFalse(out.exists())
    def test_twelve_card_v2_and_cross_batch_duplicate(self):
        raw=fixture(12)
        steps=['AUTHORIZED','1,2,3,4,5,6,7,8,9,10,11,12','']
        for _ in range(12):steps+=['','','','VERIFIED']
        steps+=['no-assets','APPROVE EXPORT']
        sel,approval,rights=studio.review(raw,reader=read_from(iter(steps)),output=lambda *_:None)
        self.assertEqual(len(approval['cards']),12)
        with tempfile.TemporaryDirectory() as tmp:
            out=Path(tmp)/'edition'
            studio.export(out,raw,sel,approval,rights,'2026-12-09T00:00:00Z',10)
            sql=(out/'offline.sql').read_text()
            self.assertEqual(sql.count("::timestamptz, convert_from"),12)
            self.assertIn('pack_api_version',sql)
            # Duplicate sources 7 and 12, across groups: not just first five.
            bad=json.loads(sel); bad['cards'][11]['source_url']=bad['cards'][6]['source_url']+'?utm_source=campaign'
            bad['cards'][11]['id']=hashlib.sha256(bad['cards'][11]['source_url'].encode()).hexdigest()[:14]
            bad_bytes=(json.dumps(bad,ensure_ascii=False,indent=2)+'\n').encode()
            approval['cards'][11]['source_url']=bad['cards'][11]['source_url']
            approval['cards'][11]['draft_card_id']=bad['cards'][11]['id']
            approval['draft_sha256']=hashlib.sha256(bad_bytes).hexdigest()
            with self.assertRaisesRegex(ValueError,'distinct'):studio.export(Path(tmp)/'dup',raw,bad_bytes,approval,rights,'2026-12-09T00:00:00Z',10)
    def test_batched_model_with_fixture_only(self):
        rows=[{'title':'Example','url':'https://example.org/story/'+str(i),'evidence':'An animal received care from volunteers in this particular shelter yesterday.','image_url':None} for i in range(12)]
        calls=[]
        def model(batch,limit):
            calls.append(len(batch))
            return ({'title':'Stories','cards':[{'source_index':i,'evidence_id':0,'title':'Story '+str(i),'story':'A volunteer helped this animal receive care.'} for i in range(len(batch))]}, {'provider':'fixture'})
        with patch.object(studio,'discover_v2',return_value=rows),patch.object(studio,'bedrock',side_effect=model):
            result=json.loads(studio.run_generator('https://example.org/','draft',lambda *_:None))
        self.assertEqual(calls,[5,5,2]); self.assertEqual(len(result['cards']),12)
    def test_source_authorization_required(self):
        with self.assertRaisesRegex(ValueError,'not explicitly authorized'):
            studio.review(fixture(),reader=read_from(iter(['NO'])),output=lambda *_:None)
    def test_no_terminal_controls(self):self.assertEqual(studio.safe_print('bad\x1b[2J'), 'bad [2J')
if __name__=='__main__':unittest.main(verbosity=2)
