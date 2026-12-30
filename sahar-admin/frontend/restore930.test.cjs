const {chromium}=require('playwright-core'),assert=require('node:assert/strict')
;(async()=>{
const b=await chromium.launch({executablePath:await(await import('@sparticuz/chromium')).default.executablePath(),args:['--no-sandbox']})
try{for(const width of [1440,390,320,820]){
const p=await b.newPage({viewport:{width,height:910},reducedMotion:'reduce'})
p.setDefaultTimeout(6000)
const errors=[],requests=[]
p.on('pageerror',e=>errors.push(e.message))
await p.route('http://localhost:8080/**',route=>{
 const path=new URL(route.request().url()).pathname
 if(path==='/')return route.fulfill({path:__dirname+'/../src/main/resources/static/index.html',contentType:'text/html'})
 if(path==='/api/auth/login')return route.fulfill({json:{access_token:'test',role:'ADMIN',expires_in:900}})
 if(path==='/api/v1/snapshot')return route.fulfill({json:{revision:2,data:JSON.stringify({SaharCatalog30:{revision:1}})}})
 return route.abort()
})
await p.goto('http://localhost:8080/')
const a=name=>p.locator('[data-a='+name+']').click()
await p.locator('[aria-label="Server sinxronizatsiyasi"]').click()
await p.fill('.sync924 input[type=password]','test')
await a('login');await p.locator('[data-session]').waitFor()
await p.evaluate(()=>localStorage.SaharCatalog30=JSON.stringify({revision:3,w:{receipts:[{uuid926:'unsent'}]}}))
await a('restore');await p.locator('[data-a=before]').waitFor()
await Promise.all([p.waitForEvent('download'),a('before')]);await a('apply')
await p.locator('.sync924 [role=status]').filter({hasText:'Server tasdiqlamagan cheklar'}).waitFor()
assert.equal(await p.evaluate(()=>JSON.parse(localStorage.SaharCatalog30).revision),3)
assert.deepEqual(errors,[]);console.log(width,'OK');await p.close()
}}finally{await b.close()}})()
