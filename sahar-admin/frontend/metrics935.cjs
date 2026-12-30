const {totals,day}=require('./close927.cjs')
function scope(team,period,branch,now){
 const from=period?day(now-(period-1)*86400000):''
 return team.shifts.map((s,i)=>({...s,num:i+1})).filter(s=>(branch===''||s.b===+branch)&&(!period||day(s.start)>=from&&s.start<=now)).reverse()
}
function metrics(rows,now){
 const amount=totals(rows.flatMap(s=>s.sales),rows.flatMap(s=>s.ops||[]))
 let ms=0,short=0,extra=0,active=0
 for(const s of rows){
  ms+=Math.max(0,(s.end??now)-s.start)
  if(!s.end)active++
  for(const d of [s.handover925?.diff,s.end?s.diff:null]){
   if(d<0)short-=d
   if(d>0)extra+=d
  }
 }
 return {...amount,ms,short,extra,active,hour:ms>=60000?Math.round(amount.net*3600000/ms):null}
}
function leaders(rows,staff,now,key){
 const groups=new Map()
 for(const s of rows){
  if(!groups.has(s.id))groups.set(s.id,[])
  groups.get(s.id).push(s)
 }
 return Array.from(groups,([id,a])=>({id,name:staff[id]?.name||a[0].worker,...metrics(a,now)})).sort((a,b)=>b[key]-a[key]||a.id-b.id)
}
module.exports={scope,metrics,leaders}
