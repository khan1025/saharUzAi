const {date}=require('./planning.cjs')
const num=x=>Number.isSafeInteger(x)&&x>=0
function report(accounts,today){
 const now=date(today)
 const {vendors,bills,payments}=accounts
 const totals=bills.map(()=>0),issues=[],latest=new Map(),debts=[]
 for(const p of payments){
  if(!bills[p.id]||!num(p.value))issues.push('To‘lov hujjatini tekshiring')
  else totals[p.id]+=p.value
 }
 bills.forEach((b,id)=>{
  if(!vendors[b.v]||!num(b.total)||!num(b.paid)||b.paid>b.total||!Number.isFinite(date(b.date))||date(b.date)>now){issues.push(b.no+' · hujjatni tekshiring');return}
  const mismatch=totals[id]!==b.paid
  if(mismatch)issues.push(b.no+' · jurnal va to‘langan summa mos emas')
  const left=b.total-b.paid,days=(date(b.due)-now)/86400000
  if(left)debts.push({...b,id,left,days,mismatch,bucket:!Number.isFinite(days)?'Sanasiz':days<0?'Kechikkan':days===0?'Bugun':days<=7?'1–7 kun':'Keyinroq'})
  const grouped=new Map()
  for(const p of b.parts||[]){
   if(!num(p.qty)||!p.qty||!num(p.cost)||!num(p.qty*p.cost)){issues.push(b.no+' · narx yoki miqdor xato');continue}
   const item=grouped.get(p.i)||{qty:0,value:0}
   item.qty+=p.qty;item.value+=p.qty*p.cost;grouped.set(p.i,item)
  }
  for(const [i,x] of grouped){
   if(!latest.has(i))latest.set(i,new Map())
   const offers=latest.get(i),prev=offers.get(b.v)
   if(!prev||prev.date<=b.date)offers.set(b.v,{v:b.v,name:vendors[b.v].name,no:b.no,date:b.date,cost:x.value/x.qty,age:(now-date(b.date))/86400000})
  }
 })
 const rates=vendors.map((v,i)=>({name:v.name,i,scores:[],priceCount:0}))
 const prices=new Map()
 for(const [i,map] of latest){
  const offers=[...map.values()].sort((a,b)=>a.cost-b.cost)
  prices.set(i,offers)
  const fresh=offers.filter(o=>o.age<=90&&o.cost>0)
  for(const o of fresh){
   rates[o.v].priceCount++
   if(fresh.length>1)rates[o.v].scores.push(100*fresh[0].cost/o.cost)
  }
 }
 for(const r of rates)r.score=r.scores.length?r.scores.reduce((a,b)=>a+b,0)/r.scores.length:null
 return {debts:debts.sort((a,b)=>a.due?.localeCompare(b.due)||a.id-b.id),issues,prices,rates:rates.sort((a,b)=>(b.score??-1)-(a.score??-1))}
}
function quote(prices,item,qty,v){
 const offers=(prices.get(item)||[]).filter(x=>x.age<=90&&x.cost>0)
 const choice=v==null?offers[0]:offers.find(x=>x.v===v)
 if(!choice||!num(qty)||qty<1||!num(Math.round(qty*choice.cost)))return null
 return {...choice,i:item,qty,sum:Math.round(qty*choice.cost)}
}
module.exports={report,quote}
