const {chromium}=require('playwright-core'),assert=require('node:assert/strict')
;(async()=>{
const b=await chromium.launch({executablePath:await(await import('@sparticuz/chromium')).default.executablePath(),args:['--no-sandbox']})
try{for(const width of (process.env.TEST_REJECT?[390]:[390,1440])){
const p=await b.newPage({viewport:{width,height:910},reducedMotion:'reduce'})
p.setDefaultTimeout(12000)
const errors=[],requests=[]
let controlDown=false,conflict=false,approval=null,limit=10;let role='VIEWER',duration=900
p.on('pageerror',e=>errors.push(e.message))
await p.route('http://localhost:8080/**',route=>{
 const path=new URL(route.request().url()).pathname
 if(path==='/')return route.fulfill({path:__dirname+'/../src/main/resources/static/index.html',contentType:'text/html'})
 if(path==='/api/v1/pos/control'&&controlDown)return route.fulfill({status:503,body:'offline'})
 if(path==='/api/v1/pos/control')return route.fulfill({json:{accounts:[{username:'cash6',full_name:'Kassir 01',employee_id:6,discount_limit:limit}],events:[]}})
 if(path==='/api/v1/pos/control/limit'){limit=route.request().postDataJSON().percent;return route.fulfill({json:{percent:limit}})}
 if(path==='/api/v1/pos/control/approve'){approval=route.request().postDataJSON();return route.fulfill({json:{id:'abc',approver:'boss'}})}
 if(path==='/api/v1/pos/control/enter'&&conflict)return route.fulfill({status:409,body:'busy'})
 if(path.startsWith('/api/v1/pos/control/'))return route.fulfill({json:{discount_limit:limit,campaigns:[{id:"11111111-1111-4111-a111-111111111111",day:"2026-12-29",site:0,item:0,sku:"SH-1001",remaining:1000,base_price:4500,promo_price:4050}]}})
 if(path==='/api/v1/pos/shifts'){
 if(route.request().method()==='GET'){
 if(offline)return route.fulfill({status:503,body:'offline'})
 return route.fulfill({json:{summary:{gross:30000,returned:2000,checks:2,warnings:1,discrepancies:0},shifts:[{actor:'cash6',full_name:'Bahodir Aliyev',site_id:0,age_seconds:80,started:Date.now()-80000,checks:2,gross:30000,returned:2000,last_seen:new Date().toISOString()}]}})
 }
 const b=route.request().postDataJSON()
 shifts.push(b)
 return route.fulfill({json:{started:b.started,closed:!!b.ended,refunds:b.refunds.length}})
 }
 if(path==='/api/v1/pos/campaigns/reserve'){
  const req=route.request().postDataJSON()
  if(process.env.TEST_REJECT)return route.fulfill({status:409,json:{}})
  assert.equal(req.discount,900);assert.equal(req.quantity,2)
  return route.fulfill({json:{saleId:req.saleId,remaining:100}})
 }
 if(path==='/api/v1/pos/sales'){
 if(route.request().method()==='GET')return route.fulfill({json:[{sale_id:tries[0].saleId,employee_id:6,full_name:'Kassir 01',receipt:'S-1',position:'Kassir',site_id:0,shift_number:4,amount:tries[0].amount,actor:'cash6',warning:'Tekshirish kerak'}]})
 tries.push(route.request().postDataJSON())
 if(tries.length===1)return route.fulfill({status:503,body:'busy'})
 return route.fulfill({json:{saleId:tries[0].saleId}})
 }
 if(path==='/api/auth/login')return route.fulfill({json:{access_token:'mock',role,expires_in:duration}})
 if(path==='/api/v1/users/cashier/me')return route.fulfill({json:{username:'cash'+worker,employee_id:worker,site_id:0,full_name:worker?'Kassir 01':'Xumoyun'}})
 if(path==='/api/v1/users/cashier'){requests.push(route.request().postDataJSON().employeeId);return route.fulfill({json:{}})}
 return route.abort()
})
let worker=0,tries=[],shifts=[],offline=false
await p.clock.setFixedTime(new Date("2026-12-29T10:00:00+05:00"))
await p.goto('http://localhost:8080/')
const c=s=>p.locator(s).first().click(),tab=t=>p.locator('.firms>.tabs').getByText(t,{exact:true}).click()
const credentials=async()=>{await p.fill('[name=login925]','cash'+worker);await p.fill('[name=pass925]','example123456')}
const read=()=>p.evaluate(()=>JSON.parse(localStorage.SaharCatalog30).w)
if(!await p.locator('html[data-nav69=open]').count())await c('.hamb');await c('.groupTitle[title="Jamoa"]');await c('#sahar64-panel.open [data-entry$="-pos_employees"]')
await tab('Kassirlar savdosi');await p.getByText('Serverga kirish',{exact:true}).click()
role='ADMIN'
await p.fill('.sync924 input[type=password]','test');await c('[data-a=login]');await p.locator('[data-session]').waitFor();await c('[data-a=close]')
await p.selectOption('.report925 select','6');await p.getByText('Shaxsiy akkaunt yaratish').click();worker=6
await credentials();await c('.report925 form button');await p.getByText(/Akkaunt yaratildi/).waitFor();assert.deepEqual(requests,[6])
assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
await tab('Smenalar');await c('.closeShift')
role='CASHIER'
const submit=async()=>{await credentials();await c('.firms form .red')}
await p.fill('[name=amount]','0');await submit();await p.getByText(/mos kelmadi/).waitFor()
worker=0;await submit();await c('.openShift')
worker=6;await p.selectOption('[name=cashier]','6');await c('.count926 summary');await p.locator('.count926 input').nth(5).fill('1');await c('.count926 button');await submit()
await p.getByText(/farq sababini yozing/).waitFor()
await p.fill('[name=reason925]','Qo‘shimcha mayda pul');await submit()
await p.locator('.closeShift').first().waitFor()
const shift=(await read()).team.shifts.at(-1)
assert.equal(await p.evaluate(()=>window.admin924()),false)
assert.equal(shift.handover925.diff,5000);assert.equal(shift.login925,'cash6')
await c('.tmEntry .red')
worker=0;await credentials();await c('.lock925 button[type=submit]');await p.getByText(/mos kelmadi/).waitFor()
worker=6;conflict=true;await credentials();await c('.lock925 button[type=submit]')
await p.getByText(/boshqa kassada/).waitFor()
conflict=false;await credentials();await c('.lock925 button[type=submit]')
await c('.ctrl926 button:last-child');await credentials();await c('.lock925 button[type=submit]')
await p.locator('.ctrl926').waitFor()
assert(await p.evaluate(()=>window.Cashier925.within(10,100)&&!window.Cashier925.within(11,100)))
const f=p.frameLocator('.pos iframe')
if(width<760)await f.locator('.phone').click()
await f.locator('footer .primary').click();await f.getByText('Karta',{exact:true}).first().click()
if(process.env.TEST_REJECT){
 const before=(await read()).receipts.length
 const dialog=p.waitForEvent('dialog').then(async d=>{const text=d.message();await d.dismiss();return text})
 await f.getByText('To‘lovni tasdiqlash').click()
 assert.match(await dialog,/Budjet/)
 assert.equal((await read()).receipts.length,before)
 assert.equal(tries.length,0)
 console.log('Rejected campaign skipped before receipt OK');await p.close();continue
}
await f.getByText('To‘lovni tasdiqlash').click()
const receipt=await f.locator('.sheet').innerText()
assert(receipt.includes('Kassir 01 · Kassir · №4')&&receipt.includes('S-1'),receipt)
const w=await read();assert.equal(w.receipts[0].login925,'cash6');assert.equal(w.receipts[0].employee,6)
await p.getByText('Yuborilmagan · 1').click()
await p.getByText('Serverga yuborilgan').waitFor()
assert.equal(tries.length,2);assert.deepEqual(tries[0],tries[1]);assert(receipt.includes(tries[0].saleId.slice(0,8)))
assert(!JSON.stringify(w).includes('example123456'))
assert.equal(tries[0].detail.campaign,"11111111-1111-4111-a111-111111111111")
assert.equal(tries[0].amount,37100)
assert.deepEqual(errors,[])
console.log('Campaign checkout',width,'OK');await p.close()
}}finally{await b.close()}})()
