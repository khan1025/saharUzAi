const fs=require('fs'),path='../src/main/resources/static/index.html'
let s=fs.readFileSync(path,'utf8')
const mark='/*pay933*/'
const css=mark+fs.readFileSync('pay933.css','utf8').replaceAll('\n',' ')+mark
function rep(a,b){
 const esc=x=>JSON.stringify(x).slice(1,-1).replaceAll('<','\\u003c')
 if(s.split(esc(a)).length!==2)throw Error(a)
 s=s.replace(esc(a),()=>esc(b))
}
if(!s.includes(mark)){
 const pos=s.indexOf('\\u003c/style>',s.indexOf('window.poshtml='))
 if(pos<0)throw Error('POS missing')
 s=s.slice(0,pos)+css+s.slice(pos)
 rep('className:C===L?"active":"",key:C','className:C===L?"active":"","aria-pressed":C===L,key:C')
 rep('className:"cash",inputMode:"numeric",placeholder:"0",value:s?fa(s):""','className:"cash","aria-label":"Naqd summa",inputMode:"numeric",placeholder:"0",value:s?fa(s):""')
 rep('onChange:C=>h(Zs(C.target.value))','onChange:C=>h(Math.min(1e12,Math.max(0,Zs(C.target.value)||0)))')
 rep('key:C,onClick:()=>h(C)},fa(C)','key:C,className:s===C?"tick933":"","aria-pressed":s===C,onClick:()=>h(C)},fa(C)')
 rep('L==="Naqd"&&i.default.createElement("button",{onClick:()=>h($)},"Aniq")','L==="Naqd"?i.default.createElement("button",{onClick:()=>h($)},"Aniq"):i.default.createElement("button",{disabled:$<2,onClick:()=>h(Math.floor($/2)),title:"Teng bo‘lish"},"50/50")')
 rep('className:"row"},i.default.createElement("b",null,L==="Aralash"?"Karta":s>=$?', 'className:"row split933 "+(tr?"":"warn933"),role:"status","aria-live":"polite"},i.default.createElement("b",null,L==="Aralash"?(s>=$?"Naqd qism jamidan kam bo‘lsin":s===0?"Naqd qismini kiriting":"Karta") :s>=$?')
 rep('i.default.createElement("b",null,fa(L==="Aralash"?Math.max(0,$-s):Math.abs(s-$))','(L!=="Aralash"||tr)&&i.default.createElement("b",null,fa(L==="Aralash"?Math.max(0,$-s):Math.abs(s-$))')
 rep('i.default.createElement("span",null,window.crm.terminal)),i.default.createElement("div",{className:"rpair rhead"}','i.default.createElement("span",null,window.crm.terminal)),a.stamp925?.branch&&i.default.createElement("div",{className:"rpair"},i.default.createElement("span",null,"Filial"),i.default.createElement("b",null,a.stamp925.branch)),i.default.createElement("div",{className:"rpair rhead"}')
 rep('className:"rbuttons"},i.default.createElement("button",{className:"secondary",onClick:()=>window.print()}',`className:"rbuttons"},i.default.createElement("button",{className:"secondary",onClick:()=>{const el=document.querySelector(".receiptShade .paper");if(!el)return;const link=document.createElement("a");link.href=URL.createObjectURL(new Blob([el.innerText],{type:"text/plain;charset=utf-8"}));link.download="Sahar-"+(a.stamp925?.ref||"namuna").replace(/[^a-zA-Z0-9-]+/g,"-")+".txt";link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000)}}, "Chekni saqlash"),i.default.createElement("button",{className:"secondary",onClick:()=>window.print()}`)
 if(s.split('stamp925:{name:It.cashier').length!==2)throw Error('branch')
 s=s.replace('stamp925:{name:It.cashier','stamp925:{branch:ca[Ia],name:It.cashier')
}else{
 const a=s.split(mark);if(a.length!==3)throw Error('css')
 s=a[0]+css+a[2]
}
s=s.replace('X&&e.default.createElement("div",{className:"toast"},X)','X&&!(d&&String(X).includes("Kassa savdosi"))&&e.default.createElement("div",{className:"toast"},X)')
fs.writeFileSync(path,s)
require('./build931.cjs')
