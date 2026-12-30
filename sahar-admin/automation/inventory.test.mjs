import {test} from 'node:test'
import assert from 'node:assert/strict'
import {inventory,pages,scan} from './inventory.mjs'
import {snapshot,sample,t} from './sample.mjs'
import {worker} from './owner.mjs'
import fs from 'node:fs'
import os from 'node:os'
const text=c=>pages(inventory(snapshot(c),t)).join('\n')
test('expiry, price floor, slow stock',()=>{
 const out=text(sample()).replaceAll('\u00a0',' ')
 assert.match(out,/Sut.*Savdodan ajrating/)
 assert.doesNotMatch(out,/Sut.*%/)
 assert.match(out,/Choy.*5%.*9 500/)
 assert.match(out,/Yogurt.*10%.*9 000/)
 assert.match(out,/Qahva.*o‘zgartirmang/)
})
test('branch isolation and new lots',()=>{
 const c=sample()
 c.w.lots[1].b=1
 c.w.lots[3].date='2026-12-28'
 assert.doesNotMatch(text(c),/Choy|Qahva/)
})
test('today, tomorrow, malformed, empty and fast stock',()=>{
 const c=sample()
 c.w.lots[0].qty=0;c.w.lots[1].exp='2026-12-30'
 c.w.lots[2].exp='2026-02-31';c.w.receipts[0].q[3]=25
 assert.doesNotMatch(text(c),/%|Sut|Qahva/)
 c.w.lots[1].exp='2026-12-29'
 assert.match(text(c),/Choy.*Hozir tekshiring/)
})
test('stale or missing snapshot produces no price',async()=>{
 for(const x of [snapshot(sample(),t-90000000),{}]){
 const r=await scan(async()=>x,t);assert.equal(r.unavailable,true);assert.equal(r.issues.length,0)
 }
})
test('long list fits Telegram messages',()=>{
 const c=sample()
 for(let i=0;i<150;i++)c.w.lots.push({...c.w.lots[0],lot:'lot'+i})
 const p=pages(inventory(snapshot(c),t))
 assert.ok(p.length>1&&p.every(s=>s.length<4000))
})
test('approved offer removed on morning stock change, urgent alert deduplicated',async ctx=>{
 const dir=fs.mkdtempSync(os.tmpdir()+'/stocktest-')
 ctx.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const catalog=sample(),sent=[],chat={id:55,type:'private'}
 let now=t
 const bot=worker({env:{SAHAR_OWNER_ID:'55'},now:()=>now,file:dir+'/state',stock:async()=>snapshot(catalog,now),read:async()=>({summary:{checks:1,gross:10000,returned:0,warnings:0,discrepancies:0},shifts:[]}),tg:async(m,b)=>{
 if(m==='sendMessage'){sent.push(b);return {message_id:sent.length,chat}}
 if(m==='getUpdates')return [{update_id:5,callback_query:{id:'x',message:{chat,message_id:1},from:{id:55},data:sent[0].reply_markup.inline_keyboard[0][0].callback_data}}]
 }})
 await bot.schedule();await bot.poll()
 assert.match(sent[0].text,/Yogurt.*10%/)
 catalog.w.lots[2].qty=0
 now+=11*3600000;await bot.schedule()
 const reminder=sent.find(s=>s.text.includes('Tasdiqlangan ishlar')).text
 assert.match(reminder,/qo‘llamang/);assert.doesNotMatch(reminder,/10%/)
 catalog.w.lots[1].exp='2026-12-29'
 for(let j=0;j<2;j++){now+=901000;await bot.schedule()}
 assert.equal(sent.filter(s=>s.text.includes('Omborni hozir')).length,1)
})
