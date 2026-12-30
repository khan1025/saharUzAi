// Only run against a fresh temporary loopback database with tests/seed.sql.
import assert from 'node:assert/strict'
import {api} from '../automation/owner.mjs'
import {resultText} from '../automation/campaigns.mjs'
const base='http://127.0.0.1:18087'
const password=process.env.ADMIN_PASSWORD
const campaign='00000000-0000-4000-8000-000000000001'
const saleId='00000000-0000-4000-8000-000000000002'
const pending='00000000-0000-4000-8000-000000000003'
async function request(path,token,body,status=200){
 const response=await fetch(base+path,{headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},method:body?'POST':'GET',body:body?JSON.stringify(body):undefined})
 assert.equal(response.status,status,path+' returned '+response.status)
 if(status===200)return response.json()
}
const login=async username=>(await request('/api/auth/login',null,{username,password})).access_token
const admin=await login('admin')
const cash=await login('cash_test')
const pos='/api/v1/pos/',route=pos+'campaigns/'+campaign
await request(pos+'control/enter',cash,{})
await request(route+'/pending',cash,null,403)
const detail={q:{1:1},pays:{Naqd:38000},discount:1000,used:0,campaign}
const receipt={saleId,employee:734,site:0,shiftStart:100,receipt:'S-1',amount:38000,cash:38000,detail}
assert.equal((await request(pos+'sales',cash,receipt)).created,true)
assert.equal((await request(pos+'sales',cash,receipt)).created,false)
const refunds=[]
for(const amount of [3000,5000]){
 const a={saleId,actor:'cash_test',cash:amount,amount,reason:'Test'}
 const {id}=await request(pos+'control/approve',admin,a)
 refunds.push({...a,id,occurred:110})
}
const shift={started:100,site:0,opening:0,refunds}
await request(pos+'shifts',cash,shift)
await request(pos+'shifts',cash,shift)
const read=api({SAHAR_USER:'admin',SAHAR_PASSWORD:password,SAHAR_URL:base})
const r=await read('result',campaign)
assert.deepEqual([r.baskets,r.net,r.returned,r.pending_amount,r.discounts,r.checks],[38000,30000,8000,2000,1000,1])
console.log(resultText({sku:'TEST',price:9000,day:'Test'},r))
assert.equal((await request(route+'/pending',admin))[0].sale_id,pending)
const reason={reason:'Test only'}
await request(route+'/release/'+saleId,admin,reason,409)
await Promise.all([1,2].map(()=>request(route+'/release/'+pending,admin,reason)))
await request(route+'/release/'+pending,admin,reason)
await request(pos+'sales',cash,{...receipt,saleId:pending,detail:{...detail,q:{1:2},discount:2000}},409)
const after=await read('result',campaign)
assert.equal(after.reserved,1000);assert.equal(after.pending_count,0)
assert.equal(after.net,30000)
console.log('PASS · login, roles, sale replay, two refunds, refund replay, pending release, late sale, budget')
const day=new Date(Date.now()+18000000).toISOString().slice(0,10)
const snapshot=await read('inventory')
assert.equal(snapshot.revision,0)
const stats=await read(day)
assert.equal(stats.summary.gross,38000)
assert.equal(stats.summary.returned,8000)
const {worker}=await import('../automation/owner.mjs')
const fs=await import('node:fs')
const dir=fs.mkdtempSync('/tmp/sahar-e2e-')
try{
 const sent=[],chat={id:55,type:'private'}
 const bot=worker({file:dir+'/state',env:{SAHAR_OWNER_ID:'55'},read,tg:async(k,b)=>{
 if(k==='getUpdates')return [{update_id:1,message:{chat,from:{id:55},text:'/hisobot'}}]
 if(k==='sendMessage'){sent.push(b.text);return {message_id:1,chat}}
 }})
 await bot.poll()
 assert.match(sent[0],/Sof savdo · 30\s000/)
 console.log('\nTelegram hisoboti · SINOV\n'+sent[0]+'\n')
 console.log('PASS · /hisobot reads live Spring Boot and PostgreSQL data via owner worker, Telegram mocked')
}finally{fs.rmSync(dir,{recursive:true,force:true})}
const {probeServer}=await import('../automation/connect.mjs')
assert.equal((await probeServer({SAHAR_USER:'admin',SAHAR_PASSWORD:password,SAHAR_URL:base})).net,30000)
console.log('PASS · connector reads 30000 via Spring Boot')
const second=await login('second_cash')
await request(pos+'control/enter',second,{})
const reservations=[cash,second].map((token,i)=>({token,body:{id:campaign,saleId:'00000000-0000-4000-8000-00000000001'+i,quantity:3,discount:3000}}))
const reserve=({token,body})=>fetch(base+pos+'campaigns/reserve',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)}).then(r=>r.status)
const outcomes=await Promise.all(reservations.map(reserve))
assert.deepEqual([...outcomes].sort(),[200,409])
const winner=reservations[outcomes.indexOf(200)]
assert.equal(await reserve(winner),200)
assert.equal(await reserve({...winner,token:winner.token===cash?second:cash}),409)
const latest=await read('result',campaign)
assert.equal(latest.reserved,4000)
assert.equal(latest.pending_count,1)
await read('stop',campaign)
assert.equal(await reserve({...winner,body:{...winner.body,saleId:crypto.randomUUID(),quantity:1,discount:1000}}),409)
console.log('PASS · two cashier accounts race for budget, replay, ownership, stop')
const syncPath='/api/v1/site-sales/'+day
const entry={channel:'ONLINE',id:'X',day,branch:'A',net:10000,returned:0,counted:true}
const snap={revision:0,online:10000,offline:20000,returned:0,checks:2,entries:[entry,{...entry,channel:'OFFLINE',net:20000,branch:'B'}]}
await request(syncPath,cash,snap,403)
assert.equal((await request(syncPath,admin)).revision,0)
const first=await request(syncPath,admin,snap)
assert.equal(first.revision,1)
assert.equal(first.branches.length,2)
assert.equal((await request(syncPath,admin,{...snap,revision:1,entries:[...snap.entries].reverse()})).revision,1)
await request(syncPath,admin,{...snap,revision:1,online:9000},400)
await request(syncPath,admin,{...snap,revision:1,online:20000,offline:0,entries:[entry,entry]},400)
await request(syncPath,admin,{...snap,revision:1,checks:1,online:0,entries:[snap.entries[1]]},409)
const partial={...snap,revision:1,online:7000,returned:3000,entries:[{...entry,net:7000,returned:3000},snap.entries[1]]}
const results=await Promise.all([partial,partial].map(body=>fetch(base+syncPath,{method:'POST',headers:{Authorization:'Bearer '+admin,'Content-Type':'application/json'},body:JSON.stringify(body)}).then(r=>r.status)))
assert.deepEqual(results.sort(),[200,409])
const current=await request(syncPath,admin)
assert.equal(current.revision,2)
assert.equal(current.branches.reduce((n,x)=>n+x.net,0),27000)
assert.equal((await read(day)).summary.gross,38000)
console.log('PASS · site sales sync, roles, replay, duplicates, branch totals, refund, missing receipt, concurrent change and local separation')
const {syncDay}=await import('../automation/sync.mjs')
const mockSite=async(d,mode)=>mode==='history'?{success:true,count:2,sales:partial.entries.map(r=>({...r,businessDate:d,netRealizedAmount:r.net,refundedAmount:r.returned,saleStatus:'PAID',customerPhone:'private'}))}:{stats:{checks:2,online:7000,offline:20000,net:27000,returned:3000}}
assert.equal((await syncDay(day,mockSite,read)).revision,2)
const tmp=fs.mkdtempSync('/tmp/sahar-site-')
try{
 const chat={id:55,type:'private'},messages=[]
 const bot=worker({env:{SAHAR_OWNER_ID:'55'},read,file:tmp+'/state',tg:async(k,b)=>{
 if(k==='getUpdates')return [{update_id:1,message:{chat,from:{id:55},text:'/filial'}}]
 messages.push(b.text);return {message_id:4,chat}
 }})
 await bot.poll()
 assert.match(messages[0],/27\s000/)
 assert.doesNotMatch(messages[0],/private/)
 console.log('PASS · syncDay → Spring → PostgreSQL → /filial, Telegram and site transport mocked')
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
const ops='/api/v1/site-operations'
const stockItem={id:'p',name:'Sut',unit:'l',price:13000,quantity:5.5,available:4,reserved:1.5,threshold:5,active:true}
const operations={branches:[{id:'b',name:'Markaz',items:[stockItem]}],employees:[{id:'e',name:'Test',position:'Kassir',status:'ACTIVE'}],shifts:[{id:'s',cashier:'e',branch:'Markaz',name:'Test',day,opened:'2026-01-02T06:00:00Z',closed:null,sales:1000,refunds:0}]}
const upload=(data,revision=1,code=200)=>request(ops,admin,{revision,data},code)
await request(ops,cash,null,403)
await request(ops,cash,{revision:0,data:operations},403)
assert.equal((await upload(operations,0)).revision,1)
assert.equal((await upload(operations)).revision,1)
await upload({...operations,shifts:[]},1,409)
await upload({...operations,employees:[]},1,409)
await upload({...operations,branches:[{...operations.branches[0],items:[{...stockItem,available:8}]}]},1,400)
await upload(operations,0,409)
operations.shifts[0].closed='2026-01-02T08:00:00Z'
assert.equal((await upload(operations)).revision,2)
const saved=await request(ops+'?full=true',admin)
assert.equal(saved.data.branches[0].items[0].available,4)
assert.ok(saved.checkedAt)
console.log('PASS · operations import, replay, cashier denial, invalid stock, missing staff and shifts, stale version, shift close')
const {fixture}=await import('./operations-fixture.mjs')
const {syncOperations}=await import('../automation/operations.mjs')
const source=fixture(day)
const synced=await syncOperations(day,async(d,k)=>source[k],read)
assert.equal(synced.revision,3)
const opsDir=fs.mkdtempSync('/tmp/sahar-ops-')
try{
 const messages=[]
 const bot=worker({env:{SAHAR_OWNER_ID:'55'},read,file:opsDir+'/state',tg:async(k,b)=>{
 if(k==='getUpdates')return ['/smena','/qoldiq','/jamoa'].map((text,i)=>({update_id:i+1,message:{chat:{type:'private',id:55},from:{id:55},text}}))
 messages.push(b.text);return {message_id:messages.length,chat:{id:55}}
 }})
 await bot.poll()
 assert.match(messages[0],/2 soat 30 daqiqa/)
 assert.match(messages[1],/Sut · 4 l/)
 assert.match(messages[2],/Test · Kassir/)
 assert.doesNotMatch(messages.join(' '),/private|9999/)
 console.log('PASS · branch inventory, employees, shift time and sales → PostgreSQL → /smena /qoldiq /jamoa, site and Telegram simulated')
}finally{fs.rmSync(opsDir,{recursive:true,force:true})}
