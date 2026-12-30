import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import {worker} from './owner.mjs'
import {command,listen} from './commands.mjs'
test('voice allowlist',async t=>{
 assert.equal(command('Aksiyani to‘xtat!'),'/stop')
 assert.equal(command('Aksiyani to‘xtatma'),'/help')
 assert.equal(command('Aksiyani yoqish'),'/help')
 const old=global.fetch;t.after(()=>global.fetch=old)
 global.fetch=async url=>url.includes('telegram.org')?new Response('test'):Response.json({text:'Bugungi hisobot.'})
 assert.equal(await listen({SAHAR_STT_URL:'https://example.invalid/stt',SAHAR_STT_MODEL:'mock',SAHAR_STT_KEY:'mock'},async()=>({file_path:'voice/test.oga'}),{duration:3,file_size:150}),'/hisobot')
})
for(const type of ['confirm','foreign','expired','cancel','wrong-message','unavailable'])test('stop '+type,async t=>{
 const dir=fs.mkdtempSync(os.tmpdir()+'/stop-'),file=dir+'/state'
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const running={id:'one',sku:'SH-1'}
 fs.writeFileSync(file,JSON.stringify({owner:'55',running,action:{status:'live'}}))
 let now=Date.now(),calls=0
 const chat={type:'private',id:55},queue=[],sent=[]
 const w=worker({env:{SAHAR_OWNER_ID:'55'},file,now:()=>now,recognize:async()=>'/stop',
 read:async (k,id)=>{assert.equal(k,'stop');assert.equal(id,'one');calls++;if(type==='unavailable')throw Error();return {id,stopped:true}},
 tg:async(k,b)=>{if(k==='getUpdates')return queue.splice(0);if(k==='sendMessage'){sent.push(b);return {chat,message_id:sent.length}}}})
 queue.push({update_id:1,message:{chat,voice:{},from:{id:55}}})
 await w.poll();assert.equal(calls,0)
 if(type==='expired')now+=121000
 for(const n of [2,3])queue.push({update_id:n,callback_query:{id:'q',message:{chat,message_id:type==='wrong-message'?2:1},from:{id:type==='foreign'?44:55},data:sent[0].reply_markup.inline_keyboard[0][type==='cancel'?1:0].callback_data}})
 await w.poll()
 assert.equal(calls,['confirm','unavailable'].includes(type)?1:0)
 assert.equal(Boolean(JSON.parse(fs.readFileSync(file)).running),type!=='confirm')
})
