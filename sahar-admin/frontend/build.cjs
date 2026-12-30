const fs=require('fs'),read=p=>fs.readFileSync(p,'utf8')
const path='../src/main/resources/static/index.html'
let s=read(path)
function rep(a,b){if(s.split(a).length!==2)throw Error(a);s=s.replace(a,()=>b)}
const code=require('esbuild').buildSync({entryPoints:['Finance917.jsx'],bundle:true,minify:true,write:false}).outputFiles[0].text
const mark='<!--finance917-->'
const bundle=mark+'<style>'+read('finance.css')+'</style><script>'+code+'</script>'+mark
if(s.includes(mark)){let parts=s.split(mark);if(parts.length!==3)throw Error('markers');s=parts[0]+bundle+parts[2]}
else{
rep('<body><div id=root>',bundle+'<body><div id=root>')
rep('e.default.createElement("div",{className:"pair21"},T,H)','e.default.createElement(Finance917.Profit,{React:e.default,rows:N,s:a,prev:t}),e.default.createElement("div",{className:"pair21"},T,H)')
rep('Mahalliy POS · Moliya 8.0','Mahalliy POS · Moliya')
rep('[Sa,ya]=(0,e.useState)("Bugun"),U=vl','[kind917,setKind917]=(0,e.useState)(""),[Sa,ya]=(0,e.useState)("Bugun"),U=vl')
rep('function da(z){ka(),f(z),V("")','function da(z){setKind917(""),ka(),f(z),V("")')
rep('I(+z.target.value),la("")','I(+z.target.value),V(""),setKind917(""),la("")')
rep('].filter(z=>za([z.no,z.ref,z.why,z.kind,z.operator]','].filter(z=>(m!==3||!kind917||z.kind===kind917)&&za([z.no,z.ref,z.why,z.kind,z.operator]')
rep('Lt.map(z=>e.default.createElement("details",{key:z.no}', 'e.default.createElement(Finance917.Journal,{React:e.default,rows:Lt,site:ca[d],kind:kind917,change:setKind917,clear:()=>{setKind917("");V("")}}),Lt.map(z=>e.default.createElement("details",{key:z.no}')
rep('if(!Number.isSafeInteger(+O)||+O<1||+O>1e12)','if(!Finance917.valid(O)||+O<1)')
const start=s.indexOf('e.default.createElement("label",null,"Naqd pulni sanash"'),end=s.indexOf('),e.default.createElement("button",{className:"link",onClick:()=>o("cash_history",d)}',start)
if(start<0||end-start>350||end<start)throw Error('count')
rep(s.slice(start,end),'e.default.createElement(Finance917.Count,{key:[d,m,na,j].join("-"),React:e.default,value:G,set:oa,expected:j})')
rep('"Bugungi POS tushumi"),Ft.map','Sa==="Bugun"?"Bugungi POS tushumi":"POS tushumi · Barcha kunlar"),Ft.map')
rep('Ba(ma.filter(ha=>ha.date===Ta()),ha=>ha.pays[z]||0)-Ba(v.filter(ha=>ha.kind==="Qaytarish"&&!ha.online&&ha.b===d&&ha.date===Ta()),ha=>ha.paid[z]||0)','Ba(ma.filter(ha=>Sa!=="Bugun"||ha.date===Ta()),ha=>ha.pays[z]||0)-Ba(Ea.filter(ha=>!ha.online),ha=>ha.paid[z]||0)')
rep('T===$&&e.default.createElement("div",{className:"tmDetail"}','j.end&&!!j.diff&&e.default.createElement("strong",{className:"gap917"},j.diff<0?"Kamomad · ":"Ortiqcha · ",Z(Math.abs(j.diff))),T===$&&e.default.createElement("div",{className:"tmDetail"}')
}
if(s.includes("if(innerWidth<1024){cancelHover();return}")){
 rep("if(innerWidth>=1024&&(!mouse||html.dataset.touch69!=='no'))","if(!mouse||html.dataset.touch69!=='no')")
 rep("if(innerWidth<1024){cancelHover();return}","")
}
fs.writeFileSync(path,s)
