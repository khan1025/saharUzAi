import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import {worker,analyze,digest,api,telegram} from './owner.mjs'
const env={SAHAR_OWNER_ID:'55'}
const data={summary:{checks:10,gross:100000,returned:10000,warnings:1,discrepancies:1},shifts:[{age_seconds:60},{ended:4,age_seconds:80}]}
function fixture(t){
 const dir=fs.mkdtempSync(os.tmpdir()+'/owner-')
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 let time=Date.parse('2026-12-29T21:00:00+05:00'),queue=[],sent=[],fail=false
 const chat={id:55,type:'private'}
 const config={file:dir+'/state',env,now:()=>time,read:async()=>data,model:async()=>{throw Error()},tg:async(method,b)=>{
  if(method==='getUpdates')return queue.splice(0)
  if(method==='sendMessage'){
   if(fail)throw Error()
   sent.push(b)
   return {message_id:sent.length,chat}
  }
 }}
 const action=(n,choice,user=55,msg=1)=>queue.push({update_id:n,callback_query:{from:{id:user},id:'a',message:{chat,message_id:msg},data:sent[0].reply_markup.inline_keyboard[0][choice].callback_data}})
 return {run:()=>worker(config),sent,action,queue,fail:v=>fail=v,advance:h=>time+=3600000*h}
}
test('net and dates',()=>{
 assert.equal(digest(data).net,90000);assert.equal(digest(data).stale,1)
 assert.match(analyze(data,data,'2026-12-29').report,/0.0%/)
 assert.throws(()=>digest({summary:{},shifts:[]}))
})
test('restart, owner, duplicate callback, morning once',async t=>{
 const x=fixture(t),a=x.run()
 await a.schedule();assert.equal(x.sent.length,3);assert.match(x.sent[0].text,/AI xizmati/)
 await a.schedule();assert.equal(x.sent.length,3)
 x.action(1,1,99);x.action(2,1,55,4);x.action(3,0);x.action(4,1)
 await a.poll();x.advance(11)
 const b=x.run();await b.schedule();await b.schedule()
 assert.equal(x.sent.filter(m=>m.text.includes('Tasdiqlangan ishlar')).length,1)
})
for(const type of ['rejected','late','foreign'])test(type,async t=>{
 const x=fixture(t),a=x.run();await a.schedule()
 if(type==='late')x.advance(4)
 x.action(1,type==='rejected'?1:0,type==='foreign'?66:55)
 await a.poll();x.advance(11);await a.schedule()
 assert.ok(!x.sent.some(m=>m.text.includes('Tasdiqlangan ishlar')))
})
test('failure retries and private commands',async t=>{
 const x=fixture(t),a=x.run();x.fail(true);await assert.rejects(a.schedule());x.fail(false);await a.schedule()
 for(const id of [66,55])x.queue.push({update_id:100-id,message:{chat:{id,type:'private'},from:{id},text:'/hisobot'}})
 await a.poll();assert.equal(x.sent.length,4)
})
test('mock Spring API and Telegram transport',async t=>{
 const old=global.fetch;t.after(()=>global.fetch=old)
 let login=0
 global.fetch=async (url,o)=>{
  if(url.endsWith('/login')){login++;return Response.json({role:'ADMIN',access_token:'test'})}
  if(url.includes('/shifts?day=')){assert.equal(o.headers.authorization,'Bearer test');return Response.json(data)}
  assert.ok(url.endsWith('/sendMessage'));return Response.json({ok:true,result:1})
 }
 const read=api(env);await read('2026-12-29');await read('2026-12-28');assert.equal(login,1)
 assert.equal(await telegram(env)('sendMessage',{}),1)
})
test('AI and voice transport with simulated responses only',async t=>{
 const dir=fs.mkdtempSync(os.tmpdir()+'/mock-'),old=global.fetch
 t.after(()=>{global.fetch=old;fs.rmSync(dir,{recursive:true,force:true})})
 global.fetch=async (url,o)=>{
 if(url.includes('speech.microsoft.com'))return new Response(new Uint8Array([1,2,3]))
 assert.equal(url,'https://example.invalid/chat')
 return Response.json({choices:[{message:{content:'Sinov tavsiyasi'}}]})
 }
 const out=[]
 const w=worker({env:{...env,SAHAR_SPEECH_REGION:'test',SAHAR_SPEECH_KEY:'example',SAHAR_AI_URL:'https://example.invalid/chat',SAHAR_AI_KEY:'example',SAHAR_AI_MODEL:'example'},now:()=>Date.parse('2026-12-29T21:00:00+05:00'),read:async()=>data,file:dir+'/state',tg:async (method,b)=>{out.push({method,b});return {message_id:1,chat:{id:55}}}})
 await w.schedule()
 assert.match(out[0].b.text,/Sinov tavsiyasi/)
 assert.equal(out[1].method,'sendVoice')
 assert.equal(out[1].b.get('voice').size,3)
})
