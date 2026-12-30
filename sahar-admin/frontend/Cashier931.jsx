import Watch from './Watch937.jsx'
import Kpi from "./Kpi936.jsx"
import Board from './Board935.jsx'
const {scope}=require('./metrics935.cjs')
import Shift from "./Shift934.jsx"
import Login931 from './Login931.jsx'
const demo=location.protocol==='file:'
const money=n=>n.toLocaleString('ru-RU')+' so‘m'
let session,leaving=Promise.resolve()
async function authenticate(form,id,worker){
 const username=form.elements.login925.value.trim(),password=form.elements.pass925.value
 form.elements.pass925.value=''
 const r=await fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username,password})})
 if(!r.ok)throw Error(r.status===429?'Urinishlar ko‘p. Keyinroq qayta urining.':'Login yoki parol noto‘g‘ri.')
 const a=await r.json()
 if(a.role!=='CASHIER'||!a.access_token||!(a.expires_in>0))throw Error('Kassir akkaunti kerak.')
 const me=await fetch('/api/v1/users/cashier/me',{headers:{Authorization:'Bearer '+a.access_token},cache:'no-store'})
 if(!me.ok)throw Error('Kassir akkauntini tekshiring.')
 const info=await me.json()
 if(info.employee_id!==id||info.site_id!==worker.b||info.full_name!==worker.name.trim())throw Error('Akkaunt, xodim yoki filial mos kelmadi.')
 await leaving
 const lease=await access(a.access_token,'enter')
 window.logoutForCashier925()
 return {campaigns:lease.campaigns,limit:lease.discount_limit,leaseUntil:Date.now()+55000,id, b:worker.b, token:a.access_token,username:info.username,until:Date.now()+1000*a.expires_in}
}
function Fields({React}){
 return <div className="fields925"><label>Shaxsiy login<input name="login925" autoComplete="username" required/></label><label>Parol<input type="password" name="pass925" autoComplete="current-password" required/></label></div>
}
async function submit(e,save,edit,team,error){
 e.preventDefault()
 const form=e.currentTarget
 if(form.dataset.pending)return
 if(!/^\d+$/.test(edit.amount)||+edit.amount>1e12){error('Naqd summani butun so‘mda kiriting.');return}
 form.dataset.pending='1'
 let who
 try{
  const id=edit.close?team.shifts[edit.index].id:edit.id
  if(!demo){
   who=await authenticate(form,id,team.staff[id])
   if(!form.isConnected)return
   edit.login925=who.username
   if(edit.close&&pending(who).length){error('Avval kassaga kiring va yuborilmagan cheklarni serverga yuboring.');return}
  }
  const before=localStorage.getItem('SaharCatalog30')
  save(e)
  if(who&&before!==localStorage.getItem('SaharCatalog30')){
   try{await sendShifts(who)}catch{alert('Smena shu brauzerda saqlandi. Server tasdiqlamadi. Shu kassir qayta kirganda yuborish takrorlanadi.')}
  }
 }catch(err){error(err.message)}finally{if(who)await release(who);delete form.dataset.pending}
}
function allowed(shift){
 return demo||!!(session&&session.id===shift?.id&&session.b===shift.b&&session.start===shift.start&&session.until>Date.now()&&session.leaseUntil>Date.now())
}
function Gate({React,shift,worker,children}){
 const [ready,set]=React.useState(demo&&!window.preview931),[message,msg]=React.useState(''),[busy,wait]=React.useState(false)
 React.useEffect(()=>{
  const timer=setInterval(()=>{if(!allowed(shift)){if(session){release(session);session=null}set(false)}},500)
  return ()=>{clearInterval(timer);release(session);session=null}
 },[])
 async function login(e){
  e.preventDefault()
  if(busy)return
  const form=e.currentTarget
  wait(true)
  try{
   if(demo){await new Promise(resolve=>setTimeout(resolve,650));set(true);return}
   msg('')
   const who=await authenticate(form,shift.id,worker)
   if(!form.isConnected){await release(who);return}
   session={...who,id:shift.id,b:shift.b,start:shift.start}
   set(true);msg('')
  }catch(err){msg(err.message)}finally{wait(false)}
 }
 if(!shift||!worker)return <p>Avval smena oching.</p>
 return ready&&allowed(shift)?<>{!demo&&<Controls React={React} lock={()=>{release(session);session=null;set(false)}}/>}{children}</>:<Login931 React={React} login={login} busy={busy} message={message} worker={worker} demo={demo}/>
}
function Report({React,team,sites}){
 const [sample,toggle]=React.useState(demo&&!!window.sample935)
 const [kpi,showKpi]=React.useState(sample&&!!window.kpi936)
 if(sample)team=window.sample935
 const [clock,tick]=React.useState(Date.now),[period,setPeriod]=React.useState(0),[branch,change]=React.useState('')
 React.useEffect(()=>{const t=setInterval(()=>tick(Date.now()),30000);return ()=>clearInterval(t)},[])
 const [id,pick]=React.useState(''),[msg,say]=React.useState(''),[busy,wait]=React.useState(false)
 const staff=team.staff.map((s,i)=>({...s,i}))
 const now=sample?team.now:clock
 const all=scope(team,period,branch,now)
 const shifts=all.filter(s=>id===''||s.id===+id)
 const sum=rows=>rows.reduce((n,r)=>n+r.total,0)
 function select(value){pick(value);say('')}
 const worker=staff[id]
 async function add(e){
  e.preventDefault()
  const form=e.currentTarget
  if(busy)return
  wait(true)
  try{
   const body={employeeId:worker.i,siteId:worker.b,fullName:worker.name,username:form.elements.login925.value.trim(),password:form.elements.pass925.value}
   form.elements.pass925.value=''
   if(!/^[a-zA-Z0-9_.-]{3,100}$/.test(body.username)||body.password.length<12||new TextEncoder().encode(body.password).length>72)throw Error('Loginni va parol uzunligini tekshiring.')
   await window.addCashier925(body)
   say('Akkaunt yaratildi · '+body.username)
  }catch(err){say(err.message.includes('Server nusxasi')?'Login yoki xodim avval ro‘yxatdan o‘tgan.':err.message)}finally{wait(false)}
 }
 return <section className="report925 card"><h2>Kassirlar bo‘yicha savdo</h2>
 {demo&&window.sample935&&<button className="link" onClick={()=>{toggle(!sample);select('');change('');setPeriod(0)}}>{sample?'Namuna · Mahalliy yozuvlarga o‘tish':'Namunaga qaytish'}</button>}
 <div className="filters935"><select aria-label="Kassirni tanlash" value={id} onChange={e=>select(e.target.value)} disabled={busy}><option value="">Barcha kassirlar</option>{staff.filter(x=>branch===''||x.b===+branch||all.some(s=>s.id===x.i)).map(x=><option key={x.i} value={x.i}>{x.name}</option>)}</select>
 <select aria-label="Filial" disabled={busy} value={branch} onChange={e=>{change(e.target.value);select('')}}><option value="">Barcha filiallar</option>{sites.map((v,i)=><option key={i} value={i}>{v}</option>)}</select></div>
 <div className="sort935">{[[0,'Barchasi'],[1,'Bugun'],[7,'7 kun'],[30,'30 kun']].map(([n,k])=><button aria-pressed={period===n} key={n} onClick={()=>setPeriod(n)}>{k}</button>)}</div>
 <p className="note935">Smena boshlangan sana bo‘yicha · Toshkent vaqti. {sample?'Namuna ma’lumotlari.':'Shu brauzerdagi yozuvlar, sinovlar ham kiradi.'}</p>
 <div className="switch936"><button aria-pressed={!kpi} onClick={()=>showKpi(false)}>Savdo</button><button aria-pressed={kpi} onClick={()=>showKpi(true)}>KPI va mukofot</button></div>
 <div hidden={!kpi}><Kpi key={String(sample)} React={React} staff={staff} shifts={shifts} sites={sites} sample={sample}/></div>
 <div hidden={kpi}>
 <Board React={React} staff={staff} id={id} select={value=>{select(value);document.querySelector('.filters935')?.scrollIntoView({block:'start'})}} all={all} shifts={shifts} busy={busy} now={now}/>
 </div>
 <Ledger key={String(sample)} React={React} team={team} sites={sites} id={id}/>
 <h3>Smenalar tarixi</h3>
 {!demo&&worker?.active&&team.rights[worker.role].includes(0)&&<details key={id}><summary>Shaxsiy akkaunt yaratish</summary><form onSubmit={add}><p>Login 3–100 ta lotin harfi, raqam, nuqta, chiziq yoki pastki chiziqdan iborat. Parol kamida 12 belgi, ko‘pi bilan 72 bayt.</p><Fields React={React}/><button className="red" disabled={busy}>Akkaunt yaratish</button><p role="status">{msg}</p></form></details>}
 {shifts.map(s=><details key={s.num}><summary>№{s.num} · {s.worker||staff[s.id]?.name} · {money(sum(s.sales))}</summary>
 <p>{s.site||sites[s.b]} · {new Date(s.start).toLocaleString('ru-RU',{timeZone:'Asia/Tashkent'})} · {s.end?'Yopilgan':'Ochiq'} {s.demo?'· Sinov':''}</p>
 <p>Qabul qildi · {s.login925||s.worker||staff[s.id]?.name} {s.end&&" · Topshirdi · "+(s.closedBy925||s.worker)} </p>
 {s.handover925&&<p>Oldingi kassir · {team.shifts[s.handover925.from-1]?.worker} · {team.shifts[s.handover925.from-1]?.closedBy925}</p>}
 <p>Qabul qilingan {money(s.opening)} {s.end&&' · Topshirilgan '+money(s.counted)+' · Farq '+money(s.diff)+(s.reason?" · "+s.reason:"")}</p>
 {s.handover925&&<p>Oldingi smena №{s.handover925.from} · Farq {money(s.handover925.diff)} · {s.handover925.reason}</p>}
 {s.sales.map(r=><p key={r.ref}>{r.ref} · {money(r.total)} · Naqd {money(r.cash)} · {r.login925||'Mahalliy yozuv'}</p>)}
 {!s.sales.length&&<p>Cheklar yo‘q.</p>}</details>)}
 {!shifts.length&&<p>Smena topilmadi.</p>}</section>
}
function last(team,b){return team.shifts.findLast(s=>s.b===b&&s.end&&Number.isFinite(s.counted))}
window.Cashier925={Shift,Gate,Report,Fields,submit,allowed,last,demo,login:()=>session?.username}

function Counter({React,edit,update}){
 const [counts,set]=React.useState({})
 const total=Object.entries(counts).reduce((n,[k,v])=>n+k*v,0)
 return <details className="count926"><summary>Naqd pulni kupyuralar bo‘yicha sanash</summary>
 <div className="fields925">{[200000,100000,50000,20000,10000,5000,2000,1000,500,200,100,50].map(k=>
 <label key={k}>{money(k)}<input type="number" min="0" max="999999" placeholder="0 dona" value={counts[k]??''} onChange={e=>{if(/^\d{0,6}$/.test(e.target.value))set({...counts,[k]:e.target.value})}}/></label>)}</div>
 <button type="button" className="lite" onClick={()=>update({...edit,amount:String(total)})}>Jami {money(total)} · Summani kiritish</button></details>
}
function pending(who){
 const w=JSON.parse(localStorage.getItem('SaharCatalog30')||'{}').w
 return (w?.receipts||[]).filter(r=>r.uuid926&&r.login925===who.username&&!localStorage.getItem('sent926:'+r.uuid926))
}
let sending=false
async function sync(){
 const who=session
 if(!who||sending||demo||who.until<=Date.now())return
 sending=true
 try{
  for(const r of pending(who).reverse()){
   if(session!==who||who.until<=Date.now())break
   const body={saleId:r.uuid926,employee:r.employee,site:r.b,shiftStart:r.start926,receipt:r.id,amount:r.total,cash:r.pays.Naqd||0,
    detail:{...(r.promo?.ownerCampaign?{campaign:r.promo.id}:{}),q:r.q,pays:r.pays,position:r.position925,shift:r.shift,date:r.date,time:r.t,products:r.snap,discount:r.cut??0,used:r.used??0}}
   const response=await fetch('/api/v1/pos/sales',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+who.token},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)})
   if([401,403].includes(response.status)){if(session===who)session=null;break}
   if(response.status===422){who.limitError=r.id;break}
   if(!response.ok)break
   who.limitError=null
   if((await response.json()).saleId!==r.uuid926)break
   localStorage.setItem('sent926:'+r.uuid926,'1')
  }
  if(session===who&&pending(who).length===0)await sendShifts(who)
 }catch{who.shiftError=true}finally{sending=false;window.dispatchEvent(new Event('sync926'))}
}
function Controls({React,lock}){
 const [count,set]=React.useState(null)
 React.useEffect(()=>{
  const refresh=()=>{if(session)try{set(session.limitError?"limit":session.shiftError?"error":pending(session).length)}catch{set(null)}}
  refresh();window.addEventListener('sync926',refresh);sync()
  const timer=setInterval(async()=>{
   const who=session
   if(!who)return
   try{
    const lease=await access(who.token,'renew')
    if(!lease){if(session===who){session=null;lock()}return}
    who.campaigns=lease.campaigns;who.limit=lease.discount_limit;who.leaseUntil=Date.now()+55000
   }catch{if(session===who&&who.leaseUntil<=Date.now())session=null;return}
   if(session===who)sync()
  },15000)
  return ()=>{clearInterval(timer);window.removeEventListener('sync926',refresh)}
 },[])
 return <div className="ctrl926"><button type="button" onClick={sync}>{count==='limit'?'Chegirma rad etildi · '+session?.limitError:count==='error'?'Smena yuborilmadi · Takrorlash':count===null?'Tekshirish':count?'Yuborilmagan · '+count:'Serverga yuborilgan'}</button><button type="button" onClick={lock}>Qulflash</button></div>
}
function Ledger({React,team,sites,id}){
 const [q,search]=React.useState(''),[remote,set]=React.useState([]),[msg,say]=React.useState('')
 const filter=q.trim().toLowerCase()
 const rows=team.shifts.flatMap((s,i)=>s.sales.map(r=>({...r,s,num:i+1}))).filter(r=>(!id||r.s.id===+id)&&[r.ref,r.uuid926,r.uuid926?.slice(0,8)].some(x=>x&&x.toLowerCase()===filter))
 async function lookup(){
  say('Qidirilmoqda…');set([])
  try{const result=await window.lookup926(q.trim().toUpperCase());set(result);say(result.length?'Server · '+result.length+' ta':'Serverda mos chek yo‘q.')}
  catch{say('Serverdan o‘qilmadi. Sessiya va aloqani tekshiring.')}
 }
 return <div className="ledger926"><h3>Chek bo‘yicha tekshiruv</h3><p>Barcha sana va filiallar · tanlangan kassir</p>
 <input type="search" disabled={msg==="Qidirilmoqda…"} placeholder="S-1 yoki chek kodi" maxLength={48} value={q} onChange={e=>{search(e.target.value);set([]);say('')}}/>
 {!demo&&<button type="button" className="lite" disabled={msg==='Qidirilmoqda…'} onClick={lookup}>Serverdan izlash</button>}
 {filter&&(rows.length?rows.map(r=><p key={r.num+r.ref}>{r.ref} · {r.name926||r.s.worker||team.staff[r.s.id]?.name} · {r.position925||'Lavozim saqlanmagan'} · {r.s.site||sites[r.s.b]} · Smena №{r.num} · {money(r.total)} · {new Date(r.time).toLocaleString('ru-RU',{timeZone:'Asia/Tashkent'})}</p>):<p>Tanlangan xodimlar orasida mahalliy chek topilmadi.</p>)}
 <p role="status">{msg}</p>{remote.filter(x=>!id||x.employee_id===+id).map(x=><p key={x.sale_id}>{x.receipt} · {x.sale_id.slice(0,8)} · {x.full_name} · {x.position} · {sites[x.site_id]} · №{x.shift_number} · {money(x.amount)} · {x.actor} {x.warning&&<b> · {x.warning}</b>}</p>)}
 </div>
}
Object.assign(window.Cashier925,{Counter,sync})

async function sendShifts(who){
 const state=JSON.parse(localStorage.getItem('SaharCatalog30')||'{}').w
 if(!state)return
 let refs,ops

 let failed=false
 for(const s of state.team.shifts.slice().reverse()){
  const key='closed928:'+who.username+':'+s.start
  if(s.id!==who.id||s.b!==who.b||s.demo||s.login925!==who.username||s.end&&localStorage.getItem(key))continue
  const refunds=(s.ops||[]).filter(o=>o.kind==='Qaytarish'&&o.refund928).map(o=>({
   id:o.refund928,saleId:(refs??=new Map(state.receipts.map(r=>[r.id,r.uuid926]))).get(o.ref||(ops??=new Map((state.ops||[]).map(o=>[o.no,o]))).get(o.no)?.ref),amount:o.amount,cash:-o.delta,occurred:o.at927,reason:o.why
  }))
  const body={started:s.start,site:s.b,opening:s.opening,ended:s.end??null,counted:s.counted??null,difference:s.diff??null,refunds}
  try{
   const response=await fetch('/api/v1/pos/shifts',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+who.token},body:JSON.stringify(body),signal:AbortSignal.timeout(8000)})
   if(response.status===401||response.status===403){if(session===who)session=null;throw Error()}
   if(!response.ok)throw Error()
   const a=await response.json()
   if(a.started!==s.start||a.closed!==!!s.end||a.refunds!==refunds.length)throw Error()
   if(s.end)localStorage.setItem(key,'1')
  }catch{failed=true}
 }
 who.shiftError=failed
 if(failed)throw Error('Smena tasdiqlanmadi')
}

const stamp928=t=>new Date(t).toLocaleString('ru-RU',{timeZone:'Asia/Tashkent'})
function Monitor({React,team,sites}){
 const [date,pick]=React.useState(()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Tashkent'}))
 const [result,set]=React.useState(null),[error,warn]=React.useState(false),[key,reload]=React.useState(0)
 React.useEffect(()=>{
  if(!date||demo)return
  let active=true,timer
  set(null);warn(false)
  async function load(){
   try{
    const data=await window.monitor928(date)
    if(active){set({...data,at:Date.now()});warn(false)}
   }catch{if(active)warn(true)}
   finally{if(active)timer=setTimeout(load,15000)}
  }
  load()
  return ()=>{active=false;clearTimeout(timer)}
 },[date,key])
 const local=team.shifts.filter(s=>!s.end||new Date(s.end).toLocaleDateString('sv-SE',{timeZone:'Asia/Tashkent'})===date).map(s=>({
  full_name:s.worker||team.staff[s.id]?.name,site_id:s.b,started:s.start,ended:s.end,checks:s.sales.length,
  gross:s.sales.reduce((n,r)=>n+r.total,0),returned:(s.ops||[]).filter(o=>o.kind==='Qaytarish').reduce((n,o)=>n+o.amount,0),difference:s.diff
 }))
 const rows=demo?local:result?.shifts||[],sum=result?.summary
 return <section className="card day927 monitor928"><small>SAHAR.UZ · {demo?'MAHALLIY SINOV':'SERVER'}</small><h2>Kassalar markazi</h2>
 <div className="fields925"><label>Hisobot kuni · Toshkent<input type="date" value={date} onChange={e=>pick(e.target.value)}/></label>
 {!demo&&<button className="lite" onClick={()=>reload(key+1)}>Yangilash</button>}</div>
 <p>Ochiq smenalar va tanlangan kunda yopilgan smenalar.</p>
 {demo?<p>Bu oynada faqat brauzerdagi smenalar ko‘rinadi. Aloqa vaqti serverda tekshiriladi.</p>:<p role="status">{error?'Aloqa uzildi. Ma’lumot eskirgan.':result?'Yangilandi · '+stamp928(result.at)+' · Har 15 soniyada tekshiriladi':date?'Yuklanmoqda…':'Sanani tanlang'}</p>}
 {sum&&<><h3>Shu kuni serverga kelgan yozuvlar</h3><div className="stats925">{[['Cheklar',sum.checks],['Qaytarish',money(+sum.returned)],['Sof savdo',money(sum.gross-sum.returned)],['Ogohlantirishlar',sum.warnings],['Farqli smenalar',sum.discrepancies]].map(([name,v])=><div key={name}>{name}<strong>{v}</strong></div>)}</div></>}
 {rows.map((r,i)=><article key={i}><b>{sites[r.site_id]||'Filial ID '+r.site_id} · {r.full_name}</b>
 <strong className={error||!r.ended&&r.age_seconds>45?'late928':''}>{r.ended?'Yopilgan':demo?'Ochiq':error?'Holat noma’lum':r.age_seconds>45?'Aloqa eskirgan':'Ochiq · Aloqa bor'}</strong>
 <p>{stamp928(r.started)} {r.ended&&' — '+stamp928(r.ended)}</p>
 <p>{r.checks} chek · Savdo {money(+r.gross)} · Qaytarish {money(+r.returned)}</p>
 {r.ended!=null&&<p>Farq {money(+r.difference)}</p>}
 {r.last_seen&&<small>Oxirgi aloqa · {stamp928(r.last_seen)}</small>}</article>)}
 {(demo||result)&&!rows.length&&<p>Smena topilmadi.</p>}</section>
}
window.Cashier925.Monitor=Monitor

async function access(token,action,body){
 const r=await fetch('/api/v1/pos/control/'+action,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(8000)})
 if(action==='renew'&&[401,403].includes(r.status))return null
 if(!r.ok)throw Error(r.status===409&&action==='enter'?'Akkaunt boshqa kassada ochiq. Avval uni qulflang.':'Server ruxsat bermadi. Akkaunt va chekni tekshiring.')
 return r.json()
}
function release(who){
 if(!who)return
 leaving=access(who.token,'leave').catch(()=>{})
 return leaving
}
function approve(z,sale,shift){
 return new Promise(resolve=>{
  if(!sale?.uuid926||!shift?.login925){alert('Serverda qayd etilgan chek va shaxsiy smena kerak.');return resolve(null)}
  const box=document.createElement('dialog')
  box.className='approval929'
  box.innerHTML='<form><small>SAHAR.UZ · QAYTARISH</small><h2>Rahbar tasdig‘i</h2><p></p><label>Menejer yoki admin logini<input name="author" required autocomplete="off"></label><label>Parol<input name="secret" type="password" required autocomplete="off"></label><p role="alert"></p><div><button type="button">Ortga</button><button type="submit">Tasdiqlash</button></div></form>'
  const form=box.querySelector('form')
  box.querySelector('p').textContent=sale.id+' · '+shift.login925+' · '+money(z.amount)+' · '+z.why
  let busy=false
  const finish=value=>{box.remove();resolve(value)}
  box.oncancel=e=>{e.preventDefault();if(!busy)finish(null)}
  box.querySelector('button').onclick=()=>{if(!busy)finish(null)}
  form.onsubmit=async e=>{
   e.preventDefault()
   if(busy)return
   busy=true
   const credentials={username:form.elements.author.value.trim(),password:form.elements.secret.value}
   form.elements.secret.value=''
   try{
    const r=await fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(credentials),signal:AbortSignal.timeout(8000)})
    if(!r.ok)throw Error('Login yoki parolni tekshiring.')
    const auth=await r.json()
    if(!['ADMIN','MANAGER'].includes(auth.role))throw Error('Menejer yoki admin akkaunti kerak.')
    const answer=await access(auth.access_token,'approve',{actor:shift.login925,saleId:sale.uuid926,amount:z.amount,cash:-z.delta,reason:z.why})
    if(!answer.id||!answer.approver)throw Error('Tasdiq olinmadi.')
    finish(answer)
   }catch(err){form.querySelector('[role=alert]').textContent=err.message}
   finally{busy=false}
  }
  document.body.append(box);box.showModal()
 })
}
function Security({React,sites}){
 const [msg,say]=React.useState(''),[busy,wait]=React.useState(false)
 async function manager(e){
  e.preventDefault()
  const f=e.currentTarget,username=f.elements.manager.value.trim(),password=f.elements.secret.value
  f.elements.secret.value=''
  if(busy)return
  wait(true)
  try{await window.manager929({username,password,role:'MANAGER'});say('Menejer akkaunti yaratildi · '+username);f.reset()}
  catch{say('Login band yoki parol talablarga mos emas. Server sessiyasini tekshiring.')}
  finally{wait(false)}
 }
 async function change(e,x){
  e.preventDefault()
  const percent=Number(e.currentTarget.elements.percent.value)
  if(busy||!Number.isInteger(percent)||percent<0||percent>100)return
  wait(true)
  try{await window.control929({employee:x.employee_id,percent});say(x.full_name+' · Limit '+percent+'%');return true}
  catch{say('Limit saqlanmadi.')}finally{wait(false)}
 }
 return <section className="card day927 policy929">
 <Watch React={React} sites={sites} demo={demo} change={change} busy={busy} message={msg}>
 {!demo&&<><p>Limit chekdagi chegirmaning boshlang‘ich summaga nisbati. Aksiyalar ham hisoblanadi. Bonus sarfi chegirmaga kirmaydi.</p>
 <details><summary>Menejer akkauntini yaratish</summary>
 <form onSubmit={manager}><p>Bu akkaunt barcha filiallarda qaytarishni tasdiqlay oladi. Parol kamida 12 belgi va ko‘pi bilan 72 bayt bo‘lsin.</p>
 <label>Login <input name="manager" required minLength={3} maxLength={100} autoComplete="off"/></label>
 <label>Parol <input type="password" name="secret" required minLength={12} autoComplete="new-password"/></label>
 <button className="red" disabled={busy}>Yaratish</button></form></details>
 </>}
 </Watch>
 </section>
}
Object.assign(window.Cashier925,{Security,approve,within:(cut,gross)=>demo||!!session&&100*cut<=gross*session.limit})
const campaigns=require('./campaign.cjs')
window.Cashier925.offers=(crm,goods)=>campaigns.offers(session,crm,goods)
window.Cashier925.reserve=async (receipt,shift)=>{
 const who=session
 if(!who||!allowed(shift))return false
 const c=who.campaigns?.find(x=>x.id===receipt.promo.id)
 if(!c)return false
 try{
  const response=await fetch('/api/v1/pos/campaigns/reserve',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+who.token},body:JSON.stringify({id:c.id,saleId:receipt.uuid926,discount:receipt.cut,quantity:receipt.q[c.item]}),signal:AbortSignal.timeout(8000)})
  if(!response.ok){if(response.status===409)who.campaigns=[];return false}
  const result=await response.json()
  if(result.saleId!==receipt.uuid926||session!==who||!allowed(shift))return false
  c.remaining=result.remaining
  return true
 }catch{return false}
}
