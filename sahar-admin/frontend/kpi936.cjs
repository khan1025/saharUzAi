const {totals}=require('./close927.cjs')
function evaluate(shifts,staff,rate){
 const groups=new Map(),alerts=[]
 for(const s of shifts){
  const name=s.worker||staff[s.id]?.name||'Kassir №'+s.id
  const t=totals(s.sales,s.ops||[])
  function signal(kind,value,note){
   alerts.push({key:JSON.stringify([s.id,s.b,s.start,s.num,kind,value,note]),name,kind,value,note,s})
  }
  if(s.handover925?.diff)signal('Qabuldagi farq',s.handover925.diff,s.handover925.reason)
  if(s.end&&s.diff)signal('Yopilishdagi farq',s.diff,s.reason)
  if(t.returns)signal('Qaytarish',t.refund,t.returns+' ta · Asl chek va sababni tekshiring.')
  if(s.clears927?.length>=3)signal('Savat tozalandi',null,s.clears927.length+' marta · Sabablarini tekshiring.')
  if(!groups.has(s.id))groups.set(s.id,{id:s.id,name,goal:0,gross:0,award:0,open:0,unplanned:0,lines:[]})
  const r=groups.get(s.id)
  if(!s.end){r.open++;continue}
  if(!s.plan||!(s.goal>0)){r.unplanned++;continue}
  const goal=Number(s.goal),award=Math.round(Math.max(0,t.gross-goal)*rate/100)
  r.goal+=goal;r.gross+=t.gross;r.award+=award
  r.lines.push({num:s.num,start:s.start,goal,gross:t.gross,award})
 }
 const rows=[...groups.values()].sort((a,b)=>b.award-a.award||a.id-b.id)
 return {rows,alerts,total:rows.reduce((n,r)=>n+r.award,0)}
}
module.exports={evaluate}
