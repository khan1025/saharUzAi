const DAY=86400000
const clean=s=>String(s??'').replace(/[\p{C}\s]+/gu,' ').trim().slice(0,40)
const valid=d=>/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().startsWith(d)
const key=(b,i)=>b+'/'+i
export function inventory(snapshot,now){
 const at=Date.parse(snapshot.changed_at)
 if(!Number.isFinite(at)||now-at>DAY||at>now+60000)throw Error('Snapshot age')
 const {goods,w}=JSON.parse(snapshot.data).SaharCatalog30
 const today=new Date(now+18000000).toISOString().slice(0,10)
 const start=Date.parse(today)-7*DAY
 const groups=new Map(),sales=new Map(),history=new Set(),issues=[]
 for(const r of w.receipts){
  if(!valid(r.date)||r.date>=today)continue
  if(Date.parse(r.date)<=start)history.add(r.b)
  if(Date.parse(r.date)<start)continue
  for(const [i,q] of Object.entries(r.q)){
   if(!Number.isFinite(q)||q<0)throw Error('Sale')
   const k=key(r.b,i);sales.set(k,(sales.get(k)||0)+q)
  }
 }
 for(const l of w.lots){
  if(!Number.isFinite(l.qty)||l.qty<0)throw Error('Stock')
  if(!l.qty)continue
  const k=key(l.b,l.i)
  if(!groups.has(k))groups.set(k,[])
  groups.get(k).push(l)
 }
 let incomplete=0
 for(const [k,lots] of groups){
  const {b,i}=lots[0],g=goods[i],site=w.team.sites[b]
  const name=clean(site?.name||'Filial №'+b)+' · '+clean(g?.name||'Mahsulot №'+i)
  const add=(rank,text)=>issues.push({rank,key:k,text:name+' · '+text})
  const unit=clean(g?.unit||'birlik')
  const qty=lots.reduce((n,x)=>n+x.qty,0),sold=sales.get(k)||0
  let blocked=false,soon=0
  for(const l of lots){
   const label=clean(l.lot||'Partiya №'+i)+' · '+l.qty+' '+unit
   if(l.exp&&!valid(l.exp)){add(1,label+' · Muddat yozuvini tekshiring.');blocked=true;continue}
   if(!l.exp)continue
   const days=(Date.parse(l.exp)-Date.parse(today))/DAY
   if(days<=1){
    add(days<0?0:1,label+' · '+l.exp+' · '+(days<0?'Muddati o‘tgan. Savdodan ajrating.':'Bugun yoki ertaga muddati tugaydi. Hozir tekshiring.'))
    blocked=true
   }else if(days<=3)soon+=l.qty
  }
  if(blocked||!g||!site||g.active===false||site.active===false)continue
  const enough=history.has(b)&&lots.every(l=>valid(l.date)&&Date.parse(l.date)<=start)
  if(!enough)incomplete++
  if(!soon&&(!enough||sold*30>qty*7))continue
  const why=soon?soon+' '+unit+' · 2–3 kun qoldi':qty+' '+unit+' qoldi · 7 kunda '+sold+' '+unit+' sotildi'
  const rate=soon?10:5,price=Math.floor(g.price*(100-rate)/100)
  const safe=Number.isSafeInteger(price)&&lots.every(l=>Number.isFinite(l.cost)&&l.cost>0&&price>l.cost)
  const promo=safe?rate+'% sinov narxi '+price.toLocaleString('ru-RU')+' so‘m. Boshqa chegirmalarni tekshiring.':'Narxni o‘zgartirmang. Tannarxni tekshiring.'
  add(soon?2:3,why+'. '+(soon?'Avval muddati yaqin partiyani oldinga qo‘ying. ':'Birga olinadigan mahsulot yonida sinang. ')+promo)
  if(safe&&typeof g.sku==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(g.sku)&&Number.isSafeInteger(g.price)&&Number.isInteger(i)&&Number.isInteger(b)&&price*100===g.price*(100-rate)){
   const entry=issues.at(-1)
   entry.deal={site:b,item:i,sku:g.sku,base:g.price,price,rate}
   entry.tomorrow=lots.every(x=>!x.exp||Date.parse(x.exp)-Date.parse(today)>=3*DAY)
  }
 }
 issues.sort((a,b)=>a.rank-b.rank)
 const head='Ombor · '+new Date(at+18000000).toISOString().slice(0,16).replace('T',' ')+' · '+issues.length+' holat'
 const note=incomplete?'7 kunlik tarix yoki qoldiq yoshi yetarli bo‘lmagan guruhlar · '+incomplete:''
 return {head,note,issues}
}
export async function scan(read,now){
 try{return inventory(await read(),now)}
 catch{return {unavailable:true,head:'Ombor · Nusxa olinmadi, eskirgan yoki to‘liq emas. Server nusxasini yangilang.',issues:[],note:''}}
}
export function pages({head,note,issues}){
 const out=[]
 let text=[head,note,'Faqat tavsiya. Narxlar o‘zgarmadi.'].filter(Boolean).join('\n')
 for(const [i,x] of issues.entries()){
  const line='\n'+(i+1)+'. '+x.text
  if(text.length+line.length>3700){out.push(text);text=head}
  text+=line
 }
 return [...out,text]
}
