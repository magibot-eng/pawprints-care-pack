import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {paymentPlan} from './payment-plan.mjs';

const examples=Object.fromEntries(['demo','manual','pledge','benevity'].map(k=>[k,
 JSON.parse(readFileSync(new URL('../examples/payments/'+k+'.json',import.meta.url),'utf8'))]));
assert.deepEqual(paymentPlan(examples.demo),{provider:'demo',mode:'demo',takesPayment:false});
assert.equal(paymentPlan(examples.manual).url,examples.manual.donationUrl);
assert.throws(()=>paymentPlan({...examples.manual,donationUrl:'https://checkout.example.org.evil.com/give'}),/approved recipient origin/);
assert.throws(()=>paymentPlan({...examples.manual,donationUrl:'https://user:pass@checkout.example.org/give'}),/HTTPS/);
assert.throws(()=>paymentPlan({...examples.manual,donationUrl:'http://checkout.example.org/give'}),/HTTPS/);
assert.throws(()=>paymentPlan({...examples.manual,secretKey:'do-not-embed'}),/fields/);
const pledge=paymentPlan(examples.pledge);
assert.match(pledge.markup,/https:\/\/staging.pledge.to\/embed\/widget.js/);
assert.match(pledge.markup,/data-item-id="PAWPRINTS_EXAMPLE_ONLY"/);
assert.equal(pledge.split,'provider-managed');
assert.throws(()=>paymentPlan({...examples.pledge,fundraiserId:'"><script>'}),/fundraiser ID/);
assert.throws(()=>paymentPlan({...examples.pledge,apiKey:'secret'}),/fields/);
assert.throws(()=>paymentPlan(examples.pledge,['101']),/not card IDs/);
const draw=['101','102','103','104','101'];
const plan=paymentPlan(examples.benevity,draw);
assert.equal(plan.currencyCode,'CAD');
assert.equal(plan.total,500);
assert.deepEqual(plan.allocations,[{causeCode:'EXAMPLE-EMERGENCY',amountCents:300},
 {causeCode:'EXAMPLE-RECOVERY',amountCents:100},{causeCode:'EXAMPLE-SHELTER',amountCents:100}]);
assert.equal(plan.lineItems[0].slots,3);
assert.throws(()=>paymentPlan(examples.benevity,draw.slice(1)),/exactly five/);
assert.throws(()=>paymentPlan(examples.benevity,['999',...draw.slice(1)]),/No approved cause/);
assert.throws(()=>paymentPlan({...examples.benevity,perCardCents:1.5},draw),/Invalid cents/);
assert.deepEqual(JSON.parse(execFileSync(process.execPath,['tools/payment-plan.mjs','examples/payments/benevity.json',...draw],{encoding:'utf8'})),plan);
console.log('Payment plan tests passed: no-charge demo, approved-link checkout, Pledge sandbox embed, and exact duplicate-aware Benevity allocations.');
