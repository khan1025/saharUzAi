import {active,due,point,suggest,route} from './routes.cjs'
const clock=t=>new Date(t).toLocaleTimeString('uz-UZ',{timeZone:'Asia/Tashkent',hour:'2-digit',minute:'2-digit'})
const ref=x=>'№'+(x.i+101)
function Geo({React,order,save}){
 const [value,set]=React.useState(order.geo920||''),[bad,error]=React.useState('')
 return <details className="geo920"><summary>{order.geo920?'Manzil koordinatalari · '+order.geo920:'Manzil koordinatalarini kiritish'}</summary>
 <p>Yetkazish nuqtasini kenglik va uzunlik tartibida kiriting.</p>
 <div className="form920"><input aria-label="Manzil koordinatalari" placeholder="41.3111, 69.2797" value={value} onChange={e=>{set(e.target.value);error('')}}/>
 <button className="lite" onClick={()=>{
 const pos=point(value)
 if(value.trim()&&!pos)return error('Koordinatalarni tekshiring. Kenglik ±90, uzunlik ±180 oralig‘ida bo‘lishi kerak.')
 save({geo920:pos?pos.join(', '):''},pos?'Manzil koordinatalari saqlandi':'Manzil koordinatalari tozalandi')
 }}>Saqlash</button></div>{bad&&<p role="alert">{bad}</p>}</details>
}
function Board({React,records,fleet,branch,sites,now,open,update}){
 const [mode,filter]=React.useState('all'),[driver,choose]=React.useState(''),[origin,set]=React.useState(''),[max,more]=React.useState(5)
 const [gps,status]=React.useState(''),seq=React.useRef(0)
 function locate(){
  if(!navigator.geolocation)return status('Joylashuv mavjud emas. Koordinatani qo‘lda kiriting.')
  const ticket=++seq.current
  status('Joylashuv aniqlanmoqda…')
  navigator.geolocation.getCurrentPosition(({coords})=>{
   if(ticket!==seq.current)return
   set(coords.latitude.toFixed(6)+', '+coords.longitude.toFixed(6))
   status('Shu qurilma · aniqlik taxminan '+Math.round(coords.accuracy)+' m')
  },()=>{if(ticket===seq.current)status('Joylashuv olinmadi. Boshlanish nuqtasini qo‘lda kiriting.')},{timeout:10000,maximumAge:0,enableHighAccuracy:true})
 }
 const all=records.filter(active),area=all.filter(x=>branch<0||x.b===branch)
 const flags=[['all','Faol',()=>true],['late','Kechikkan',x=>due(x)<now],['soon','15 daqiqa ichida',x=>due(x)>=now&&due(x)<=now+900000],['free','Kuryersiz',x=>!x.runner]]
 const queue=area.filter(flags.find(x=>x[0]===mode)[2]).sort((a,b)=>due(a)-due(b))
 const jobs=all.filter(x=>x.runner===driver&&x.stage>=2)
 const start=point(origin)
 const plan=React.useMemo(()=>route(jobs,start,now),[records,driver,origin,now])
 const missing=jobs.filter(x=>!point(x.geo920))
 return <section className="card dispatch920">
 <div className="banner920"><div><small>YETKAZIB BERISH · {branch<0?'BARCHA FILIALLAR':sites[branch]}</small><h2>Dispetcher paneli</h2></div><span>{fleet.team.filter(x=>x.active).length} kuryer smenada</span></div>
 <div className="tiles920">{flags.map(([id,label,test])=><button key={id} aria-pressed={mode===id} onClick={()=>{filter(id);more(5)}}>{label}<strong>{area.filter(test).length}</strong></button>)}</div>
 <div className="queue920">{queue.slice(0,max).map(x=>{
 const best=!x.runner&&suggest(x,all,fleet),delta=Math.ceil(Math.abs(due(x)-now)/60000)
 return <div key={x.i} className="job920"><button className="link" onClick={()=>open(x.i)}>{ref(x)} · {sites[x.b]} →</button>
 <span>{x.area} · {clock(due(x))}<small className={due(x)<now?'alarm920':''}>{delta} daq {due(x)<now?'kechikdi':'qoldi'}</small></span>
 {x.runner?<b>{x.runner}</b>:best?<button className="lite assign920" onClick={()=>update(x,{runner:best.name},'Dispetcher biriktirdi · '+best.name)}>{best.name} · {best.load}/{fleet.cap} · Biriktirish</button>:<span>Bo‘sh kuryer yo‘q</span>}</div>
 })}</div>
 {!queue.length&&<p>Bu guruhda faol buyurtma yo‘q.</p>}
 {queue.length>max&&<button className="link" onClick={()=>more(max+10)}>Yana ko‘rsatish</button>}
 <details className="route920"><summary>Kuryer marshruti · barcha filiallar</summary>
 <p>Faqat tayyor va yo‘ldagi buyurtmalar. Kuryer va boshlanish nuqtasini tanlang.</p>
 <div className="form920"><select aria-label="Marshrut kuryeri" value={driver} onChange={e=>{seq.current++;status('');choose(e.target.value);set('')}}><option value="">Kuryerni tanlang</option>{fleet.team.map(x=><option key={x.name} value={x.name}>{x.name} · {all.filter(o=>o.runner===x.name).length}/{fleet.cap}</option>)}</select>
 <input aria-label="Boshlanish koordinatalari" placeholder="Kenglik, uzunlik" value={origin} onChange={e=>{seq.current++;status('');set(e.target.value)}}/></div>
 {driver&&<><button className="lite locate920" onClick={locate}>Shu qurilma joylashuvini olish</button><small>Bir martalik boshlanish nuqtasi. Kuryerning joylashuvi kuzatilmaydi.</small><p role="status">{gps}</p></>}
 {driver&&(!jobs.length?<p>Yo‘lga tayyor topshiriq yo‘q.</p>:<>
 {origin&&!start&&<p role="alert">Boshlanish nuqtasini tekshiring.</p>}
 {plan.total==null?<p>Muddat bo‘yicha navbat. {missing.length>0?'Koordinata kerak · '+missing.map(ref).join(', '):'Masofani hisoblash uchun boshlanish nuqtasini kiriting.'}</p>:<p><b>Taxminiy yo‘nalish · {plan.total.toFixed(2)} km · kechikish xavfi {plan.late} ta</b><br/>To‘g‘ri chiziqli masofa, 20 km/soat va har manzilga 3 daqiqa hisobida. Faqat mijoz manzillari kiritilgan. Yo‘l, tirbandlik va filialdan olib ketish vaqti hisoblanmaydi.</p>}
 {plan.stops.map((x,i)=><button key={x.i} className="stop920" onClick={()=>open(x.i)}>{i+1}. {ref(x)} · {clock(due(x))} · {x.addr} →</button>)}
 </>)}</details>
 </section>
}
function Team({React,team,records,cap}){
 const [now,time]=React.useState(Date.now)
 React.useEffect(()=>{const timer=setInterval(()=>time(Date.now()),30000);return()=>clearInterval(timer)},[])
 return <details className="card overview920"><summary>Smena yuklamasi va o‘z vaqtida yetkazish</summary>
 {team.map(d=><div key={d.name} className="job920"><span><b>{d.name}</b><small>{d.active?'Smenada':'Smenadan tashqari'}</small></span>
 <span>{d.load}/{cap} band<progress max={cap} value={d.load}/></span>
 <span>{d.done.length?Math.round(100*d.timely/d.done.length)+'% vaqtida':'Yakunlangan buyurtma yo‘q'}<small>Hozir kechikkan · {records.filter(x=>active(x)&&x.runner===d.name&&due(x)<now).length}</small></span></div>)}</details>
}
window.Dispatch920={Board,Geo,Team,suggest}
