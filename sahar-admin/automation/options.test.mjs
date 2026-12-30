import {test} from 'node:test'
import assert from 'node:assert/strict'
import {options} from './options.mjs'
import {worker} from './owner.mjs'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
test('no automatic call or server override inherited',()=>assert.deepEqual(options({SAHAR_LIVE:'yes',SAHAR_AUTO_CALL:'yes',SAHAR_URL:'evil'}),{}))
test('bad STT address',()=>assert.throws(()=>options({SAHAR_STT_URL:'http://example.org',SAHAR_STT_MODEL:'m',SAHAR_STT_KEY:'k'}),/STT/))
test('missing phone config',()=>assert.throws(()=>options({SAHAR_PHONE:'yes'}),/Phone/))
test('invalid speech region',()=>assert.throws(()=>options({SAHAR_SPEECH_REGION:'a/b',SAHAR_SPEECH_KEY:'k'}),/Speech/))
test('campaign limit enforced',()=>{
 for(const x of ['0','1000000000001','1.2','-1','abc'])assert.throws(()=>options({SAHAR_CAMPAIGNS:'yes',SAHAR_CAMPAIGN_BUDGET:x}),/Budget/)
 assert.equal(options({SAHAR_CAMPAIGNS:'yes',SAHAR_CAMPAIGN_BUDGET:'10000'}).SAHAR_CAMPAIGN_BUDGET,'10000')
})
for(const mode of ['ok','unavailable','disabled','stranger'])test('Telegram /ovoz '+mode,async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'voice-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const env={SAHAR_OWNER_ID:'55'}
 if(mode!=='disabled')Object.assign(env,options({SAHAR_SPEECH_REGION:'test',SAHAR_SPEECH_KEY:'test'}))
 const sent=[],id=mode==='stranger'?56:55,chat={id,type:'private'}
 t.mock.method(globalThis,'fetch',async(url,o)=>{
  assert.match(o.body,/Sof savdo/)
  return new Response('sample',{status:mode==='unavailable'?503:200})
 })
 const w=worker({env,file:dir+'/state',read:async()=>({summary:{gross:20000,returned:5000,checks:2,warnings:0,discrepancies:0},shifts:[]}),
 tg:async(method,b)=>{
  if(method==='getUpdates')return [{update_id:5,message:{text:'/ovoz',from:{id},chat}}]
  sent.push([method,b])
  return {message_id:4,chat}
 }})
 await w.poll()
 if(mode==='stranger')assert.equal(sent.length,0)
 else if(mode==='ok'){
  assert.equal(sent[0][0],'sendVoice')
  assert.equal(sent[0][1].get('chat_id'),'55')
  assert.equal(sent[0][1].get('voice').type,'audio/mpeg')
 }else assert.match(sent[0][1].text,mode==='disabled'?/yoqilmagan/:/15\s000/)
})
