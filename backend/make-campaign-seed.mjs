import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
const args=process.argv.slice(2);
const [start,days='10',title='The Care Pack',manifest='data/appeals.json']=args;
const begin=new Date(start);
if(!start||!Number.isFinite(+begin)||!/(Z|[+-]\d\d:\d\d)$/.test(start)||!/^([7-9]|1[0-4])$/.test(days)||!title.trim()||title.length>120) {
  throw new Error('Usage: node backend/make-campaign-seed.mjs <ISO-start-with-timezone> [7-14 days] [title] [manifest]');
}
const m=JSON.parse(await readFile(manifest,'utf8'));
const checked=new Date(m.checked);
const rows=m.rows;
if(!Number.isFinite(+checked)||!Array.isArray(rows)||rows.length!==5) throw new Error('Need a dated manifest with exactly five cards');
const ids=new Set();
for(const row of rows){
  const id=String(row.id);
  if(!/^\d+$/.test(id)||row.url!==`https://medical.spca.bc.ca/animal/${id}/`||ids.has(id)||
    typeof row.name!=='string'||!row.name.trim()||row.name.length>120) throw new Error('Invalid or duplicate case');
  ids.add(id);
}
const q=s=>"'"+String(s).replaceAll("'","''")+"'";
const identifier=randomUUID();
const end=new Date(+begin+Number(days)*86400000);
const statements=['begin;', 'set local standard_conforming_strings = on;',
  `insert into public.campaigns(id,title,starts_at,ends_at) values (${[identifier,title,begin.toISOString(),end.toISOString()].map(q).join(', ')});`,
  'insert into public.campaign_cards(campaign_id,source_case_id,source_url,source_checked_at,pet_name,finish) values',
  rows.map((row,i)=>'  ('+[identifier,row.id,row.url,checked.toISOString(),row.name,i===4?'foil':'standard'].map(q).join(', ')+')').join(',\n')+';',
  `update public.campaigns set published=true where id=${q(identifier)};\ncommit;`];
console.log(statements.join('\n'));
