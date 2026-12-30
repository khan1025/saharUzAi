import {analyze,score,suggestion,favorite} from './rfm.cjs'
const fmt=n=>n.toLocaleString('en-US').replaceAll(',',' ')
const shift=(d,n)=>new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10)
function Panel({React,w,today,open,code,save,goods}){
 const use=React.useState
 const [days,period]=use(90),[q,search]=use(''),[group,filter]=use(''),[due,limit]=use(false),[id,pick]=use(null),[msg,tell]=use(''),[draft,edit]=use(null),[max,more]=use(12),[legacy,old]=use(false)
 const {members,vip,follow919={}}=w.crm
 const data=React.useMemo(()=>analyze(members,w.receipts||[],w.ops||[],shift(today,1-days),today),[w,days,today])
 const rows=score(data,vip),pending=r=>follow919[r.i]?.state==='Rejada'&&follow919[r.i].date<=today
 const list=rows.filter(r=>(!group||r.group===group)&&(!due||pending(r))&&[r.name,code(r.i),members[r.i].phone].some(x=>String(x||'').toLowerCase().includes(q.trim().toLowerCase()))).sort((a,b)=>Number(pending(b))-Number(pending(a))||b.net-a.net)
 const r=rows[id],m=members[id]
 function reset(){pick(null);more(12);tell('')}
 const panel=React.useRef()
 React.useEffect(()=>{if(id!=null)panel.current?.scrollIntoView({block:'nearest'})},[id])
 function proposal(row){return suggestion(row,members[row.i],favorite(row,goods,w.lots||[],today))}
 function select(row){
 if(row.i===id)return
 pick(row.i);tell('')
 edit(follow919[row.i]||{date:today,state:'Rejada',text:proposal(row)})
 }
 function store(){
 if(!draft.text.trim()||!draft.date||draft.date.length!==10)return tell('Sana va matnni tekshiring.')
 if(!save({...w,crm:{...w.crm,follow919:{...follow919,[id]:{...draft,text:draft.text.trim()}}}},'Mijoz rejasi · '+code(id),draft.state,null))return tell('Saqlanmadi. Sahifani yangilab tekshiring.')
 tell('Saqlandi. Xabar yuborilmadi.')
 }
 function csv(){
 const table=[['Karta','Mijoz','Guruh','Oxirgi xarid','Cheklar','Sof xarid','R','F','M','Bonus','Reja sanasi','Holat'],...list.map(x=>[code(x.i),x.name,x.group,x.last,x.visits,x.net,x.R,x.F,x.M,x.points,follow919[x.i]?.date||'',follow919[x.i]?.state||''])]
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob(['\ufeff'+table.map(row=>row.map(Sales79.csv).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}))
 a.download='Sahar-RFM-'+today+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)
 }
 const active=rows.filter(x=>x.visits).length
 return <article className="card crm919">
 <div className="band919"><div><small>MIJOZLAR · MAHALLIY POS</small><h2>Xaridlar va qayta aloqa</h2></div>
 <select aria-label="RFM davri" value={days} onChange={e=>{period(+e.target.value);reset()}}>{[30,60,90,180].map(n=><option key={n} value={n}>{n} kun</option>)}</select></div>
 <div className="tiles919">{[['Faol mijozlar',active],['Takroriy xarid',active?Math.round(rows.filter(x=>x.visits>1).length*100/active)+'%':'—'],['Qayta jalb qilish',rows.filter(x=>x.group==='Qayta jalb qilish').length],['Bugun va kechikkan',rows.filter(pending).length]].map(([k,n])=><div key={k}>{k}<strong>{n}</strong></div>)}</div>
 {!rows.some(x=>x.last)&&<p>Mijoz kartasiga bog‘langan xarid topilmadi. Kassada mijozni tanlang, keyin chek shu yerda hisobga olinadi.</p>}
 {data.invalid>0&&<p role="alert">{data.invalid} ta noto‘g‘ri yozuv bor. Eksport to‘xtatildi.</p>}
 <div className="tools919"><input type="search" aria-label="RFM qidiruv" placeholder="Ism, telefon yoki karta kodi" value={q} onChange={e=>{search(e.target.value);reset()}}/>
 <select aria-label="RFM guruhi" value={group} onChange={e=>{filter(e.target.value);reset()}}><option value="">Barcha guruhlar</option>{['VIP','Sodiq','Takroriy','Birinchi qadam','Qayta jalb qilish','Xaridsiz'].map(x=><option key={x}>{x}</option>)}</select>
 <button className="lite due919" aria-pressed={due} onClick={()=>{limit(!due);reset()}}>{due?'Hammasini ko‘rish':'Bugungi vazifalar'}</button>
 <button className="red csv919" disabled={!list.length||!!data.invalid} onClick={csv}>RFM CSV</button></div>
 {r&&draft&&<div className="draft919" ref={panel}>
 <div className="tools919"><b>{m.name} · {code(id)}</b><button className="link" onClick={()=>open(id)}>Kartani ochish</button><button className="link" onClick={reset}>Yopish</button></div>
 <p>{r.group} · {r.age===null?'Xarid yo‘q':r.age+' kun oldin'} · {r.visits} ta chek · {fmt(r.net)} so‘m</p>
 <button className="link" onClick={()=>{edit({...draft,text:proposal(r)});tell('Tavsiya yangilandi. Saqlash uchun rejani tasdiqlang.')}}>Joriy ma’lumotlardan taklif tuzish</button><label>Shaxsiy xabar loyihasi<textarea maxLength={600} rows={4} value={draft.text} onChange={e=>{edit({...draft,text:e.target.value});tell('')}}/></label>
 <div className="tools919"><label>Aloqa sanasi<input type="date" value={draft.date} onChange={e=>{edit({...draft,date:e.target.value});tell('')}}/></label>
 <label>Holat<select value={draft.state} onChange={e=>{edit({...draft,state:e.target.value});tell('')}}>{['Rejada','Bajarildi','Bekor qilindi'].map(v=><option key={v}>{v}</option>)}</select></label>
 <button className="red save919" onClick={store}>Rejani saqlash</button></div>
 <small>Har bir mijoz uchun bitta joriy reja saqlanadi. Xabar yuborishdan oldin mijoz roziligini va taklif shartlarini tekshiring.</small>
 <p role="status">{msg}</p></div>}
 <div className="tools919"><b>{list.length} ta natija</b><button className="link" onClick={()=>{search('');filter('');limit(false);reset()}}>Filtrlarni tozalash</button></div>
 {list.slice(0,max).map(x=><button className="customer919" key={x.i} aria-pressed={x.i===id} onClick={()=>select(x)}><span><b>{x.name}</b><small>{code(x.i)} · {x.last||'Xarid yo‘q'}</small></span><span>{x.group}<small>R {x.R} · F {x.F} · M {x.M}</small></span><span>{fmt(x.net)} so‘m<small>{x.visits} ta chek</small></span><span>{pending(x)?'Bugun bog‘lanish':follow919[x.i]?.state||'Reja tuzish'} →</span></button>)}
 {list.length>max&&<button className="link" onClick={()=>more(max+20)}>Yana ko‘rsatish</button>}
 <details><summary>RFM qanday hisoblanadi?</summary><p>R — oxirgi xarid 0–7, 8–30 yoki 31 kundan uzoq bo‘lsa 3, 2 yoki 1 ball. F — tanlangan davrda 4 va undan ko‘p, 2–3 yoki 1 ta chek uchun 3, 2 yoki 1 ball. M — sof xarid {fmt(vip)} so‘mdan boshlab 3, yarmidan boshlab 2, undan kam bo‘lsa 1 ball. Xarid yo‘q bo‘lsa tegishli ball 0.</p><p>Oxirgi xaridga 30 kundan oshgan mijozlar qayta aloqa guruhiga tushadi. Faol mijozlarda avval VIP chegarasi, keyin cheklar soni tekshiriladi. To‘liq qaytarilgan cheklar va onlayn savdo kiritilmaydi.</p></details>
 <button className="link" onClick={()=>old(!legacy)}>{legacy?'Oddiy hisobotni yopish':'Oddiy CRM hisoboti'}</button>
 {legacy&&<CRM82.Panel React={React} w={w} today={today}/>}
 </article>
}
window.Crm919={Panel,analyze}
