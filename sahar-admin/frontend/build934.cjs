const fs=require('fs'),path='../src/main/resources/static/index.html'
let s=fs.readFileSync(path,'utf8')
if(!s.includes('Cashier925.Shift,')){
 const start=s.indexOf('h===2&&e.default.createElement(Cashier925.Counter,')
 const end=s.indexOf('h===0||h===4?',start)
 const from=s.lastIndexOf('e.default.createElement(e.default.Fragment,null,e.default.createElement("h2",null,',s.indexOf('I.close?"Smenani yopish"',end))
 const to=s.indexOf(',e.default.createElement("div",{className:"row"},e.default.createElement("button",{type:"button",onClick:()=>w(h)}',from)
 if(start<0||end<start||from<end||to<from||to-from>2000)throw Error([start,end,from,to])
 s=s.slice(0,start)+s.slice(end,from)+'e.default.createElement(e.default.Fragment,null,e.default.createElement(Cashier925.Shift,{React:e.default,edit:I,update:M,team:t,sites:ca,list:V,calc:pi,err:g,clear:S}),!Cashier925.demo&&e.default.createElement(Cashier925.Fields,{React:e.default}))'+s.slice(to)
 s=s.replace('g&&e.default.createElement("div",{role:"alert",className:"werr"},g),H&&','g&&!(I&&h===2)&&e.default.createElement("div",{role:"alert",className:"werr"},g),H&&')
 s=s.replace('className:"card",onSubmit:h===2?ev=>Cashier925.submit','className:h===2?"card hand934":"card",onSubmit:h===2?ev=>Cashier925.submit')
 fs.writeFileSync(path,s)
}
s=s.replace('H&&e.default.createElement("b",{role:"status"},H),I?e.default.createElement("form",{className:h===2?','H&&!(I&&h===2)&&e.default.createElement("b",{role:"status"},H),I?e.default.createElement("form",{className:h===2?')
fs.writeFileSync(path,s)
require('./build933.cjs')
const launch=`<script>window.addEventListener('load',()=>{
 let steps=0
 const timer=setInterval(()=>{
 const q=s=>document.querySelector(s)
 if(++steps>50||q('.hand934'))return clearInterval(timer)
 if(q('.closeShift')){q('.closeShift').click();clearInterval(timer)}
 else if(q('.openShift'))clearInterval(timer)
 else if(!q('html[data-nav69=open]'))q('.hamb')?.click()
 else (q('.mini61 .collapse61')||q('.expandAll61[aria-pressed=false]')||q('[data-entry$="-cashiers"]'))?.click()
 },150)
})</script>`
fs.writeFileSync('../Sahar-Smena-9.3.7.html',fs.readFileSync(path,'utf8').replace('<body><div id=root>',launch+'<body><div id=root>'))
