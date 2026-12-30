const {chromium}=require('playwright-core')
;(async()=>{
const b=await chromium.launch({executablePath:await(await import('@sparticuz/chromium')).default.executablePath(),args:['--no-sandbox']})
try{
const p=await b.newPage({viewport:{width:390,height:740},deviceScaleFactor:2,hasTouch:true})
await p.route('http://localhost:8080/**',r=>new URL(r.request().url()).pathname==='/'?r.fulfill({path:__dirname+'/../src/main/resources/static/index.html',contentType:'text/html'}):r.abort())
await p.goto('http://localhost:8080/')
await p.evaluate(()=>document.querySelector('.railFoot .red').click())
await p.locator('.form931').waitFor()
await p.waitForTimeout(1800)
await p.screenshot({path:'/mnt/data/Sahar-Kassa-9.3.1.png'})
await p.evaluate(()=>{window.anims=[...document.querySelector('.stage931').getAnimations({subtree:true})];for(const a of window.anims)a.pause()})
for(let i=0;i<96;i++){
if(i===45)await p.focus('#login931')
if(i===58)await p.fill('#login931','xumoyun')
if(i===67)await p.fill('#pass931','sinov123')
if(i===81)await p.click('.eye931')
await p.evaluate(t=>window.anims.forEach(a=>a.currentTime=t),i*1000/24)
await p.screenshot({path:'/tmp/vid931/'+String(i).padStart(3,'0')+'.png',caret:'hide'})
}
}finally{await b.close()}})()
