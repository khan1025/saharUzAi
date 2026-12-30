import {test} from 'node:test'
import assert from 'node:assert/strict'
import {worker} from './owner.mjs'
import {sample,snapshot,t} from './sample.mjs'
import fs from 'node:fs'
import os from 'node:os'
import {offers} from '../frontend/campaign.cjs'
function fixture(ctx){
 const dir=fs.mkdtempSync(os.tmpdir()+'/campaign-')
 ctx.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const chat={id:55,type:'private'},sent=[],queue=[],catalog=sample(),activated=[]
 let time=t,delta=0
 const config={env:{SAHAR_OWNER_ID:'55',SAHAR_CAMPAIGNS:'yes',SAHAR_CAMPAIGN_BUDGET:'50000'},file:dir+'/state',now:()=>time,stock:async()=>snapshot(catalog,time-delta),read:async(k,v)=>{
 if(k==='activate'){activated.push(v);return {id:v.id}}
 if(k==='result')return {checks:7,baskets:150000,discounts:5000}
 return {summary:{checks:1,gross:20000,returned:0,warnings:0,discrepancies:0},shifts:[]}
 },tg:async(m,b)=>{
 if(m==='sendMessage'){sent.push(b);return {message_id:sent.length,chat}}
 if(m==='getUpdates')return queue.splice(0)
 }}
 let n=0
 function click(row,col,user=55){
  queue.push({update_id:++n,callback_query:{id:'q',from:{id:user},message:{chat,message_id:1},data:sent[0].reply_markup.inline_keyboard[row][col].callback_data}})
 }
 return {sent,catalog,activated,click,run:()=>worker(config),hours:v=>time+=v*3600000,age:v=>delta=v}
}
for(const scenario of ['approve','reject','reminder','foreign','stock','stale','late','expired button']){
 test(scenario,async ctx=>{
  const x=fixture(ctx),bot=x.run()
  await bot.schedule()
  assert.match(x.sent[0].text,/Alohida aksiya · SH-1/)
  if(scenario==='expired button')x.hours(4)
  x.click(scenario==='reminder'?0:1,scenario==='reject'?1:0,scenario==='foreign'?77:55)
  if(scenario==='reject'||scenario==='approve')x.click(1,0)
  await bot.poll()
  if(scenario==='stock')x.catalog.w.lots[1].cost=9800
  if(scenario==='stale')x.age(2*3600000)
  x.hours(scenario==='expired button'?7:scenario==='late'?12:11)
  const restart=x.run()
  await restart.schedule();await restart.schedule()
  assert.equal(x.activated.length,scenario==='approve'?1:0)
  if(scenario==='approve'){
   assert.equal(x.activated[0].price,9500)
   x.hours(6);await restart.schedule();x.hours(6);await restart.schedule();await restart.schedule()
   assert.equal(x.sent.filter(s=>s.text.includes('Aksiya yakunlandi')).length,1)
   assert.equal(x.sent.filter(s=>s.text.includes('Aksiya hisoboti')).length,1)
  }
 })
}
test('checkout time, branch, SKU, cost and limit',()=>{
 const c={id:'a',day:'2026-12-30',site:0,item:0,remaining:10000,base_price:10000,promo_price:9500,sku:'SH-1'}
 const session={campaigns:[c],limit:5,b:0,leaseUntil:t+86400000,until:t+86400000}
 const crm={branch:0,lots:[[{qty:2,cost:8000}]]},goods=[{sku:'SH-1',price:10000}]
 const count=h=>offers(session,crm,goods,t+h*3600000).length
 assert.deepEqual([count(10),count(11),count(22),count(23)],[0,1,1,0])
 c.site=1;assert.equal(count(12),0);c.site=0
 c.sku='other';assert.equal(count(12),0);c.sku='SH-1'
 session.limit=4;assert.equal(count(12),0);session.limit=5
 crm.lots[0][0].cost=9500;assert.equal(count(12),0)
})
