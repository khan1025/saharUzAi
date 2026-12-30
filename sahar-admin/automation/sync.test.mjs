import {test} from 'node:test'
import assert from 'node:assert/strict'
import {snapshot,syncDay} from './sync.mjs'
import {branchPages} from './branches.mjs'
import {siteApi} from './site.mjs'
const day='2026-12-29'
const item={businessDate:day,id:3,channel:'OFFLINE',branch:'A',saleStatus:'PAID',refundedAmount:5,netRealizedAmount:10,customerPhone:'private'}
const history={success:true,count:1,sales:[item]},stats={checks:1,returned:5,net:10,online:0,offline:10}
test('no customer or payment details',()=>{
 assert.deepEqual(snapshot(day,0,history,stats).entries,[{day,id:'3',channel:'OFFLINE',branch:'A',counted:true,net:10,returned:5}])
})
test('incomplete receipt list and wrong day',()=>{
 assert.throws(()=>snapshot(day,0,{...history,count:2},stats))
 assert.throws(()=>snapshot('2026-12-28',0,history,stats))
})
test('repeated ID blocked',()=>assert.throws(()=>snapshot(day,0,{...history,count:2,sales:[item,item]},stats),/Duplicate/))
test('no write on mismatch',async()=>{
 const calls=[]
 await assert.rejects(syncDay(day,async(d,m)=>m?history:{stats:{...stats,net:22}},async k=>{calls.push(k);return {revision:0}}),/Mismatch/)
 assert.deepEqual(calls,['site-read'])
})
test('cancelled and fully refunded do not count',()=>{
 const sales=[{...item,saleStatus:'REFUNDED',netRealizedAmount:0},{...item,id:4,saleStatus:'CANCELLED',netRealizedAmount:0}]
 assert.equal(snapshot(day,0,{success:true,count:2,sales},{...stats,checks:0,offline:0,net:0}).checks,0)
})
test('dedicated history endpoint',async t=>{
 t.mock.method(globalThis,'fetch',async url=>{
  if(url.endsWith('/login'))return Response.json({success:true,role:'super_admin',token:'token'})
  assert.ok(url.endsWith('/pos/sales-history?startDate='+day+'&endDate='+day))
  return Response.json(history)
 })
 assert.deepEqual(await siteApi({})(day,'history'),history)
})
test('branch pages respect limits and show total',()=>{
 const pages=branchPages({revision:1,checkedAt:day,branches:Array.from({length:100},()=>({branch:'A'.repeat(180),net:2,returned:1,checks:1}))},day)
 assert.ok(pages.length>1&&pages.every(x=>x.length<4096))
 assert.match(pages.at(-1),/200 so‘m/)
})
