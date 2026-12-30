import test from 'node:test'
import assert from 'node:assert/strict'
import {siteApi,siteSummary} from './site.mjs'
import {worker} from './owner.mjs'
import os from 'node:os'
import fs from 'node:fs'
import path from 'node:path'
const date='2026-12-29'
function data(day=date){
 return {success:true,dashboard:{startDate:day,endDate:day,activeShift:{name:'PRIVATE'},
 offline:{revenue:32000,transactionsCount:1,refundsAmount:8000},online:{realizedRevenue:20000,realizedOrdersCount:1,refundsAmount:3000},
 totals:{totalTransactions:2,realizedRevenue:52000,refundedAmount:11000}}}
}
test('net without duplicate refunds or shift details',()=>{
 assert.deepEqual(siteSummary(data(),date).stats,{net:52000,returned:11000,checks:2,online:20000,offline:32000})
})
test('reject mismatch and missing amounts',()=>{
 for(const n of [0,-1,null,NaN,undefined,2**54]){
  const d=data();d.dashboard.totals.realizedRevenue=n;assert.throws(()=>siteSummary(d,date))
 }
})
test('reject wrong period',()=>assert.throws(()=>siteSummary(data(),'2026-12-28')))
test('no campaign writes through site',()=>assert.rejects(siteApi({})('activate'),/read only/))
test('reject cashier and throttle failed login',async t=>{
 const mock=t.mock.method(globalThis,'fetch',async()=>Response.json({success:true,role:'cashier',token:'bad'}))
 const read=siteApi({})
 await assert.rejects(read(date));await assert.rejects(read(date))
 assert.equal(mock.mock.callCount(),1)
})
test('renew expired site session once',async t=>{
 let logins=0
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
  if(url.endsWith('/login'))return Response.json({success:true,role:'super_admin',token:'token'+(++logins)})
  if(opts.headers.authorization==='Bearer token1')return new Response(null,{status:401})
  assert.equal(opts.headers.authorization,'Bearer token2')
  return Response.json(data())
 })
 const read=siteApi({})
 assert.equal((await read(date)).stats.net,52000);await read(date);assert.equal(logins,2)
})
test('evening, report and advice only expose site aggregates',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'site-'))
 t.after(()=>fs.rmSync(dir,{force:true,recursive:true}))
 const chat={type:'private',id:15},sent=[]
 const w=worker({env:{SAHAR_OWNER_ID:'15',SAHAR_SOURCE:'site'},file:dir+'/state',
 now:()=>Date.parse(date+'T21:01:00+05:00'),read:async day=>siteSummary(data(day),day),
 model:async()=> 'Sinov AI',tg:async(method,b)=>{
 if(method==='getUpdates')return ['/hisobot','/maslahat','/ombor'].map((text,i)=>({update_id:i+1,message:{chat,from:{id:15},text}}))
 sent.push(b.text);return {chat,message_id:sent.length}
 }})
 await w.poll();await w.schedule();await w.schedule()
 assert.equal(sent.length,5);assert.match(sent[0],/52\s000/);assert.match(sent[1],/Sinov AI/)
 assert.match(sent[2],/Java serveri/);assert.match(sent[3],/Ertangi/)
 assert.doesNotMatch(sent.join(' '),/PRIVATE|Farqli smenalar|undefined|NaN/)
})
