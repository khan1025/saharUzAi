const demo=location.protocol==='file:'
const money=n=>n.toLocaleString('ru-RU')+' so‘m'
let session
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
 window.logoutForCashier925()
 return {token:a.access_token,username:info.username,until:Date.now()+1000*a.expires_in}
}
function Fields({React}){
 return <div className="fields925"><label>Shaxsiy login<input name="login925" autoComplete="username" required/></label><label>Parol<input type="password" name="pass925" autoComplete="current-password" required/></label></div>
}
async function submit(e,save,edit,team,error){
 e.preventDefault()
 const form=e.currentTarget
 if(form.dataset.pending)return
 form.dataset.pending='1'
 try{
  const id=edit.close?team.shifts[edit.index].id:edit.id
  if(!demo){
   const who=await authenticate(form,id,team.staff[id])
   if(!form.isConnected)return
   edit.login925=who.username
   if(edit.close&&pending(who).length){error('Avval kassaga kiring va yuborilmagan cheklarni serverga yuboring.');return}
  }
  save(e)
 }catch(err){error(err.message)}finally{delete form.dataset.pending}
}
function allowed(shift){
 return demo||!!(session&&session.id===shift?.id&&session.b===shift.b&&session.start===shift.start&&session.until>Date.now())
}
function Gate({React,shift,worker,children}){
 const [ready,set]=React.useState(demo),[message,msg]=React.useState(''),[busy,wait]=React.useState(false)
 React.useEffect(()=>{
  const timer=setInterval(()=>{if(!allowed(shift))set(false)},500)
  return ()=>{clearInterval(timer);session=null}
 },[])
 async function login(e){
  e.preventDefault()
  if(busy)return
  const form=e.currentTarget
  wait(true)
  try{
   const who=await authenticate(form,shift.id,worker)
   if(!form.isConnected)return
   session={...who,id:shift.id,b:shift.b,start:shift.start}
   set(true);msg('')
  }catch(err){msg(err.message)}finally{wait(false)}
 }
 if(!shift||!worker)return <p>Avval smena oching.</p>
 return ready&&allowed(shift)?<>{!demo&&<Controls React={React} lock={()=>{session=null;set(false)}}/>}{children}</>:<form className="lock925" onSubmit={login}><small>SAHAR.UZ · KASSA</small><h2>{worker.name}</h2><p>Smenaga shaxsiy akkauntingiz bilan kiring.</p><Fields React={React}/><p role="alert">{message}</p><button className="red" disabled={busy}>Kassaga kirish</button></form>
}
function Report({React,team,sites}){
 const [id,pick]=React.useState(''),[msg,say]=React.useState(''),[busy,wait]=React.useState(false)
 const staff=team.staff.map((s,i)=>({...s,i}))
 const shifts=team.shifts.map((s,i)=>({...s,num:i+1})).filter(s=>id===''||s.id===+id).reverse()
 const sales=shifts.flatMap(s=>s.sales),sum=rows=>rows.reduce((n,r)=>n+r.total,0)
 const minutes=shifts.reduce((n,s)=>n+Math.max(0,(s.end||Date.now())-s.start),0)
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
 <select aria-label="Kassirni tanlash" value={id} onChange={e=>{pick(e.target.value);say('')}} disabled={busy}><option value="">Barcha xodimlar</option>{staff.map(x=><option key={x.i} value={x.i}>{x.name} · {sites[x.b]}</option>)}</select>
 <Ledger React={React} team={team} sites={sites} id={id}/><div className="stats925"><div>Yalpi savdo<strong>{money(sum(sales))}</strong></div><div>Cheklar<strong>{sales.length} ta</strong></div><div>Smenadagi vaqt<strong>{Math.floor(minutes/3600000)} soat {Math.floor(minutes/60000)%60} daq</strong></div></div>
 <p>Barcha smenalar, jumladan sinov yozuvlari. Qaytarishlar chegirilmagan.</p>
 {!demo&&worker?.active&&team.rights[worker.role].includes(0)&&<details key={id}><summary>Shaxsiy akkaunt yaratish</summary><form onSubmit={add}><p>Login 3–100 ta lotin harfi, raqam, nuqta, chiziq yoki pastki chiziqdan iborat. Parol kamida 12 belgi, ko‘pi bilan 72 bayt.</p><Fields React={React}/><button className="red" disabled={busy}>Akkaunt yaratish</button><p role="status">{msg}</p></form></details>}
 {shifts.map(s=><details key={s.num}><summary>№{s.num} · {s.worker||staff[s.id]?.name} · {money(sum(s.sales))}</summary>
 <p>{s.site||sites[s.b]} · {new Date(s.start).toLocaleString('ru-RU',{timeZone:'Asia/Tashkent'})} · {s.end?'Yopilgan':'Ochiq'} {s.demo?'· Sinov':''}</p>
 <p>Qabul qildi · {s.login925||s.worker||staff[s.id]?.name} {s.end&&" · Topshirdi · "+(s.closedBy925||s.worker)} </p>
 {s.handover925&&<p>Oldingi kassir · {team.shifts[s.handover925.from-1]?.worker} · {team.shifts[s.handover925.from-1]?.closedBy925}</p>}
 <p>Qabul qilingan {money(s.opening)} {s.end&&' · Topshirilgan '+money(s.counted)+' · Farq '+money(s.diff)}</p>
 {s.handover925&&<p>Oldingi smena №{s.handover925.from} · Farq {money(s.handover925.diff)} · {s.handover925.reason}</p>}
 {s.sales.map(r=><p key={r.ref}>{r.ref} · {money(r.total)} · Naqd {money(r.cash)} · {r.login925||'Mahalliy yozuv'}</p>)}
 {!s.sales.length&&<p>Cheklar yo‘q.</p>}</details>)}
 {!shifts.length&&<p>Smena topilmadi.</p>}</section>
}
function last(team,b){return team.shifts.findLast(s=>s.b===b&&s.end&&Number.isFinite(s.counted))}
window.Cashier925={Gate,Report,Fields,submit,allowed,last,demo,login:()=>session?.username}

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
    detail:{q:r.q,pays:r.pays,position:r.position925,shift:r.shift,date:r.date,time:r.t,products:r.snap,discount:r.cut,used:r.used}}
   const response=await fetch('/api/v1/pos/sales',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+who.token},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)})
   if([401,403].includes(response.status)){session=null;break}
   if(!response.ok)break
   if((await response.json()).saleId!==r.uuid926)break
   localStorage.setItem('sent926:'+r.uuid926,'1')
  }
 }catch{}finally{sending=false;window.dispatchEvent(new Event('sync926'))}
}
function Controls({React,lock}){
 const [count,set]=React.useState(null)
 React.useEffect(()=>{
  const refresh=()=>{if(session)try{set(pending(session).length)}catch{set(null)}}
  refresh();window.addEventListener('sync926',refresh);sync()
  const timer=setInterval(sync,15000)
  return ()=>{clearInterval(timer);window.removeEventListener('sync926',refresh)}
 },[])
 return <div className="ctrl926"><button type="button" onClick={sync}>{count===null?'Tekshirish':count?'Yuborilmagan · '+count:'Serverga yuborilgan'}</button><button type="button" onClick={lock}>Qulflash</button></div>
}
function Ledger({React,team,sites,id}){
 const [q,search]=React.useState(''),[remote,set]=React.useState([]),[msg,say]=React.useState('')
 const filter=q.trim().toLowerCase()
 const rows=team.shifts.flatMap((s,i)=>s.sales.map(r=>({...r,s,num:i+1}))).filter(r=>(!id||r.s.id===+id)&&[r.ref,r.uuid926,r.uuid926?.slice(0,8)].some(x=>x&&x.toLowerCase()===filter))
 const ranking=team.staff.map((person,i)=>{
  const shifts=team.shifts.filter(s=>s.id===i),sales=shifts.flatMap(s=>s.sales),total=sales.reduce((n,x)=>n+x.total,0)
  return {i,name:person.name,n:sales.length,total,diff:shifts.filter(s=>s.diff||s.handover925?.diff).length}
 }).filter(x=>x.n||x.diff).sort((a,b)=>b.total-a.total)
 async function lookup(){
  say('Qidirilmoqda…');set([])
  try{const result=await window.lookup926(q.trim().toUpperCase());set(result);say(result.length?'Server · '+result.length+' ta':'Serverda mos chek yo‘q.')}
  catch{say('Serverdan o‘qilmadi. Sessiya va aloqani tekshiring.')}
 }
 return <div className="ledger926"><h3>Chek bo‘yicha tekshiruv</h3>
 <input type="search" disabled={msg==="Qidirilmoqda…"} placeholder="S-1 yoki chek kodi" maxLength={48} value={q} onChange={e=>{search(e.target.value);set([]);say('')}}/>
 {!demo&&<button type="button" className="lite" disabled={msg==='Qidirilmoqda…'} onClick={lookup}>Serverdan izlash</button>}
 {filter&&(rows.length?rows.map(r=><p key={r.num+r.ref}>{r.ref} · {r.name926||r.s.worker||team.staff[r.s.id]?.name} · {r.position925||'Lavozim saqlanmagan'} · {r.s.site||sites[r.s.b]} · Smena №{r.num} · {money(r.total)} · {new Date(r.time).toLocaleString('ru-RU',{timeZone:'Asia/Tashkent'})}</p>):<p>Tanlangan xodimlar orasida mahalliy chek topilmadi.</p>)}
 <p role="status">{msg}</p>{remote.filter(x=>!id||x.employee_id===+id).map(x=><p key={x.sale_id}>{x.receipt} · {x.sale_id.slice(0,8)} · {x.full_name} · {x.position} · {sites[x.site_id]} · №{x.shift_number} · {money(x.amount)} · {x.actor} {x.warning&&<b> · {x.warning}</b>}</p>)}
 <details><summary>Yalpi savdo reytingi va kassa farqlari</summary>
 {ranking.map((x,i)=><p key={x.i}>{i+1}. {x.name} · {money(x.total)} · {x.n} chek · O‘rtacha {money(x.n?Math.round(x.total/x.n):0)} {x.diff>0&&<b> · Farqli smenalar {x.diff}</b>}</p>)}
 {!ranking.length&&<p>Hozircha savdo yoki farq yo‘q.</p>}</details></div>
}
Object.assign(window.Cashier925,{Counter,sync})
