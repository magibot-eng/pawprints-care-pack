import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {planBedrockPreview,draftReviewedCase} from './campaign-bedrock.mjs';
const args={app:'test-care',name:'care-one-model',region:'us-east-2',profile:'qa-preview',
 arn:'arn:aws:bedrock:us-east-2::foundation-model/amazon.nova-lite-v1:0'};
const plan=planBedrockPreview(args);
assert.deepEqual(plan.connect.slice(0,5),['aws','amplifygen3','integration','connect','bedrock']);
assert.equal(plan.connect.filter(x=>x==='--env').length,1);
assert.ok(plan.connect.includes('preview')&&!plan.connect.includes('production'));
for(const arn of ['',args.arn.replace('us-east-2','us-east-1'),args.arn.replace('nova-lite-v1:0','*')])
 assert.throws(()=>planBedrockPreview({...args,arn}),/single same-region/);
const evidence='The volunteer carried fresh blankets to the temporary animal shelter.';
const sourceUrl='https://charity.example.org/appeal/one';
const authz={reviewJobVerified:true,invocationClaimed:true,sourceUrl,evidenceSha:createHash('sha256').update(evidence).digest('hex')};
const env={PAWPRINTS_NATIVE_BEDROCK:'1',BEDROCK_REGION:args.region,BEDROCK_MODEL_ID:plan.invokeModelId};
let calls=0;
const adapter=async cfg=>{calls++;assert.equal(cfg.modelId,plan.invokeModelId);assert.equal(cfg.inferenceConfig.maxTokens,512);
 assert.doesNotMatch(JSON.stringify(cfg),/appeal\/one|https:\/\//);
 return {stopReason:'end_turn',output:{message:{content:[{text:JSON.stringify({
 title:'New blankets',story:'A volunteer supplied clean blankets to the shelter.',evidence_quote:'fresh blankets to the temporary animal shelter'})}]}},
 usage:{inputTokens:90,outputTokens:50}};
};
const params={sourceUrl,evidence,authz,modelPin:plan,env,adapter};
await assert.rejects(draftReviewedCase({...params,authz:{...authz,reviewJobVerified:false}}),/Unverified/);
await assert.rejects(draftReviewedCase({...params,evidence:evidence+' changed'}),/changed after approval/);
await assert.rejects(draftReviewedCase({...params,env:{...env,BEDROCK_MODEL_ID:'wrong'}}),/pin mismatch/);
assert.equal(calls,0);
const draft=await draftReviewedCase(params);
assert.equal(draft.status,'review_required');assert.equal(calls,1);
assert.equal(draft.card.source_url,sourceUrl);assert.equal(draft.outputTokens,50);
await assert.rejects(draftReviewedCase({...params,adapter:async()=>({stopReason:'end_turn',output:{message:{content:[{text:JSON.stringify({
 title:'Fabrication',story:'An impossible statement intentionally added.',evidence_quote:'No corresponding source text in article'})}]}}})}),/not exact/);
console.log('Bedrock preview plan and native Converse adapter passed offline mocks; no network/AWS calls.');
