import {test} from 'node:test'
import assert from 'node:assert/strict'
import {pair} from './connect.mjs'
import {worker,advice} from './owner.mjs'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

function run({hook='',expired=false,wrong=false}={}){
 let code,time=0
 const chat={id:15,type:'private'}
 const tg=async method=>{
  if(method==='getMe')return {is_bot:true,id:9,username:'test_bot'}
  if(method==='getWebhookInfo')return {url:hook}
  if(method==='getChat')return wrong?{...chat,id:16}:chat
  assert.equal(method,'getUpdates')
  if(expired)time=120001
  const valid={from:{id:15,is_bot:false},chat,text:'/start '+code}
  return [{text:'/start bad'},{chat:{...chat,type:'group'}},{from:{id:14,is_bot:false}},{forward_origin:{}},{}]
   .map((patch,i)=>({update_id:i+1,message:{...valid,...patch}}))
 }
 return pair(tg,url=>{code=new URL(url).searchParams.get('start');assert.match(code,/^[a-f0-9]{32}$/)},()=>time)
}
test('only fresh private start by matching real sender',async()=>assert.deepEqual(await run(),{owner:'15',botId:9,offset:6}))
test('existing webhook left intact',()=>assert.rejects(run({hook:'https://example.org'}),/Webhook/))
test('expired link',()=>assert.rejects(run({expired:true}),/Expired/))
test('mismatching chat',()=>assert.rejects(run({wrong:true}),/Chat/))
test('pairing preserves history and refuses another owner or bot',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'link-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const file=dir+'/state'
 fs.writeFileSync(file,JSON.stringify({owner:'15',daily:'2026-01-01'}))
 const init=(id,botId)=>worker({file,env:{SAHAR_OWNER_ID:id},pairing:{botId,offset:6}})
 init('15',9)
 assert.throws(()=>init('16',9),/owner mismatch/)
 assert.throws(()=>init('15',10),/Bot mismatch/)
 assert.deepEqual(JSON.parse(fs.readFileSync(file)),{owner:'15',daily:'2026-01-01',offset:6,botId:9})
})
test('AI receives aggregates only',async t=>{
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
  const request=JSON.parse(opts.body)
  assert.deepEqual(JSON.parse(request.messages[1].content),{today:{net:12},previousNet:9})
  return Response.json({choices:[{message:{content:'Sinov'}}]})
 })
 assert.match(await advice({SAHAR_AI_URL:'https://example.org',SAHAR_AI_MODEL:'mock',SAHAR_AI_KEY:'test'},{stats:{net:12},previousNet:9,owner:'private'}),/Sinov/)
})
