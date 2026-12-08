import {mkdirSync,readFileSync,writeFileSync,rmSync,existsSync} from 'node:fs';
import {resolve} from 'node:path';
const photoMode=process.argv.includes('--private-photos'), out=resolve(photoMode?'private-review':'dist');
// A published series keeps its case IDs and print order when the daily feed refreshes.
const edition='data/care-pack-edition.json';
const data=JSON.parse(readFileSync(existsSync(edition)?edition:'data/appeals.json','utf8'));
const ids=data.rows.map(row=>String(row.id));
if(ids.length<5||new Set(ids).size!==ids.length)throw new Error('The edition needs at least five distinct case IDs.');
data.photoMode=photoMode;
const notes = {
 '1613':'Figaro needed treatment for burns after an accident. The appeal describes his care and recovery.',
 '1606':'Dorthea came into care with an infection while nursing five newborn kittens.',
 '1601':'BC SPCA took in 19 cats and kittens over several days from one property.',
 '1596':'Spot and nine other dogs came into care after living outdoors.',
 '1574':'Fluffy’s guardians reached out when they couldn’t provide the urgent care she needed. Her appeal follows the treatment of an abscess.'
};
for(const row of data.rows){
  // No implicit photo fallback. Public builds never carry source URLs or bytes,
  // even if an imported row already contains an embedded private photo.
  delete row.photo;
  delete row.photoUrl;
  if(photoMode){
    if(!/^\d+$/.test(String(row.id)))throw new Error('Invalid private photo case ID');
    const bytes=readFileSync('.private-photos/'+row.id+'.webp');
    if(bytes.toString('ascii',0,4)!=='RIFF'||bytes.toString('ascii',8,12)!=='WEBP')throw new Error('Expected WebP for case '+row.id);
    row.photo='data:image/webp;base64,'+bytes.toString('base64');
  }
  row.isExcerpt=!notes[row.id];
  if(!row.isExcerpt)row.story=notes[row.id];
}
let html=readFileSync('src/template.html','utf8')
 .replace('__DATA__',()=>JSON.stringify(data).replaceAll('<','\\u003c'))
 .replace('__STYLE__',()=>['style','shop','account','routes','rip3d'].filter(n=>existsSync('src/'+n+'.css')).map(n=>readFileSync('src/'+n+'.css','utf8')).join('\n'))
 .replace('__APP__',()=>['prints','app','campaign','shop','account','routes'].map(n=>readFileSync('src/'+n+'.js','utf8')).join('\n'));
mkdirSync(out,{recursive:true});
if (existsSync('src/rip3d.mjs')) {
  const {build}=await import('esbuild');
  const renderer=await build({entryPoints:['src/rip3d.mjs'],bundle:true,platform:'browser',target:['es2020'],format:'iife',minify:true,write:false,legalComments:'inline'});
  if(photoMode){
    const js=renderer.outputFiles[0].text.replace(/<\/script/gi,'<\\/script');
    html=html.replace('</body>',()=>'<script>'+js+'</script></body>');
  } else {
    writeFileSync(out+'/rip3d.js',renderer.outputFiles[0].text);
    html=html.replace('</body>','<script defer src="./rip3d.js"></script></body>');
  }
}
const backendUrl=process.env.AMPLIFY_BACKEND_URL;
const publicKey=process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY;
const accountPath=out+'/account-bootstrap.js';
if (!photoMode && (backendUrl || publicKey)) {
  if(!backendUrl || !publicKey) throw new Error('Amplify Account configuration is incomplete.');
  const u=new URL(backendUrl);
  if(u.protocol!=='https:' || u.username || u.password) throw new Error('Invalid Amplify Account HTTPS URL');
  if(!/^[A-Za-z0-9._~+-]{16,512}$/.test(publicKey)) throw new Error('Unexpected Amplify publishable key format');
  const {build}=await import('esbuild');
  await build({entryPoints:['src/account-bootstrap.mjs'],outfile:accountPath,platform:'browser',bundle:true,format:'iife',minify:true,define:{
    __PAW_PUBLIC_BACKEND_URL__:JSON.stringify(backendUrl),__PAW_PUBLIC_BACKEND_KEY__:JSON.stringify(publicKey)
  }});
  html=html.replace('</body>','<script defer src="./account-bootstrap.js"></script></body>');
}else rmSync(accountPath,{force:true});
writeFileSync(out+'/index.html',html);
console.log('Built '+out+'/index.html');
