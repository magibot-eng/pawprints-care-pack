import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source = readFileSync(new URL('../src/campaign.js',import.meta.url),'utf8');
const rows=[{id:'1613',name:'Figaro',species:'Cat',story:'Test story.',url:'https://medical.spca.bc.ca/animal/1613/',tone:'clay'}];
const values=new Map();
const clock={now:Date.parse('2026-12-08T16:00:00Z')};
class TestDate extends Date { static now(){return clock.now;} }
function boot(config) {
  const win={__PAW_TEST__:true,pawCampaignConfig:config};
  const ctx={window:win,URL,Date:TestDate,stories:rows,page:-1,location:{protocol:'file:',hostname:'',href:'file:///private-review.html'},navigator:{},document:{querySelector(){return null;},createElement(){return {textContent:''};},head:{append(){}}},localStorage:{getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v)},setInterval(){},setTimeout(){},clearTimeout(){},console};
  vm.runInNewContext(source,ctx,{filename:'campaign.js'});
  return win.pawCampaign;
}
let app=boot();
const cfg=app.test.CAMPAIGN;
assert.equal(app.test.phaseAt(cfg.start-1),'upcoming');
assert.equal(app.test.phaseAt(cfg.start),'open');
assert.equal(app.test.phaseAt(cfg.end-1),'open');
assert.equal(app.test.phaseAt(cfg.end),'ended');
assert.equal(cfg.end-cfg.start,10*24*60*60*1000);
assert.equal(app.getSummary().points,0);
app.onReveal(rows[0]);
assert.equal(app.getSummary().points,20);
app.onReveal(rows[0]);
assert.equal(app.getSummary().points,20,'Duplicate reveals must not farm points.');
app=boot();
assert.equal(app.getSummary().points,20,'Points persist after reload.');
assert.equal(app.getSummary().cardCount,1);
clock.now=cfg.end;
app.onReveal({...rows[0],id:'1606',name:'Dorthea'});
assert.equal(app.getSummary().points,20,'No points after the campaign closes.');
assert.equal(app.getSummary().cardCount,1,'Practice cannot modify the earned collection.');
assert.equal(app.isOpen(),false);
app.onReveal({...rows[0],id:'1606',name:'Dorthea'},{collectAfterClose:true});
assert.equal(app.getSummary().points,20,'Held packs cannot earn ranking points after expiry.');
assert.equal(app.getSummary().cardCount,2,'A held pack adds a card to the collection after expiry.');
const saved=JSON.parse(values.get('pawprints-profile-v1'));
assert.equal(saved.cards['1613'].name,'Figaro');
assert.equal(saved.cards['1613'].url,'https://medical.spca.bc.ca/animal/1613/');
const next=app.test.normalize({...saved,campaignId:'previous-campaign'});
assert.equal(next.campaignCards.length,0,'A new campaign resets standings, not the archive.');
assert.equal(Object.keys(next.cards).length,2);
const bad=app.test.snapshot({...rows[0],url:'javascript:alert(1)',photo:'https://evil.example/img.jpg'},'now');
assert.equal(bad.url,'https://medical.spca.bc.ca/');
assert.equal(bad.photo,'');
console.log('Campaign tests passed: Pacific boundaries, duration, duplicate scoring, persistence, expiry, archive, season reset, URL validation.');

const partner=boot({id:'example-2027',title:'Winter Stories',charityName:'Example Rescue',sourceOrigin:'https://example.org',
  startsAt:'2027-02-10T12:00:00Z',endsAt:'2027-02-20T12:00:00Z',timeZone:'UTC'});
assert.equal(partner.test.CAMPAIGN.id,'example-2027');
assert.match(partner.test.CAMPAIGN.display,/Feb/);
assert.equal(partner.test.snapshot({...rows[0],url:'https://example.org/stories/a'},'now').url,'https://example.org/stories/a');
assert.equal(partner.test.snapshot({...rows[0],url:'https://medical.spca.bc.ca/animal/1613/'},'now').url,'https://example.org/');
assert.equal(partner.getSummary().points,0,'Each configured edition has its own points');
