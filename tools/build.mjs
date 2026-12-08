import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
const photoMode=process.argv.includes('--private-photos'), out=resolve(photoMode?'private-review':'dist');
const data=JSON.parse(readFileSync('data/appeals.json','utf8'));
data.photoMode=photoMode;
const notes = {
 '1613':'Figaro needed treatment for burns after an accident. The appeal describes his care and recovery.',
 '1606':'Dorthea came into care with an infection while nursing five newborn kittens.',
 '1601':'BC SPCA took in 19 cats and kittens over several days from one property.',
 '1596':'Spot and nine other dogs came into care after living outdoors.',
 '1574':'Fluffy’s guardians reached out when they couldn’t provide the urgent care she needed. Her appeal follows the treatment of an abscess.'
};
for(const row of data.rows){
  if(photoMode)row.photo='data:image/webp;base64,'+readFileSync('.private-photos/'+row.id+'.webp').toString('base64');
  delete row.photoUrl;
  row.isExcerpt=!notes[row.id];
  if(!row.isExcerpt)row.story=notes[row.id];
}
let html=readFileSync('src/template.html','utf8')
 .replace('__DATA__',()=>JSON.stringify(data).replaceAll('<','\\u003c'))
 .replace('__STYLE__',()=>readFileSync('src/style.css','utf8')+'\n'+readFileSync('src/shop.css','utf8'))
 .replace('__APP__',()=>readFileSync('src/app.js','utf8')+'\n'+readFileSync('src/campaign.js','utf8')+'\n'+readFileSync('src/shop.js','utf8'));
mkdirSync(out,{recursive:true});
writeFileSync(out+'/index.html',html);
console.log('Built '+out+'/index.html');
