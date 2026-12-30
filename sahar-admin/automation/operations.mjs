const check=v=>{if(!v)throw Error('Incomplete operations')}
const text=v=>{check(typeof v==='string'&&v.trim().length>0);return v.trim().replace(/[\r\n\t]/g,' ')}
const id=v=>{check(typeof v==='string'||Number.isSafeInteger(v));return text(String(v))}
const num=v=>{check(Number.isFinite(v)&&v>=0);return v}
const time=v=>{check(typeof v==='string'&&/(Z|[+-]\d\d:\d\d)$/.test(v)&&Number.isFinite(Date.parse(v)));return new Date(v).toISOString()}
function rows(r,key,map){
 check(r?.success===true&&Array.isArray(r[key]))
 const out=r[key].map(map).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0)
 check(new Set(out.map(x=>x.id)).size===out.length)
 return out
}
export async function syncOperations(date,site,java){
 const {revision}=await java('ops-version')
 const list=await site(date,'branches')
 check(list.isSuperAdmin===true)
 const branches=rows(list,'branches',b=>({id:id(b.id),name:text(b.name)}))
 check(branches.length>0)
 for(const b of branches){
  const r=await site(date,'stock',b.id)
  check(r.branchId===b.id&&r.count===r.items?.length)
  b.items=rows(r,'items',p=>{
   check(p.branch_id===b.id&&['LOW_STOCK','OUT_OF_STOCK','IN_STOCK','INACTIVE'].includes(p.status))
   return {id:id(p.product_id),name:text(p.product_name),unit:text(p.unit),price:num(p.sale_price),
    quantity:num(p.quantity),available:num(p.available_quantity),reserved:num(p.reserved_quantity),
    threshold:num(p.low_stock_threshold),active:p.status!=='INACTIVE'}
  })
 }
 const staff=await site(date,'employees')
 check(staff.is_super_admin===true&&staff.effective_branch_id==='ALL')
 const employees=rows(staff,'employees',e=>({id:id(e.id),name:text(e.full_name),position:text(e.position||e.role),status:text(e.status)}))
 const shifts=rows(await site(date,'shifts'),'shifts',s=>{
  check(['OPEN','CLOSED'].includes(s.status)&&Boolean(s.closed_at)===(s.status==='CLOSED'))
  return {id:id(s.id),cashier:id(s.cashier_id),name:text(s.cashier_name),day:text(s.business_date),branch:text(s.branch||s.branch_id),
    opened:time(s.opened_at),closed:s.closed_at?time(s.closed_at):null,sales:num(s.total_sales),refunds:num(s.refunds_amount)}
 })
 const result=await java('ops-write',{revision,data:{branches,employees,shifts}})
 return {revision:result.revision,branches:branches.length,products:new Set(branches.flatMap(b=>b.items.map(p=>p.id))).size,employees:employees.length,shifts:shifts.length}
}
const sum=n=>n.toLocaleString('ru-RU')
const local=t=>new Date(t+18000000).toISOString().slice(0,16).replace('T',' ')
export function operationsPages(snapshot,command,date,now=Date.now()){
 if(!snapshot.revision)return ['Sayt nusxasi topilmadi. Sahar-Sinxron.command da ombor va jamoani tanlang.']
 const {employees,branches,shifts}=snapshot.data,checked=Date.parse(snapshot.checkedAt)
 const title='Sayt · '+local(checked)+' (Toshkent)'+(now-checked>900000?' · Eskirgan nusxa':'')
 const lines=[]
 if(command==='/qoldiq'){
  for(const b of branches){
   const products=b.items.filter(x=>x.active)
   const low=products.filter(x=>x.available<=x.threshold).sort((a,b)=>a.available-b.available)
   lines.push(b.name+' · Faol mahsulot '+products.length+' · Tugagan '+low.filter(x=>!x.available).length+' · Kam qolgan '+low.filter(x=>x.available>0).length)
   for(const p of low.slice(0,8))lines.push(' • '+p.name+' · '+sum(p.available)+' '+p.unit)
   if(low.length>8)lines.push('Yana '+(low.length-8)+' ta. To‘liq ro‘yxat sayt omborida.')
  }
 }else if(command==='/jamoa'){
  lines.push('Xodimlar · '+employees.length)
  for(const e of employees)lines.push(e.name+' · '+e.position+' · '+e.status)
 }else{
  const people=new Map(employees.map(e=>[e.id,e.position]))
  const selected=shifts.filter(s=>s.day===date||!s.closed)
  lines.push('Bugungi va avval ochilib yopilmagan smenalar · '+selected.length)
  for(const s of selected){
   const start=Date.parse(s.opened),end=s.closed?Date.parse(s.closed):checked
   const minutes=Math.floor((end-start)/60000)
   const duration=minutes<0?'Vaqtni tekshiring':Math.floor(minutes/60)+' soat '+minutes%60+' daqiqa'
   lines.push(s.name+' · '+(people.get(s.cashier)||'Lavozim noma’lum')+' · '+s.branch+
    '\n'+local(start)+' — '+(s.closed?local(end):'ochiq')+' · '+duration+
    '\nSavdo '+sum(s.sales)+' · Qaytarish '+sum(s.refunds)+' so‘m')
  }
 }
 let page=title
 const pages=[]
 for(const line of lines){
  if(page.length+line.length>3600){pages.push(page);page=title}
  page+='\n'+line
 }
 return [...pages,page]
}
