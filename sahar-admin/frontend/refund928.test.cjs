const {chromium}=require('playwright-core'),assert=require('node:assert/strict')
;(async()=>{
const b=await chromium.launch({executablePath:await(await import('@sparticuz/chromium')).default.executablePath(),args:['--no-sandbox']})
try{for(const width of [1440,390,320,820]){
const p=await b.newPage({viewport:{width,height:910},reducedMotion:'reduce'})
p.setDefaultTimeout(12000)
const errors=[],requests=[]
let role='VIEWER',duration=900
p.on('pageerror',e=>errors.push(e.message))
await p.route('http://localhost:8080/**',route=>{
 const path=new URL(route.request().url()).pathname
 if(path==='/')return route.fulfill({path:__dirname+'/../src/main/resources/static/index.html',contentType:'text/html'})
 if(path==='/api/v1/pos/shifts'){
 if(route.request().method()==='GET'){
 if(offline)return route.fulfill({status:503,body:'offline'})
 return route.fulfill({json:{summary:{gross:30000,returned:2000,checks:2,warnings:1,discrepancies:0},shifts:[{full_name:'Bahodir Aliyev',site_id:0,age_seconds:80,started:Date.now()-80000,checks:2,gross:30000,returned:2000,last_seen:new Date().toISOString()}]}})
 }
 const b=route.request().postDataJSON()
 shifts.push(b)
 return route.fulfill({json:{started:b.started,closed:!!b.ended,refunds:b.refunds.length}})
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
await p.goto('http://localhost:8080/')
const c=s=>p.locator(s).first().click(),tab=t=>p.locator('.firms>.tabs').getByText(t,{exact:true}).click()
const credentials=async()=>{await p.fill('[name=login925]','cash'+worker);await p.fill('[name=pass925]','example123456')}
const read=()=>p.evaluate(()=>JSON.parse(localStorage.SaharCatalog30).w)
await c('.hamb');await c('.groupTitle[title="Jamoa"]');await c('#sahar64-panel.open [data-entry$="-pos_employees"]')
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
worker=0;await credentials();await c('.lock925 button');await p.getByText(/mos kelmadi/).waitFor()
worker=6;await credentials();await c('.lock925 button')
await c('.ctrl926 button:last-child');await credentials();await c('.lock925 button')
const f=p.frameLocator('.pos iframe')
if(width<760)await f.locator('.phone').click()
await f.locator('footer .primary').click();await f.getByText('Karta',{exact:true}).first().click()
await f.getByText('To‘lovni tasdiqlash').click()
const receipt=await f.locator('.sheet').innerText()
assert(receipt.includes('Kassir 01 · Kassir · №4')&&receipt.includes('S-1'),receipt)
const w=await read();assert.equal(w.receipts[0].login925,'cash6');assert.equal(w.receipts[0].employee,6)
await p.getByText('Yuborilmagan · 1').click()
await p.getByText('Serverga yuborilgan').waitFor()
assert.equal(tries.length,2);assert.deepEqual(tries[0],tries[1]);assert(receipt.includes(tries[0].saleId.slice(0,8)))
assert(!JSON.stringify(w).includes('example123456'))
await c(".pos>.row button:not(.nav69-pos)")
await c(".hamb");await c('.groupTitle[title="Jamoa"]');await c('#sahar64-panel.open [data-entry$="-pos_employees"]')
await tab("Kassirlar savdosi");await p.getByText("Serverga kirish",{exact:true}).click();role="ADMIN";await p.fill(".sync924 input[type=password]","test");await c("[data-a=login]");await p.locator("[data-session]").waitFor();await c("[data-a=close]")
await p.selectOption(".report925 select","6");await c(".report925 > details:nth-last-child(1) summary");assert((await p.innerText(".report925")).includes("S-1"));assert((await p.innerText(".report925")).includes("Qo‘shimcha mayda pul"))
await p.fill('.ledger926 input','S-1');await c('.ledger926 button');await p.getByText('Server · 1 ta').waitFor()
assert((await p.innerText('.ledger926')).includes('Kassir 01'))
assert((await p.innerText('.ledger926')).includes('Tekshirish kerak'));assert(shifts.some(x=>x.opening===5000))
await tab('Kassalar markazi');await p.getByText('Aloqa eskirgan').waitFor()
assert((await p.innerText('.monitor928')).includes('Bahodir Aliyev'))
assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
offline=true;await c('.monitor928 button');await p.getByText(/Aloqa uzildi/).waitFor()
offline=false;await c('.monitor928 button');await p.getByText('Aloqa eskirgan').waitFor()
await c('.hamb');await c('.groupTitle[title="Savdo"]');await c('#sahar64-panel.open [data-entry$="-returns"]')
await p.getByText('Qolganini to‘liq qaytarish',{exact:true}).click()
await p.selectOption('[name=condition]','stock');await p.fill('[name=reason]','Sinov qaytarish')
await c('.prepare23');await c('.wconfirm .red')
await p.waitForFunction(()=>JSON.parse(localStorage.SaharCatalog30).w.ops.length>0)
await c('.hamb');await c('.groupTitle[title="Jamoa"]');await c('#sahar64-panel.open [data-entry$="-pos_employees"]')
role='CASHIER'
await tab('Smenalar');await c('.closeShift');await p.fill('[name=amount]','5000');await submit()
await p.waitForFunction(()=>Object.keys(localStorage).some(x=>x.startsWith('closed928:')))
assert.equal(shifts.at(-1).refunds.length,1)
assert.equal(shifts.at(-1).refunds[0].saleId,tries[0].saleId)
assert.equal(shifts.at(-1).refunds[0].cash,0)
assert.equal(shifts.at(-1).refunds[0].amount,tries[0].amount)
assert(shifts.at(-1).ended);assert.equal(shifts.at(-1).counted,5000)
assert.deepEqual(errors,[]);console.log(width,'OK');await p.close()
}}finally{await b.close()}})()
