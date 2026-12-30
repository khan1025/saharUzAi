import {worker,problem} from './owner-gemini.mjs'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import fs from 'node:fs'
function setup(t,model){
 const dir=fs.mkdtempSync(os.tmpdir()+'/ai-')
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const env={SAHAR_OWNER_ID:'15',SAHAR_AI_KEY:'test',SAHAR_AI_MODEL:'gemini-flash-latest',SAHAR_AI_URL:'https://example.org'}
 let updates=[],i=0
 const sent=[]
 const w=worker({env,file:dir+'/state',model,read:async()=>({summary:{checks:0,gross:0,returned:0,warnings:0,discrepancies:0},shifts:[]}),tg:async(k,b)=>{
 if(k==='getUpdates')return updates.splice(0)
 sent.push(b.text);return {message_id:sent.length,chat:{id:15}}
 }})
 return {w,sent,async run(text,id=15){
 updates.push({update_id:++i,message:{text,from:{id},chat:{type:'private',id}}})
 await w.poll()
 }}
}
test('report remains responsive during slow advice',async t=>{
 let done
 const deferred=new Promise(resolve=>{done=resolve})
 const {run,sent,w}=setup(t,()=>deferred)
 await run('/maslahat');await run('/hisobot')
 assert.match(sent[1],/Sof savdo/)
 done('AI natijasi');await w.idle()
 assert.equal(sent.at(-1),'AI natijasi')
})
test('429 gives code with fallback and no secrets',async t=>{
 const {run,sent,w}=setup(t,async()=>{throw Error('HTTP 429')})
 await run('/maslahat');await w.idle()
 assert.match(sent.at(-1),/429.*\nMahalliy tavsiya/)
 assert.doesNotMatch(problem(Error('my-key')),/my-key/)
 assert.match(problem({name:'TimeoutError'}),/90 soniya/)
})
test('explicit private chat, short history, close and no token sharing',async t=>{
 const {run,w,sent}=setup(t)
 const bodies=[]
 t.mock.method(globalThis,'fetch',async(_,o)=>{bodies.push(JSON.parse(o.body));return Response.json({choices:[{message:{content:'Javob'}}]})})
 await run('Salom');await run('/suhbat');await run('Salom',33);await run('AIza'+'x'.repeat(30))
 assert.equal(bodies.length,0)
 for(let j=0;j<5;j++){await run('Salom '+j);await w.idle()}
 assert.equal(bodies.length,5);assert.equal(bodies.at(-1).messages.length,7)
 assert.equal(sent.at(-1),'Javob')
 await run('/yopish');await run('Xayr');assert.equal(bodies.length,5)
 await run('/suhbat');await run('Yangi');await w.idle();assert.equal(bodies.at(-1).messages.length,1)
})
import {ask} from './owner-gemini.mjs'
const cfg={SAHAR_AI_URL:'https://example.org',SAHAR_AI_MODEL:'gemini-helium',SAHAR_AI_KEY:'test',SAHAR_FALLBACK:'ha'}
for(const fail of ['timeout','busy'])test(fail+' uses exactly one fallback',async t=>{
 const calls=[]
 t.mock.method(globalThis,'fetch',async(_,o)=>{
 calls.push(JSON.parse(o.body).model)
 if(calls.length===1){
  if(fail==='timeout')throw new DOMException('timeout','TimeoutError')
  return new Response(null,{status:503})
 }
 return Response.json({choices:[{message:{content:'OK'}}]})
 })
 assert.equal(await ask(cfg,'hello'),'OK')
 assert.deepEqual(calls,['gemini-helium','gemini-flash-lite-latest'])
})
test('no fallback for 429, auth errors or opt out',async t=>{
 let status
 const fn=t.mock.method(globalThis,'fetch',async()=>new Response(null,{status}))
 for(status of [401,403,429,503])await assert.rejects(ask({...cfg,SAHAR_FALLBACK:status===503?'':'ha'},'test'))
 assert.equal(fn.mock.callCount(),4)
})
test('AI gets 90s signal',async t=>{
 let ms
 const original=AbortSignal.timeout.bind(AbortSignal)
 t.mock.method(AbortSignal,'timeout',n=>{ms=n;return original(n)})
 t.mock.method(globalThis,'fetch',async()=>Response.json({choices:[{message:{content:'OK'}}]}))
 await ask(cfg,'test')
 assert.equal(ms,90000)
})
