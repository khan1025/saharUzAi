const tz={timeZone:'Asia/Tashkent'}
const day=t=>new Date(t).toLocaleDateString('sv-SE',tz)
const stamp=t=>new Date(t).toLocaleString('ru-RU',tz)
const sum=(list,key)=>list.reduce((n,x)=>n+(x[key]||0),0)
function totals(sales,ops){
 const returns=ops.filter(x=>x.kind==='Qaytarish')
 const gross=sum(sales,'total'),cash=sum(sales,'cash'),refund=sum(returns,'amount'),cashBack=-sum(returns,'delta')
 const timed=sales.filter(x=>Number.isFinite(x.checkout927)&&x.checkout927>0)
 const moves=ops.filter(x=>x.kind!=='Qaytarish')
 return {gross,cash,refund,cashBack,net:gross-refund,cashNet:cash-cashBack,otherNet:gross-cash-refund+cashBack,
  moves:sum(moves,'delta'),incoming:sum(moves.filter(x=>x.delta>0),'delta'),outgoing:-sum(moves.filter(x=>x.delta<0),'delta'),
  count:sales.length,returns:returns.length,seconds:timed.length?Math.round(sum(timed,'checkout927')/timed.length/100)/10:null,
  timed:timed.length,avg:sales.length?Math.round(gross/sales.length):0}
}
function seal(s,num){
 const stats=totals(s.sales,s.ops||[])
 const expected=s.opening+stats.cashNet+stats.moves
 return {...stats,num,expected,opening:s.opening,counted:s.counted,diff:s.counted-expected,reason:s.reason,
  start:s.start,end:s.end,worker:s.worker,site:s.site,login:s.closedBy925,cleared:(s.clears927||[]).length}
}
function daily(team,id,date,ops=[]){
 const rows=[],events=[],closed=[]
 const byNo=new Map(ops.map(x=>[x.no,x]))
 team.shifts.forEach((s,i)=>{
  if(id!==''&&s.id!==Number(id))return
  const who=s.worker||team.staff[s.id]?.name
  const sales=s.sales.filter(x=>day(x.time)===date)
  const operations=(s.ops||[]).map(o=>({...byNo.get(o.no),...o})).filter(o=>o.at927?day(o.at927)===date:o.date===date)
  const clears=(s.clears927||[]).filter(o=>day(o.time)===date)
  if(s.end&&day(s.end)===date)closed.push(s.z927||seal(s,i+1))
  for(const o of operations.filter(o=>o.kind==='Qaytarish'))events.push({who,num:i+1,kind:o.kind,ref:o.ref,amount:o.amount,why:o.why,t:o.t})
  for(const o of clears)events.push({who,num:i+1,kind:'Savat tozalandi',amount:o.amount,why:o.why,t:stamp(o.time)})
  if(sales.length||operations.length||clears.length)rows.push({who,id:s.id,sales,operations,clears})
 })
 const grouped=[...new Set(rows.map(r=>r.id))].map(key=>{
  const records=rows.filter(r=>r.id===key)
  return {who:records.at(-1).who,id:key,...totals(records.flatMap(r=>r.sales),records.flatMap(r=>r.operations)),clears:records.flatMap(r=>r.clears).length}
 })
 return {stats:totals(rows.flatMap(r=>r.sales),rows.flatMap(r=>r.operations)),grouped,events,closed:closed.reverse()}
}
module.exports={day,stamp,totals,seal,daily}
