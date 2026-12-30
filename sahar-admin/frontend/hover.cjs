const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),{pathToFileURL}=require('node:url')
;(async()=>{
 const b=await chromium.launch({executablePath:await (await import('@sparticuz/chromium')).default.executablePath(),args:['--no-sandbox']})
 try{
 for(const width of [1440,1024,390]){
 const p=await b.newPage({viewport:{width,height:900},hasTouch:width===390})
 p.setDefaultTimeout(4600)
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 await p.goto(pathToFileURL(__dirname+'/../src/main/resources/static/index.html').href)
 const wait=ms=>p.waitForTimeout(ms),c=s=>p.locator(s).first().click()
 const state=()=>p.evaluate(()=>document.documentElement.dataset.nav69)
 const away=async()=>{await p.mouse.move(width-50,220);await wait(1100);assert.equal(await state(),'closed')}
 await wait(500)
 if(width===390){
  await p.locator('.hamb').tap();await wait(550)
  assert.equal(await state(),'open');await p.locator('.closeNav').tap();await wait(550)
 }
 for(const [x,y] of [[24,200],[18,28],[2,895],[23,520]]){
  await p.mouse.move(x,y);await wait(760)
  assert.equal(await state(),'open',width+' '+x+' '+y)
  assert(await p.locator('.mini61 .rail').isVisible())
  await away()
 }
 await p.mouse.move(25,200);await wait(350);assert.equal(await state(),'closed')
 await p.evaluate(()=>document.body.dispatchEvent(new MouseEvent('mousemove',{bubbles:true,clientX:21,clientY:155})))
 await wait(600);assert.equal(await state(),'open')
 await c('.groupTitle[title="Yetkazib berish"]');await wait(580)
 assert.equal(await p.locator('.item64').count(),4)
 await c('#sahar64-panel [data-entry$="-couriers"]');await wait(670)
 assert.match(await p.locator('main header h1').innerText(),/Kuryer/)
 await c('.hamb');await wait(680);await c('.railFoot .red')
 await p.frameLocator('.pos iframe').locator('#search').waitFor()
 await wait(720);await p.mouse.move(20,230);await wait(700)
 assert.equal(await state(),'open','POS hover '+width)
 await c('.rail [data-entry="0-dashboard"]');await wait(630)
 assert.equal(await p.locator('.pos').count(),0)
 assert.deepEqual(errors,[]);console.log(width,'OK')
 await p.close()
 }
 }finally{await b.close()}
})()
