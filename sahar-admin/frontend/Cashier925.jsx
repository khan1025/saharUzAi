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
 return {username:info.username,until:Date.now()+1000*a.expires_in}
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
 return ready&&allowed(shift)?children:<form className="lock925" onSubmit={login}><small>SAHAR.UZ · KASSA</small><h2>{worker.name}</h2><p>Smenaga shaxsiy akkauntingiz bilan kiring.</p><Fields React={React}/><p role="alert">{message}</p><button className="red" disabled={busy}>Kassaga kirish</button></form>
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
 <div className="stats925"><div>Yalpi savdo<strong>{money(sum(sales))}</strong></div><div>Cheklar<strong>{sales.length} ta</strong></div><div>Smenadagi vaqt<strong>{Math.floor(minutes/3600000)} soat {Math.floor(minutes/60000)%60} daq</strong></div></div>
 <p>Barcha smenalar, jumladan sinov yozuvlari. Qaytarishlar chegirilmagan.</p>
 {!demo&&worker?.active&&team.rights[worker.role].includes(0)&&<details key={id}><summary>Shaxsiy akkaunt yaratish</summary><form onSubmit={add}><p>Login 3–100 ta lotin harfi, raqam, nuqta, chiziq yoki pastki chiziqdan iborat. Parol kamida 12 belgi, ko‘pi bilan 72 bayt.</p><Fields React={React}/><button className="red" disabled={busy}>Akkaunt yaratish</button><p role="status">{msg}</p></form></details>}
 {shifts.map(s=><details key={s.num}><summary>№{s.num} · {s.worker||staff[s.id]?.name} · {money(sum(s.sales))}</summary>
 <p>{s.site||sites[s.b]} · {new Date(s.start).toLocaleString('ru-RU',{timeZone:'Asia/Tashkent'})} · {s.end?'Yopilgan':'Ochiq'} {s.demo?'· Sinov':''}</p>
 <p>Qabul qilingan {money(s.opening)} {s.end&&' · Topshirilgan '+money(s.counted)+' · Farq '+money(s.diff)}</p>
 {s.handover925&&<p>Oldingi smena №{s.handover925.from} · Farq {money(s.handover925.diff)} · {s.handover925.reason}</p>}
 {s.sales.map(r=><p key={r.ref}>{r.ref} · {money(r.total)} · Naqd {money(r.cash)} · {r.login925||'Mahalliy yozuv'}</p>)}
 {!s.sales.length&&<p>Cheklar yo‘q.</p>}</details>)}
 {!shifts.length&&<p>Smena topilmadi.</p>}</section>
}
function last(team,b){return team.shifts.findLast(s=>s.b===b&&s.end&&Number.isFinite(s.counted))}
window.Cashier925={Gate,Report,Fields,submit,allowed,last,demo,login:()=>session?.username}
