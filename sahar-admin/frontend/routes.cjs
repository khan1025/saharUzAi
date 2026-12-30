const active=x=>x.way==='Yetkazish'&&x.stage<4
const due=x=>x.time+60000*(x.minutes||45)
function point(input){
 const parts=String(input).trim().split(/[,;\s]+/)
 if(parts.length!==2||!parts.every(x=>/^[+-]?\d+(\.\d+)?$/.test(x)))return null
 const [lat,lon]=parts.map(Number)
 return Math.abs(lat)<=90&&Math.abs(lon)<=180?[lat,lon]:null
}
function km(a,b){
 const rad=Math.PI/180
 const h=Math.sin((b[0]-a[0])*rad/2)**2+Math.cos(a[0]*rad)*Math.cos(b[0]*rad)*Math.sin((b[1]-a[1])*rad/2)**2
 return 12742*Math.asin(Math.sqrt(Math.min(1,h)))
}
function suggest(order,records,fleet){
 const drivers=fleet.team.filter(d=>d.active).map(d=>{
  const jobs=records.filter(r=>active(r)&&r.runner===d.name)
  const same=jobs.some(r=>r.b===order.b&&r.area===order.area)
  const away=jobs.some(r=>r.stage===3&&r.b!==order.b)
  return {...d,load:jobs.length,same,rank:jobs.length+(away?3:0)-(same?1.25:0)}
 }).filter(d=>d.load<fleet.cap)
 return drivers.sort((a,b)=>a.rank-b.rank||a.load-b.load)[0]
}
function route(records,origin,now){
 const base=records.filter(active).sort((a,b)=>due(a)-due(b)||a.i-b.i)
 if(!base.length||!origin||!base.every(x=>point(x.geo920)))return {stops:base}
 function assess(list){
  let prev=origin,total=0,t=now,late=0,delay=0
  for(const x of list){
   const next=point(x.geo920),length=km(prev,next)
   total+=length;t+=length*180000
   if(t>due(x)){late++;delay+=Math.ceil((t-due(x))/60000)}
   t+=180000;prev=next
  }
  return {stops:list,total,late,delay}
 }
 const better=(a,b)=>a.late<b.late||a.late===b.late&&(a.delay<b.delay||a.delay===b.delay&&a.total<b.total-1e-6)
 let best=assess(base)
 for(let pass=0;pass<base.length;pass++){
  const current=best
  for(let i=0;i<base.length;i++)for(let j=i+1;j<base.length;j++){
   const list=current.stops.slice()
   list.splice(i,j-i+1,...list.slice(i,j+1).reverse())
   const candidate=assess(list)
   if(better(candidate,best))best=candidate
  }
  if(best===current)break
 }
 return best
}
module.exports={active,due,point,suggest,route,km}
