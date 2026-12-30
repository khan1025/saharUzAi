const {chromium}=require('playwright-core'),assert=require('node:assert/strict')
;(async()=>{
const b=await chromium.launch({executablePath:await(await import('@sparticuz/chromium')).default.executablePath(),args:['--no-sandbox']})
try{for(const width of [1440,390,320,820]){
const p=await b.newPage({viewport:{width,height:910},reducedMotion:'reduce'})
p.setDefaultTimeout(6000)
const errors=[],requests=[]
let role='VIEWER',duration=900
p.on('pageerror',e=>errors.push(e.message))
await p.route('http://localhost:8080/**',route=>{
 const path=new URL(route.request().url()).pathname
 if(path==='/')return route.fulfill({path:__dirname+'/../src/main/resources/static/index.html',contentType:'text/html'})
 requests.push(route.request().method()+' '+path)
 if(path==='/api/auth/login')return route.fulfill({json:{access_token:'mock',role,expires_in:duration}})
 if(path==='/api/v1/snapshot/history')return route.fulfill({json:[{revision:3,saved_by:'admin'}]})
 if(path==='/api/v1/snapshot/history/3')return route.fulfill({json:{revision:3,data:JSON.stringify({saharAI29:{draftTest:42}})}})
 if(path==='/api/v1/snapshot')return route.fulfill({json:{revision:4,data:JSON.stringify({'sahar30-01.01.2001':{}})}})
 return route.abort()
})
await p.goto('http://localhost:8080/')
const c=s=>p.locator(s).first().click(),a=n=>c('[data-a='+n+']'),panel=p.locator('dialog.sync924')
const login=async()=>{await p.fill('.sync924 input[type=password]','test');await a('login');await p.locator('[data-session]').waitFor()}
await c('.hamb');await c('.groupTitle[title="Jamoa"]');await c('#sahar64-panel.open [data-entry$="-pos_employees"]')
await p.getByText('Davomat va maosh',{exact:true}).first().click()
await p.getByText('Serverga kirish',{exact:true}).click()
await login()
assert(!await p.locator('[data-admin]').isVisible())
assert(await p.locator('[data-a=backup]').isDisabled())
assert.equal(await p.locator('.staff923').count(),0)
await a('logout');role='ADMIN';await login()
await p.locator('.staff923').waitFor({state:'attached'})
await a('read');await a('save')
await p.locator('.sync924 [role=status]').filter({hasText:'bloklandi'}).waitFor()
await a('history');await a('version')
await p.locator('[data-a=apply]').waitFor()
assert(await p.locator('[data-a=apply]').isDisabled())
assert(await panel.evaluate(e=>e.scrollWidth<=e.clientWidth+1))
await p.screenshot({path:'/tmp/sync924-'+width+'.png'})
const dl=p.waitForEvent('download')
await a('before');await dl
await p.evaluate(()=>localStorage.saharAI29=JSON.stringify({draftTest:99}))
await a('apply')
assert.equal(await p.evaluate(()=>JSON.parse(localStorage.saharAI29).draftTest),99)
assert.match(await panel.innerText(),/o‘zgardi/)
await a('version')
const dl2=p.waitForEvent('download')
await a('before');await dl2
p.once('dialog',d=>d.accept())
await Promise.all([p.waitForEvent('load'),a('apply')])
assert.equal(await p.evaluate(()=>JSON.parse(localStorage.saharAI29).draftTest),42)
assert(!requests.some(x=>x.startsWith('PUT')))
if(width===1440){
 duration=1
 await c('[aria-label="Server sinxronizatsiyasi"]');await login()
 await p.locator('[data-session]').waitFor({state:'hidden'})
 assert.match(await panel.innerText(),/Sessiya tugadi/)
}
assert.deepEqual(errors,[])
console.log(width,'OK')
await p.close()
}}finally{await b.close()}
})()
