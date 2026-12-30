const {chromium}=require('playwright-core'),assert=require('node:assert/strict')
;(async()=>{
const browser=await chromium.launch({executablePath:await(await import('@sparticuz/chromium')).default.executablePath(),args:['--no-sandbox']})
try{for(const width of [1440,390,320,820]){
 const p=await browser.newPage({viewport:{width,height:910},reducedMotion:'reduce'})
 p.setDefaultTimeout(9000)
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 await p.goto(require('node:url').pathToFileURL(__dirname+'/../src/main/resources/static/index.html').href)
 const c=s=>p.locator(s).first().click()
 if(!await p.locator('html[data-nav69=open]').count())await c('.hamb');await c('.groupTitle[title="Jamoa"]');await c('#sahar64-panel.open [data-entry$="-pos_employees"]')
 await p.locator('.firms>.tabs').getByText('Kassalar markazi',{exact:true}).click()
 await p.locator('.monitor928 article').first().waitFor()
 assert.equal(await p.locator('.monitor928 article').count(),3)
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
 assert.deepEqual(errors,[]);console.log(width,'OK');await p.close()
}}finally{await browser.close()}})()
