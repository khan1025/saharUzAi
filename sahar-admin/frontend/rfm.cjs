const {date}=require('./planning.cjs')
const day=86400000
function analyze(members,receipts,ops,from,to){
 const start=date(from),end=date(to)
 if(!Number.isFinite(start)||!Number.isFinite(end)||start>end)throw Error('Davr xato')
 const rows=members.map((m,i)=>({i,name:m.name,points:m.points,visits:0,net:0,last:'',history:[]}))
 const sales=new Map(),refunds=new Set()
 let invalid=0
 for(const x of receipts){
  if(x.cid==null)continue
  if(!Number.isInteger(x.cid)||!rows[x.cid]||!x.id||sales.has(x.id)||!Number.isFinite(date(x.date))||!Number.isSafeInteger(x.total)||x.total<0){invalid++;continue}
  if(x.date<=to)sales.set(x.id,{...x,refund:0})
 }
 for(const x of ops){
  if(x.kind!=='Qaytarish'||x.online||!sales.has(x.ref))continue
  const s=sales.get(x.ref)
  if(!Number.isFinite(date(x.date))||x.date<s.date){invalid++;continue}
  if(x.date>to)continue
  if(x.no&&refunds.has(x.no)||!Number.isSafeInteger(x.amount)||x.amount<0||s.refund+x.amount>s.total){invalid++;continue}
  if(x.no)refunds.add(x.no)
  s.refund+=x.amount
  if(x.q){
   s.returned={...s.returned}
   for(const [k,n] of Object.entries(x.q))s.returned[k]=(s.returned[k]||0)+n
  }else s.unknownReturn=true
 }
 for(const r of sales.values()){
  const total=r.total-r.refund
  if(!total)continue
  const row=rows[r.cid]
  row.history.push({...r,total})
  if(r.date>row.last)row.last=r.date
  if(r.date>=from){row.visits++;row.net+=total}
 }
 for(const r of rows){
  r.history.sort((a,b)=>b.date.localeCompare(a.date)||String(b.t).localeCompare(String(a.t)))
  r.segment=r.visits>1?'Takroriy':r.visits?'Bir xarid':r.last?'Faol emas':'Xarid qayd etilmagan'
  r.age=r.last?(end-date(r.last))/day:null
 }
 return {invalid,rows}
}
function score(data,vip){
 return data.rows.map(r=>{
 const R=r.age===null?0:r.age<=7?3:r.age<=30?2:1
 const F=r.visits>=4?3:r.visits>=2?2:r.visits
 const M=r.net>=vip?3:r.net>=vip/2?2:r.net?1:0
 const group=!R?'Xaridsiz':R===1?'Qayta jalb qilish':M===3?'VIP':F===3?'Sodiq':F===2?'Takroriy':'Birinchi qadam'
 return {...r,R,F,M,group}
 })
}
function favorite(r,goods,lots,today){
 const counts=new Map()
 for(const sale of r.history){
  if(sale.unknownReturn)continue
  for(const [k,n] of Object.entries(sale.q||{})){
   const qty=n-(sale.returned?.[k]||0)
   if(qty>0&&goods[k]?.active&&goods[k].price>0)counts.set(+k,(counts.get(+k)||0)+qty)
  }
 }
 for(const [i] of [...counts].sort((a,b)=>b[1]-a[1])){
  if(lots.some(x=>x.i===i&&x.b===r.history[0]?.b&&x.qty>0&&(!x.exp||date(x.exp)>date(today))))return goods[i].name
 }
 return ''
}
function suggestion(r,m,item){
 const greeting='Assalomu alaykum, '+m.name+'! '
 const message={'Xaridsiz':'Sahar.uz’da sizni kutamiz. Qaysi mahsulotlarni topishga yordam beraylik?',
 'Qayta jalb qilish':'Sizni yana Sahar.uz’da ko‘rishdan mamnun bo‘lamiz. Sizga qaysi mahsulotlar bo‘yicha yangiliklar qiziq?',
 'VIP':'Ishonchingiz uchun rahmat! Sizga kerakli mahsulotlar ro‘yxatini oldindan tayyorlab qo‘yaylikmi?',
 'Sodiq':'Bizni muntazam tanlayotganingiz uchun rahmat! Keyingi xaridingizga qanday yordam beraylik?',
 'Takroriy':'Yana tashrif buyurganingizdan xursandmiz. Doimiy xaridlaringiz ro‘yxatini tuzib beraylikmi?',
 'Birinchi qadam':'Xaridingiz uchun rahmat! Xizmatimiz haqidagi fikringizni bilishni istardik.'}
 return greeting+message[r.group]+(item?' «'+item+'» mahsulotini keyingi xaridingizga qo‘shamizmi?':'')+(m.discount>0?' Kartangizdagi shaxsiy chegirma '+m.discount+'%.':'')+(m.points>0?' Joriy bonus balansingiz '+m.points+' ball.':'')
}
module.exports={analyze,score,suggestion,favorite}
