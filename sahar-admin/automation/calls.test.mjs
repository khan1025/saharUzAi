import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import {worker} from './owner.mjs'
import {dial,ready} from './calls.mjs'
import {command} from './commands.mjs'
const configured={SAHAR_OWNER_ID:'55',SAHAR_OWNER_PHONE:'+10000000000',SAHAR_AGENT_ID:'mock',SAHAR_TWILIO_NUMBER_ID:'test',ELEVENLABS_API_KEY:'mock',SAHAR_LIVE:'yes',SAHAR_PHONE:'yes'}
test('transport, opt-in and privacy',async t=>{
 const old=global.fetch;t.after(()=>global.fetch=old)
 let sent
 global.fetch=async (url,o)=>{sent=JSON.parse(o.body);return Response.json({success:true})}
 assert.equal(ready({...configured,SAHAR_PHONE:'no'}),false)
 const report={report:'128000',tasks:['task']}
 await dial(configured,report)
 assert.equal(sent.to_number,configured.SAHAR_OWNER_PHONE)
 assert.equal(sent.call_recording_enabled,false)
 assert.ok(!JSON.stringify(sent).includes('128000'))
 await dial({...configured,SAHAR_CALL_TOTALS:'yes'},report)
 assert.ok(sent.conversation_initiation_client_data.dynamic_variables.sahar_report.includes('128000'))
})
function setup(t){
 const dir=fs.mkdtempSync(os.tmpdir()+'/phone-')
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const env={...configured},chat={id:55,type:'private'},queue=[],sent=[],calls=[],audio=[]
 let time=Date.parse('2026-12-29T21:00:00+05:00'),n=0
 const start=()=>worker({env,file:dir+'/state',now:()=>time,
  read:async()=>({summary:{gross:50000,checks:1,returned:0,warnings:0,discrepancies:0},shifts:[]}),
  phone:async(e,r)=>{calls.push(r);if(e.fail)throw Error()},
  speak:async(e,tg,s)=>audio.push(s),recognize:async()=>command('Savdo qanday?'),
  tg:async(k,b)=>{if(k==='getUpdates')return queue.splice(0);if(k==='sendMessage'){sent.push(b);return {chat,message_id:sent.length}}}})
 function ask(id=55){queue.push({update_id:++n,message:{chat,from:{id},text:'/call'}})}
 function confirm(index=0,id=55){
  queue.push({update_id:++n,callback_query:{id:'q',message:{chat,message_id:1},from:{id},data:sent[0].reply_markup.inline_keyboard[0][index].callback_data}})
 }
 return {start,calls,ask,confirm,env,sent,audio,voice:()=>queue.push({update_id:++n,message:{chat,from:{id:55},voice:{}}}),advance:v=>time+=v*60000}
}
for(const type of ['confirm','foreign','expired','cancel','failed'])test('manual '+type,async t=>{
 const x=setup(t),w=x.start()
 x.ask(77);await w.poll();assert.equal(x.sent.length,0)
 x.ask();await w.poll();assert.equal(x.calls.length,0)
 if(type==='expired')x.advance(3)
 if(type==='failed')x.env.fail=true
 x.confirm(type==='cancel'?1:0,type==='foreign'?66:55);await w.poll()
 if(['confirm','failed'].includes(type)){x.confirm();x.ask();await x.start().poll()}
 assert.equal(x.calls.length,['confirm','failed'].includes(type)?1:0)
})
for(const mode of ['on','off','late'])test('scheduled '+mode,async t=>{
 const x=setup(t)
 if(mode!=='off')x.env.SAHAR_AUTO_CALL='yes'
 if(mode==='late')x.advance(16)
 await x.start().schedule();await x.start().schedule()
 assert.equal(x.calls.length,mode==='on'?1:0)
})
test('Telegram voice and text response',async t=>{
 const x=setup(t)
 x.voice();await x.start().poll()
 assert.equal(x.audio[0],x.sent[0].text)
 assert.match(x.audio[0],/Sof savdo/)
})
