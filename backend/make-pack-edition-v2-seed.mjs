/** Generate inspectable SQL for the frozen, reviewed nine-case Care Pack.
 *  No files are written, no secrets read, and no database or cloud is contacted. */
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const START=/^\d{4}-\d{2}-\d{2}T\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/;
const NOTES=Object.freeze({
  '1613':'Figaro needed treatment for burns after an accident.',
  '1606':'Dorthea came into care with an infection while nursing five newborn kittens.',
  '1601':'BC SPCA took in 19 cats and kittens over several days from one property.',
  '1596':'Spot and nine other dogs came into care after living outdoors.',
  '1574':'Fluffy’s guardians contacted BC SPCA when she needed urgent treatment. The appeal follows her care for an abscess.',
  '1583':'Lindsay needed a new home when her guardian could not find housing that accepted pets.',
  '1577':'Ringo and Joey’s guardian reached out for help caring for them after becoming ill.',
  '1592':'London, a young kitten, was found injured at the side of a road.',
  '1588':'A young raccoon needed care after her paw got caught in a trap.'
});
const q=s=>"'"+String(s).replaceAll("'","''")+"'";
const ident=stamp=>{
  const hex=createHash('sha256').update(stamp).digest('hex').slice(0,32);
  return hex.slice(0,8)+'-'+hex.slice(8,12)+'-8'+hex.slice(13,16)+'-a'+hex.slice(17,20)+'-'+hex.slice(20);
};
export function editionSeed(start,days,title,manifest) {
  const begin=new Date(start), checked=new Date(manifest?.checked);
  if(!START.test(start)||!Number.isFinite(+begin)||!Number.isInteger(days)||days<7||days>14||
    typeof title!=='string'||!title.trim()||title.length>120||/[\x00-\x1f\x7f]/.test(title))
    throw new Error('Use an explicit ISO start with seconds and timezone, 7–14 days, and a title of up to 120 characters.');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(manifest?.checked)||!Number.isFinite(+checked)||
    checked.toISOString().slice(0,10)!==manifest.checked||+checked>+begin||!Array.isArray(manifest?.rows)||manifest.rows.length!==9)
    throw new Error('Use the dated, frozen and reviewed nine-case roster; the campaign cannot start before its cover date.');
  const ids=new Set();
  const rows=manifest.rows.map(row=>{
    const id=String(row?.id), url='https://medical.spca.bc.ca/animal/'+id+'/';
    if(!Object.hasOwn(NOTES,id)||row.url!==url||ids.has(id)||typeof row.name!=='string'||!row.name.trim()||
      row.name.length>120||/[\x00-\x1f\x7f]/.test(row.name))
      throw new Error('Unknown, invalid, or duplicate frozen BC SPCA case.');
    ids.add(id);
    // Only curated text, appeal link and explicit date reach SQL; all other inputs (incl. photo fields) are ignored.
    return [id,url,checked.toISOString(),row.name.trim(),NOTES[id],id==='1596'||id==='1588'?'gold':id==='1574'?'foil':'standard'];
  });
  const end=new Date(+begin+days*86400000);
  const id=ident(JSON.stringify(['pawprints-v2-care-pack', title.trim(),begin.toISOString(),end.toISOString(), [...ids].sort()]));
  return ['-- Reviewed V2 Care Pack. Local/approved preview seed only.',
    '-- Beginning and end are absolute instants. This seed never belongs in migrations/.',
    'begin;', 'set local standard_conforming_strings = on;',
    'insert into public.campaigns(id,title,starts_at,ends_at,pack_api_version,first_card_points) values ('+
      [id,title.trim(),begin.toISOString(),end.toISOString()].map(q).join(', ')+', 2, 20);',
    'insert into public.campaign_cards(campaign_id,source_case_id,source_url,source_checked_at,pet_name,approved_story,finish) values',
    rows.map(row=>'  ('+[id,...row].map(q).join(', ')+')').join(',\n')+';',
    'update public.campaigns set published=true where id='+q(id)+';',
    'commit;',''].join('\n');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [start,days='10',title='The Care Pack',manifest='data/care-pack-edition.json']=process.argv.slice(2);
  if(!/^(?:[7-9]|1[0-4])$/.test(days))
    throw new Error('Usage: node backend/make-pack-edition-v2-seed.mjs <ISO-start-with-timezone> [7-14 days] [title] [manifest]');
  process.stdout.write(editionSeed(start,Number(days),title,JSON.parse(await readFile(manifest,'utf8'))));
}
