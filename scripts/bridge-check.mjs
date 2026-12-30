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
 const realFetch=globalThis.fetch
 globalThis.fetch=(url,options)=>realFetch(typeof url==='string'?url.replace('http://127.0.0.1:8080/','http://127.0.0.1:18087/'):url,options)
 Object.assign(process.env,{SAHAR_JAVA_LOGIN:'admin',SAHAR_JAVA_PASSWORD:process.env.ADMIN_PASSWORD,SAHAR_WEB_CAMPAIGNS:'yes',SAHAR_CAMPAIGNS:'yes'})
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
 process.env.SAHAR_WEB_SITES=JSON.stringify({[b.branchId]:0})
 const promo=db.insertProduct({id:'promo-sku',name_uz:'Promo',nameUz:'Promo',sku:'A',price:10000,cost_price:7000,unit:'dona',track_inventory:true})
 db.upsertBranchInventory(b.branchId,promo.id,{quantity:1,sale_price:10000,cost_price:7000})
 const {createCustomerSessionToken}=await import('../src/server/adminSecurity.ts')
 const customer=db.insertOrUpdateCustomer({id:'cust-web-fixture',name:'Fixture',phone:'+998901234567'})
 const token=createCustomerSessionToken(customer.id)
 const post=async(path,body)=>{
   const r=await fetch('http://127.0.0.1:'+server.address().port+'/api/'+path,{method:'POST',headers:{'Content-Type':'application/json','X-Customer-Token':token},body:JSON.stringify(body)})
   const data=await r.json()
   if(!r.ok)throw Error(path+' '+r.status+' '+data.error)
   return data
 }
 const items=[{productId:promo.id,quantity:1}]
 const {offer}=await post('checkout/campaign',{branch:b.branchId,items})
 assert.equal(offer?.discount,1000)
 const orderKey=randomUUID()
 const body={items,customerName:'Fixture',customerPhone:'+998901234567',branch_id:b.branchId,pickupBranchId:b.branchId,deliveryMethod:'pickup',orderId:'ord-'+orderKey,webCampaign:{...offer,orderKey}}
 const quote={branchId:b.branchId,deliveryFee:0,subtotal:10000}
 for(const change of [{deliveryFee:15000},{subtotal:9999},{branchId:'another'}]){
   const key=randomUUID()
   await assert.rejects(post('orders',{...body,orderId:'ord-'+key,webCampaign:{...body.webCampaign,orderKey:key},checkoutQuote:{...quote,...change}}),/409/)
   assert.equal(db.getProductBranchView(b.branchId,promo.id).branch_available,1)
 }
 console.log('PASS · stale fee, subtotal and branch rejected before stock reservation')
 body.checkoutQuote=quote
 const fakeKey=randomUUID()
 const tampered={...body,orderId:'ord-'+fakeKey,webCampaign:{...body.webCampaign,orderKey:fakeKey,discount:9900}}
 await assert.rejects(post('orders',tampered),/409/)
 assert.equal(db.getProductBranchView(b.branchId,promo.id).branch_available,1)
 const order=(await post('orders',body)).order
 assert.equal(order.total,9000)
 assert.equal((await post('orders',body)).order.id,order.id)
 const readBudget=()=>java('result',offer.id)
 assert.equal(Number((await readBudget()).reserved),4000)
 console.log('PASS · Mini App checkout and replay charged one discount to shared POS budget')
 const base='http://127.0.0.1:18087/api/'
 const send=async(path,token,body)=>fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify(body)})
 const login=async username=>(await (await send('auth/login','',{username,password:process.env.ADMIN_PASSWORD})).json()).access_token
 const cash=await login('cash_test'),admin=await login('admin')
 assert.equal((await send('v1/pos/control/enter',cash,{})).status,200)
 const web={id:offer.id,site:offer.site,quantity:1,base:10000,price:9000,sku:'A',orderKey:randomUUID()}
 const pos={id:offer.id,saleId:randomUUID(),quantity:1,discount:1000}
 const online=()=>send('v1/web-campaign',admin,web)
 const counter=()=>send('v1/pos/campaigns/reserve',cash,pos)
 assert.equal((await send('v1/web-campaign',cash,web)).status,403)
 assert.equal((await send('v1/web-campaign',admin,{...web,price:8000})).status,409)
 const outcomes=await Promise.all([online(),counter()])
 assert.deepEqual(outcomes.map(r=>r.status).sort(),[200,409])
 assert.equal((await (outcomes[0].ok?online:counter)()).status,200)
 assert.equal(Number((await readBudget()).reserved),5000)
 db.upsertBranchInventory(b.branchId,promo.id,{quantity:8,sale_price:10000,cost_price:7000})
 assert.equal((await post('checkout/campaign',{branch:b.branchId,items})).offer,null)
 console.log('PASS · last 1000 shared across Mini App and POS, one winner, replay, cashier denied, tampered price blocked')
 const {webCampaign}=await import('../src/server/webCampaign.ts')
 const worker=()=>webCampaign(process.env,db).reconcile(id=>db.getOrderById(id))
 assert.equal(await worker(),0)
 const release={orderKey,id:offer.id,discount:1000,reason:'CANCELLED'}
 assert.equal((await send('v1/web-campaign/release',cash,release)).status,403)
 assert.equal((await send('v1/web-campaign/release',admin,{...release,discount:777})).status,409)
 db.updateOrderStatus(order.id,'Bekor qilindi')
 const results=await Promise.all([worker(),worker()])
 assert.equal(results[0]+results[1],1)
 assert.equal(await worker(),0)
 assert.equal(Number((await readBudget()).reserved),4000)
 assert.equal((await post('checkout/campaign',{branch:b.branchId,items})).offer.discount,1000)
 console.log('PASS · cancelled checkout restores budget once across concurrent workers and restart')
 const {readCatalog,compare}=await import('./mac-check.mjs')
 const {execFileSync}=await import('node:child_process')
 assert.equal(process.env.PGPORT,'56543')
 execFileSync('psql',['-X','-q','-v','ON_ERROR_STOP=1','-c',`UPDATE frontend_snapshot SET revision=1,payload='{"SaharCatalog30":{"goods":[{"sku":"A","price":10000}],"w":{"team":{"sites":[{"name":"Fixture"}]}}}}'::jsonb WHERE id=1`])
 const catalog=readCatalog('56543','postgres',process.env.PGUSER)
 const compared=compare(db.getRaw(),catalog,{[b.branchId]:0})
 assert.equal(compared.ok,true,JSON.stringify(compared))
 console.log('PASS · Mac branch and SKU check reads isolated Java catalog')
 }finally{server.close()}
}
check().then(()=>process.exitCode=0,err=>{console.error(err.stack);process.exitCode=1}).finally(()=>{rmSync(dir,{recursive:true,force:true});process.exit()})
