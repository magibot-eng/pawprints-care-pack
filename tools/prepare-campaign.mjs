/** Converts a human-reviewed archive to the public, neutral app config only. */
import {writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {readReviewedEdition} from '../backend/operator/amplify-preflight.mjs';
import {validateCampaign} from './campaign-validate.mjs';

export async function prepareCampaign(archive,{charityName,donationUrl=null,donationOrigin}){
  const {edition}=await readReviewedEdition(archive);
  return validateCampaign({
    schema:'pawprints.campaign.v1',id:edition.id,sourceOrigin:edition.sourceOrigin,
    title:edition.title,charityName,startsAt:edition.begins,endsAt:edition.ends,donationUrl,
    rows:edition.cards.map(c=>({
      id:c.caseId,name:c.title,species:'Story',need:'Charity appeal',story:c.story,url:c.sourceUrl,
      tone:c.finish==='foil'?'rose':c.finish==='gold'?'gold':'olive',
    }))
  },{donationOrigin});
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [archive,charityName,out,...rest]=process.argv.slice(2);
  const [flag,donationUrl,originFlag,donationOrigin]=rest;
  if(!archive||!charityName||!out||(rest.length&&
    (rest.length!==4||flag!=='--donation-url'||originFlag!=='--donation-origin'))){
    console.error('Usage: node tools/prepare-campaign.mjs <review-archive> "<charity name>" <new-output.json> [--donation-url <approved-https-url> --donation-origin <approved-https-origin>]');
    process.exitCode=2;
  }else try{
    const result=await prepareCampaign(archive,{charityName,donationUrl:donationUrl||null,donationOrigin});
    await writeFile(out,JSON.stringify(result,null,2)+'\n',{flag:'wx',mode:0o600});
    console.log('Wrote reviewed campaign config ('+result.rows.length+' stories). No public content or AWS settings changed.');
  }catch(e){console.error('Campaign not prepared: '+e.message);process.exitCode=1;}
}
