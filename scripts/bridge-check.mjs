// Run in an isolated working directory from the temporary Postgres test script.
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {siteApi} from '../sahar-admin/automation/site.mjs'
import {syncDay} from '../sahar-admin/automation/sync.mjs'
import {syncOperations} from '../sahar-admin/automation/operations.mjs'
import {api} from '../sahar-admin/automation/owner.mjs'
if(process.env.SAHAR_ISOLATED_BRIDGE!=='1'||!process.env.ADMIN_PASSWORD)throw Error('Use the isolated test runner')
const dir=mkdtempSync(join(tmpdir(),'sahar-site-test-'))
process.chdir(dir)
const pass=randomUUID()
Object.assign(process.env,{SAHAR_TEST_APP_ONLY:'1',NODE_ENV:'test',SUPER_ADMIN_ID:'12345678',SUPER_ADMIN_LOGIN:'fixture'})
async function check(){
 const {hashPassword}=await import('../src/server/adminSecurity.ts')
 process.env.SUPER_ADMIN_PASSWORD_HASH=hashPassword(pass)
 const {startServer}=await import('../server.ts')
 const {db}=await import('../src/services/database.ts')
 const app=await startServer()
 db.resetToFactory()
 const server=app.listen(0,'127.0.0.1')
 await once(server,'listening')
 try{
 const wrong=siteApi({SAHAR_USER:'fixture',SAHAR_PASSWORD:pass,SITE_TELEGRAM_ID:'12345679'},server.address().port)
 await assert.rejects(wrong('2026-12-30'))
 const site=siteApi({SAHAR_USER:'fixture',SAHAR_PASSWORD:pass,SITE_TELEGRAM_ID:'12345678'},server.address().port)
 const today=new Date(Date.now()+18000000).toISOString().slice(0,10)
 const b=db.resolveBranchOrDefault()
 const product=db.insertProduct({id:'bridge-sku',name_uz:'Sahar test',nameUz:'Sahar test',price:21000,unit:'dona',track_inventory:true})
 db.upsertBranchInventory(b.branchId,product.id,{quantity:10,sale_price:21000})
 db.upsertPosEmployee({id:'bridge-worker',employee_id:'bridge-worker',full_name:'Test worker',position:'Kassir',role:'cashier',status:'ACTIVE',branch_id:b.branchId,phone_number:'fake-phone',pin_hash:'fake-private'})
 db.openPosShift({cashierId:'bridge-worker',cashierName:'Test worker',branch:b.branchName,branch_id:b.branchId,openingCash:50000})
 const sale=db.addOfflineSale({idempotencyKey:'bridge-first',cashierId:'bridge-worker',cashierName:'Test worker',branch:b.branchName,branch_id:b.branchId,items:[{productId:product.id,productName:'Sahar test',quantity:1,price:21000,total:21000,unit:'dona'}],totalAmount:21000,paymentMethod:'CASH'})
 assert.equal(sale.success,true,sale.error)
 const data=await site(today)
 assert.equal(data.stats.net,21000)
 const java=api({SAHAR_USER:'admin',SAHAR_PASSWORD:process.env.ADMIN_PASSWORD,SAHAR_URL:'http://127.0.0.1:18087'})
 const first=await syncDay(today,site,java)
 assert.equal(first.net,21000)
 const replay=await syncDay(today,site,java)
 assert.equal(first.revision,replay.revision)
 const stored=await java('site-read',{day:today})
 const {postgresEntries,reconcile}=await import('./reconcile-pos.mjs')
 const entries=postgresEntries(today)
 assert.equal(entries.length,1)
 assert.equal(reconcile(today,db.getOfflineSales(),entries).ok,true)
 console.log('PASS · read-only POS comparison using isolated PostgreSQL and local sales')
 assert.equal(stored.branches.reduce((n,b)=>n+b.net,0),21000)
 console.log('PASS · real Express login and sale → Java → PostgreSQL, idempotent replay')
 const stats=await syncOperations(today,site,java)
 assert.ok(stats.branches>0&&stats.employees>0&&stats.shifts>0)
 const full=await java('ops-read')
 assert.doesNotMatch(JSON.stringify(full),/fake-private|fake-phone/)
 assert.equal(full.data.branches.find(x=>x.id===b.branchId).items.find(x=>x.id===product.id).available,9)
 assert.equal(full.data.employees.find(x=>x.id==='bridge-worker').name,'Test worker')
 assert.ok(full.data.shifts.find(x=>x.cashier==='bridge-worker'))
 console.log('PASS · Express branch stock 10 → 9, employee, shift, no private credentials')
 const {adminReports}=await import('../src/telegram/adminReports.ts')
 const pages=adminReports({SAHAR_JAVA_REPORTS:'yes',SAHAR_JAVA_LOGIN:'admin',SAHAR_JAVA_PASSWORD:process.env.ADMIN_PASSWORD},
   (url,opts)=>fetch(url.replace('127.0.0.1:8080','127.0.0.1:18087'),opts))
 for(const [cmd,expected] of [['filial',/21\s000/],['jamoa',/Test worker/],['smena',/Test worker/],['qoldiq',/Faol mahsulot/]]){
   const report=(await pages(cmd,today)).join('\n')
   assert.match(report,expected)
   assert.doesNotMatch(report,/fake-private|fake-phone/)
 }
 console.log('PASS · main bot report adapter for all four Java reports')
 }finally{server.close()}
}
check().then(()=>process.exitCode=0,err=>{console.error(err.stack);process.exitCode=1}).finally(()=>{rmSync(dir,{recursive:true,force:true});process.exit()})
