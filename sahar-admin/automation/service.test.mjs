import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {verifyService} from './service.mjs'
import {worker} from './owner.mjs'
function setup(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pair-check-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const file=path.join(dir,'.owner.json')
 fs.writeFileSync(file,JSON.stringify({owner:'15',botId:32}),{mode:0o600})
 const env={SAHAR_STATE_DIR:dir,SAHAR_OWNER_ID:'15'}
 const tg=async k=>k==='getMe'?{is_bot:true,id:32}:{type:'private',id:15}
 return {file,env,tg}
}
test('service checks a previously paired bot and private chat',async t=>{
 const {env,file,tg}=setup(t);await verifyService(env,tg,file)
})
test('wrong bot blocked before sending',async t=>{
 const {env,file}=setup(t);await assert.rejects(verifyService(env,async()=>({id:11,is_bot:true}),file),/Bot mismatch/)
})
test('wrong owner fails before contacting Telegram',async t=>{
 const {env,file}=setup(t);env.SAHAR_OWNER_ID='2';await assert.rejects(verifyService(env,()=>assert.fail(),file),/Pair first/)
})
test('no group delivery',async t=>{
 const {env,file,tg}=setup(t);await assert.rejects(verifyService(env,k=>k==='getChat'?{type:'group',id:15}:tg(k),file),/Chat mismatch/)
})
test('unprotected state is rejected',async t=>{
 const {env,file,tg}=setup(t);fs.chmodSync(file,0o644);await assert.rejects(verifyService(env,tg,file),/permissions/)
})
test('restart preserves completed report update and rejects replay',async t=>{
 const {env,file}=setup(t)
 let count=0
 const chat={type:'private',id:15}
 const read=async()=>({summary:{checks:1,gross:50,returned:0,warnings:0,discrepancies:0},shifts:[]})
 const tg=async k=>{
  if(k==='getUpdates')return [{update_id:17,message:{chat,from:{id:15},text:'/hisobot'}}]
  count++
  return {message_id:1,chat}
 }
 await worker({env,file,tg,read}).poll()
 await worker({env,file,tg,read}).poll()
 assert.equal(count,1)
 assert.equal(JSON.parse(fs.readFileSync(file)).offset,18)
})
