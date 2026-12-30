function classify(products,data,days){
 const sorted=[...products].sort((a,b)=>b.v-a.v||a.i-b.i)
 const total=sorted.reduce((s,p)=>s+Math.max(0,p.v),0)
 let prior=0,last=null,abc='—'
 return sorted.map(p=>{
  if(last!==p.v)abc=p.v<=0?'—':prior<total*.8?'A':prior<total*.95?'B':'C'
  last=p.v
  prior+=Math.max(0,p.v)
  const daily=data.map(d=>Math.max(0,d.units[p.i]||0))
  const avg=daily.reduce((s,x)=>s+x,0)/daily.length
  const cv=days>=7&&days===daily.length&&avg>0?Math.sqrt(daily.reduce((s,x)=>s+(x-avg)**2,0)/daily.length)/avg:null
  const xyz=cv===null?'—':cv<=.25?'X':cv<=.5?'Y':'Z'
  const advice=p.profit<0?'Tannarx va chegirmani tekshiring':p.v<=0?'Sotuv va qaytimni tekshiring':xyz==='—'?'Ko‘proq kun tanlang':abc==='A'&&xyz==='X'?'Zaxirani muntazam to‘ldiring':xyz==='Z'?'Kichik partiyalarda oling':abc==='C'?'Ortiqcha zaxirani tekshiring':'Haftalik talabni kuzating'
  return {...p,abc,xyz,cv,share:total?100*Math.max(0,p.v)/total:0,advice}
 })
}
function forecast(history,branch){
 const weeks=Array.from({length:4},()=>({sales:0,qty:{},days:new Set()}))
 for(const r of history){
  if((branch>=0&&r.b!==branch)||!Number.isInteger(r.d)||r.d<1||r.d>28)continue
  const w=weeks[Math.floor((r.d-1)/7)]
  if(!r.refund)w.days.add(r.d)
  w.sales+=r.total
  for(const [id,n] of Object.entries(r.q))w.qty[id]=(w.qty[id]||0)+n
 }
 if(weeks.some(w=>w.days.size<7))return null
 const weighted=f=>Math.max(0,Math.round(weeks.reduce((n,w,i)=>n+f(w)*(4-i),0)/10))
 return {sales:weighted(w=>w.sales),qty:i=>weighted(w=>w.qty[i]||0)}
}
module.exports={classify,forecast}
