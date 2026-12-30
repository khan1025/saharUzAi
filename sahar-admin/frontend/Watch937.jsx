const {day,stamp}=require('./close927.cjs')
const fmt=v=>Number(v).toLocaleString('ru-RU')+' so‘m'
export default function Watch({React,sites,demo,change,busy,message,children}){
 const sample=demo?window.watch937:null
 const [state,put]=React.useState(sample||{}),[rev,refresh]=React.useState(0)
 const [q,search]=React.useState(''),[mode,show]=React.useState('alerts'),[active,only]=React.useState(false)
 React.useEffect(()=>{
  if(demo)return
  let live=true,timer,deadline
  async function poll(){
   const today=day(Date.now())
   const timeout=new Promise((_,reject)=>{deadline=setTimeout(()=>reject(Error('timeout')),10000)})
   const [a,s]=await Promise.allSettled([Promise.resolve().then(()=>window.control929()),Promise.resolve().then(()=>window.monitor928(today))].map(task=>Promise.race([task,timeout])))
   clearTimeout(deadline)
   if(!live)return
   put({at:Date.now(),accounts:a.value?.accounts,events:a.value?.events,shifts:s.value?.shifts,warnings:s.value?.summary?.warnings})
   timer=setTimeout(poll,15000)
  }
  poll()
  return ()=>{live=false;clearTimeout(timer);clearTimeout(deadline)}
 },[rev,demo])
 if(demo&&!sample)return <p>Akkauntlar va smena holatini ko‘rish uchun serverga administrator sifatida kiring.</p>
 const {accounts,events,shifts,at,warnings}=state
 const open=shifts?.filter(x=>x.ended==null)
 const users=new Map(accounts?.map(x=>[x.username,x]))
 const alerts=[]
 for(const x of shifts||[]){
  const user=users.get(x.actor)
  if(x.ended==null){
   if(x.age_seconds>45)alerts.push([x,'Aloqa eskirgan',x.age_seconds+' soniya avval · Kassa internetini tekshiring.'])
   if(accounts&&x.actor&&!user?.active)alerts.push([x,user?'Faol sessiya yo‘q':'Akkaunt topilmadi','Smena ochiq. Kassir va smena holatini tekshiring.'])
  }else if(+x.difference)alerts.push([x,x.difference<0?'Kamomad':'Ortiqcha naqd',fmt(Math.abs(x.difference))+' · Yopilish hisobini tekshiring.'])
 }
 const matches=(...values)=>values.join(' ').toLowerCase().includes(q.trim().toLowerCase())
 const visible=accounts?.filter(x=>(!active||x.active)&&matches(x.username,x.full_name))
 const log=events?.filter(x=>matches(x.actor,x.action,x.detail))
 const place=x=>sites?.[x.site_id]||'Filial №'+x.site_id
 return <div className="watch937">
 <div className="banner937"><small>SAHAR.UZ　 /　 {demo?'NAMUNA':'ADMIN'}</small>
 <h2>Kassa nazorati</h2>
 <div>{[['Akkauntlar',accounts?.length],['Sessiyalar',accounts?.filter(x=>x.active).length],['Ochiq smena',open?.length]].map(([k,v])=><span key={k}><b>{v??'—'}</b>{k}</span>)}</div></div>
 <p role="status">{!at?'Yuklanmoqda…':(demo?'Sinov ma’lumotlari':'Har 15 soniyada tekshiriladi')+' · '+stamp(at)}</p>
 {at&&(!accounts||!shifts)&&<p role="alert">{!accounts?'Akkauntlar holati noma’lum. ':''}{!shifts?'Smenalar holati noma’lum. ':''}Server aloqasini tekshiring.</p>}
 {!demo&&<button className="lite" onClick={()=>refresh(n=>n+1)}>Yangilash</button>}
 <div className="tabs937">{[['alerts','Ogohlantirishlar'],['open','Ochiq smenalar']].map(([k,v])=><button key={k} aria-pressed={mode===k} onClick={()=>show(k)}>{v}</button>)}</div>
 {mode==='alerts'?<>
 <p>Ochiq smenalar va bugun yopilgan smenalar · Toshkent vaqti</p>
 {warnings>0&&<article>Bugungi chek ogohlantirishlari · {warnings}</article>}
 {alerts.map(([x,title,note])=><article key={x.actor+'-'+x.started+title}><b>{title}</b><p>{x.full_name} · {place(x)}</p>{note}<small>Smena boshlangan vaqt · {stamp(x.started)}</small></article>)}
 {accounts&&shifts&&!alerts.length&&!warnings&&<p>Tekshirilgan holatlar bo‘yicha ogohlantirish yo‘q.</p>}</>:
 <>{open?.map(x=><article key={x.actor+'-'+x.started}><b>{x.full_name} · {place(x)}</b><p>{x.checks} chek · Yalpi {fmt(x.gross)}</p>{stamp(x.started)}<small>{x.age_seconds==null?'Aloqa noma’lum':'Oxirgi aloqa · '+x.age_seconds+' soniya avval'}</small></article>)}{open?.length===0&&<p>Ochiq smena yo‘q.</p>}</>}
 <h3>Kassir akkauntlari</h3>
 <input type="search" aria-label="Akkaunt va jurnaldan izlash" placeholder="Ism, login yoki amal" value={q} onChange={e=>search(e.target.value)}/>
 <button className="link" aria-pressed={active} onClick={()=>only(!active)}>{active?'Barcha akkauntlar':'Faqat faol sessiyalar'}</button>
 <p role="status">{message}</p>
 {visible?.map(x=><form key={x.username+'-'+x.discount_limit} onSubmit={async e=>{e.preventDefault();if(!demo&&await change(e,x))refresh(n=>n+1)}}>
 <b>{x.full_name} · {x.username}</b><p>{x.active?'Sessiya ochiq':'Faol sessiya yo‘q'} · {open?open.filter(s=>s.actor===x.username).length+' ta ochiq smena':'Smena noma’lum'}</p>
 {demo?<span>Chegirma limiti · {x.discount_limit}%</span>:<><label>Chegirma limiti, % <input name="percent" type="number" required min="0" max="100" defaultValue={x.discount_limit}/></label><button disabled={busy} className="red">Saqlash</button></>}</form>)}
 {visible?.length===0&&<p>Mos akkaunt topilmadi.</p>}
 {children}
 <h3>Amallar jurnali · oxirgi 100 ta</h3>
 {log?.map(x=><article key={x.id}><b>{x.actor} · {x.action}</b><p>{x.detail}</p><small>{stamp(x.at_time)}</small></article>)}
 {log?.length===0&&<p>Mos amal yo‘q.</p>}
 </div>
}
