const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright-core')
;(async()=>{
const browser=await chromium.launch({executablePath:await (await import('@sparticuz/chromium')).default.executablePath(),args:['--no-sandbox']})
try{
const report=[]
for(const width of [1366,390,820]){
const page=await browser.newPage({viewport:{width,height:900},hasTouch:width===390}),errors=[]
page.on('pageerror',e=>errors.push(e.message))
page.setDefaultTimeout(15000)
await page.goto(require('node:url').pathToFileURL(__dirname+'/../src/main/resources/static/index.html').href)
await page.emulateMedia({reducedMotion:'reduce'})
const select=s=>page.locator(s).first()
const open=async()=>{if(!await page.locator('html[data-nav69=open]').count())await select('.hamb').click()}
await open()

const links=await page.locator('[data-entry]').evaluateAll(nodes=>nodes.map(x=>({key:x.dataset.entry,title:x.querySelector('span').textContent,group:x.closest('section')?.querySelector('.groupTitle').title||''})))
assert.equal(links.length,59)
assert.equal(new Set(links.map(x=>x.key)).size,59)
for(const link of links){
 await open()
 const button=select('[data-entry="'+link.key+'"]')
 if(link.group){
   await page.locator('.groupTitle[title="'+link.group+'"]').click()
   await page.locator('#sahar64-panel.open [data-entry="'+link.key+'"]').click()
 }else await button.click()
 if(link.key.endsWith('sahar_ai')){
   await page.locator('.chat61 button[title]').first().click()
 }
 if(link.key.endsWith('pos_workstation')){
 await page.frameLocator('.pos iframe').locator('#search').waitFor()
 await select('.pos>.row button:not(.nav69-pos)').click()
 }else{
 await page.waitForFunction(title=>document.querySelector('main header h1')?.innerText.trim()===title,link.title)
 assert.equal(await button.getAttribute('aria-current'),'page')
 const body=await select('main').innerText()
 assert.ok(body.trim().length>link.title.length+20,link.key)
 assert.doesNotMatch(body,/\b(NaN|undefined|Infinity)\b/,link.key)
 }
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),link.key)
 assert.deepEqual(errors,[])
 report.push({...link,width})
 console.log(JSON.stringify({...link,width}))
}
await page.close()
}
assert.equal(report.length,177)
}finally{await browser.close()}
})()
