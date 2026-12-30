function offers(session,crm,goods,now=Date.now()){
 const result=(crm.offers||[]).filter(x=>!x.ownerCampaign)
 if(!session||session.leaseUntil<=now||session.until<=now||session.b!==crm.branch)return result
 const clock=new Date(now+18000000).toISOString(),date=clock.slice(0,10),time=clock.slice(11,16)
 if(time<'08:00'||time>='20:00')return result
 for(const c of session.campaigns||[]){
  const g=goods[c.item],lots=crm.lots[c.item]?.filter(l=>l.qty>0)||[]
  if(!Number.isSafeInteger(c.remaining)||c.remaining<c.base_price-c.promo_price||c.day!==date||c.site!==crm.branch||!g||g.active===false||g.sku!==c.sku||g.price!==c.base_price||!lots.length)continue
  if(!Number.isSafeInteger(c.promo_price)||c.promo_price<=0||c.promo_price>=g.price||100*(g.price-c.promo_price)>session.limit*g.price)continue
  if(lots.some(l=>!(l.cost>0&&l.cost<c.promo_price)||l.exp&&!(Date.parse(l.exp)>Date.parse(date)+86400000)))continue
  result.push({ownerCampaign:true,id:c.id,name:'SAHAR AI · '+c.sku,kind:6,a:c.item,b:c.site,active:true,start:date,end:date,min:0,floor:0,price35:c.promo_price})
 }
 return result
}
module.exports={offers}
