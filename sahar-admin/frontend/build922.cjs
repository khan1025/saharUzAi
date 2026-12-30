const fs=require('fs'),read=p=>fs.readFileSync(p,'utf8')
const path='../src/main/resources/static/index.html'
let s=read(path)
function rep(a,b){if(s.split(a).length!==2)throw Error(a);s=s.replace(a,()=>b)}
const code=require('esbuild').buildSync({entryPoints:['Supplier922.jsx'],bundle:true,minify:true,write:false}).outputFiles[0].text
const mark='<!--supplier922-->'
const bundle=mark+'<style>'+read('supplier.css')+'</style><script>'+code+'</script>'+mark
if(s.includes(mark)){let parts=s.split(mark);if(parts.length!==3)throw Error('markers');s=parts[0]+bundle+parts[2]}
else{
rep('<body><div id=root>',bundle+'<body><div id=root>')
rep('"Hisob-kitob","Narxlar"].map((R,Q)','"Hisob-kitob","Narxlar","Xarid rejasi"].map((R,Q)')
rep('key:R,onClick:()=>V(Q)},R))),f?e.default.createElement("form",{className:"card",onSubmit:Sa}', 'key:R,onClick:()=>V(Q)},R))),!f&&[0,1,5].includes(y)&&e.default.createElement(Supplier922.Panel,{React:e.default,w:t,goods:qa,sites:ca,today:Ta(),save:i,pay:G,view:V,tab:y}),f?e.default.createElement("form",{className:"card",onSubmit:Sa}')
rep('aa.parts.some(ga=>ga.i===T)),Y=sa.at(-1)','aa.parts.some(ga=>ga.i===T)).sort((a,b)=>a.date.localeCompare(b.date)||a.id-b.id),Y=sa.at(-1)')
rep('if(!A||!Number.isSafeInteger(+g)||+g<1||+g>Fe(A))','if(A&&Ba(s.filter(entry=>entry.id===I),entry=>entry.value)!==A.paid)return P("To‘lovlar jurnalini tekshiring. Qoldiq mos emas.");if(!A||!Number.isSafeInteger(+g)||+g<1||+g>Fe(A))')
rep('function V(R,Q=h,sa=""){p(R),C(Q)','function V(R,Q=h,sa=""){if(R===2&&(!A||Fe(A)<=0))M(u[0]?.id);p(R),C(Q)')
rep('function ya(){let R={...l,bills:o.map','function ya(){if(!A||!Number.isSafeInteger(+g)||+g<1||+g>Fe(A)||Ba(s.filter(entry=>entry.id===I),entry=>entry.value)!==A.paid){O(!1);return P("Qoldiqni tekshiring.")}let R={...l,bills:o.map')
}
fs.writeFileSync(path,s)
