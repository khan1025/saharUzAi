import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcile} from '../scripts/reconcile-pos.mjs';
const day='2026-12-30';
const s={id:'abc',createdAt:'2026-12-29T19:00:00Z',branch:'A',status:'PARTIALLY_REFUNDED',totalAmount:15000,refundedAmount:5000};
const r={id:'abc',day,branch:'A',channel:'OFFLINE',net:10000,returned:5000,counted:true};
test('POS reconciliation by Tashkent date, net, returns, branch and ID',()=>{
 assert.equal(reconcile(day,[s],[r]).ok,true);
 assert.equal(reconcile(day,[s],[{...r,branch:'B'}]).different,1);
 assert.equal(reconcile(day,[s],[{...r,net:999}]).different,1);
 assert.equal(reconcile(day,[s],[]).missingPostgres,1);
 assert.equal(reconcile(day,[],[r]).missingFirestore,1);
 assert.equal(reconcile(day,[],[]).ok,false);
 assert.throws(()=>reconcile(day,[s,s],[r]));
 assert.throws(()=>reconcile(day,[s],[r,r]));
});
