const {chromium}=require('playwright-core'),assert=require('node:assert/strict')
;(async()=>{
const b=await chromium.launch({executablePath:await(await import('@sparticuz/chromium')).default.executablePath(),args:['--no-sandbox']})
try{
const p=await b.newPage({viewport:{width:390,height:780},deviceScaleFactor:1.5})
p.setDefaultTimeout(8000)
await p.goto(require('node:url').pathToFileURL(__dirname+'/../Sahar-Kassa-9.3.2.html').href)
await p.click('.go931')
const f=p.frameLocator('.pos iframe'),l=s=>f.locator(s).first()
await l('#search').waitFor()
const frame=await (await p.locator('.pos iframe').elementHandle()).contentFrame()
await frame.evaluate(()=>{const run=()=>{for(let a of document.getAnimations()){if(a instanceof CSSAnimation&&a.playState==='running'){a.pause();a.currentTime=0}}};new MutationObserver(run).observe(document.body,{subtree:true,childList:true,attributes:true})})
let n=0
const fs=require('node:fs')
async function hold(frames,anim=0){
 let data
 for(let i=0;i<frames;i++){
 if(i===0||i<=anim){
 await frame.evaluate(t=>document.getAnimations().forEach(a=>{if(a instanceof CSSAnimation){a.pause();a.currentTime=t}}),anim?i*1000/24:600)
 data=await p.screenshot({caret:'hide'})
 }
 fs.writeFileSync('/tmp/film932/'+String(n++).padStart(3,'0')+'.png',data)
 }
}
await hold(32);await l('.available932').click();await hold(22)
await l('.phone').click();await hold(36,9);await l('footer .primary').click();await hold(36,10)
await f.getByText('Karta',{exact:true}).first().click();await hold(20)
await f.getByText('To‘lovni tasdiqlash').click();await l('.sheet').waitFor();await hold(40,10)
}finally{await b.close()}})()
