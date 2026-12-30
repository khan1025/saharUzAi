const {evaluate}=require('./kpi936.cjs')
const {stamp}=require('./close927.cjs')
const fmt=v=>v.toLocaleString('ru-RU')+' so‘m'
function download(rows,rate,total,sample){
 const text=['SAHAR.UZ · Mukofot taklifi'+(sample?' · NAMUNA':''),'Hisoblangan vaqt · '+stamp(Date.now()),'Har bir yopilgan rejalashtirilgan smenada rejadan oshgan yalpi savdoning '+rate+'%. Qaytarishlar ayrilmagan. Maoshga yozilmagan.','Jami · '+fmt(total)]
 for(const r of rows){
 text.push('',r.name+' · ID '+r.id+' · '+fmt(r.award))
 for(const x of r.lines)text.push('№'+x.num+' · '+stamp(x.start)+' · Reja '+fmt(x.goal)+' · Yalpi '+fmt(x.gross)+' · Mukofot '+fmt(x.award))
 }
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob(['\ufeff',text.join('\n')],{type:'text/plain;charset=utf-8'}))
 a.download='Sahar-mukofot.txt';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
export default function Kpi({React,shifts,staff,sample,sites}){
 const [rate,set]=React.useState(1),[done,mark]=React.useState([]),[pending,filter]=React.useState(false)
 const {rows,alerts,total}=evaluate(shifts,staff,rate)
 const left=alerts.filter(a=>!done.includes(a.key))
 return <div className="k936"><div>
 <div className="prize936"><small>SAHAR.UZ　 /　 KPI</small><h3>Mukofot taklifi</h3><strong>{fmt(total)}</strong>
 <label>Rejadan oshgan qismdan <b>{rate}%</b><input type="range" min="0" max="10" step="0.5" value={rate} onChange={e=>set(+e.target.value)}/></label></div>
 <p>Har bir yopilgan smena alohida hisoblanadi. Yalpi savdodan qaytarishlar ayrilmagan. Taklif maoshga avtomatik qo‘shilmaydi.</p>
 {rows.map(r=><details key={r.id}><summary>{r.name}<b>{fmt(r.award)}</b></summary>
 {r.lines.map(x=><p key={x.num}>№{x.num} · {stamp(x.start)}<br/>Reja {fmt(x.goal)} · Yalpi {fmt(x.gross)}<br/>Mukofot {fmt(x.award)}</p>)}
 <p>{r.open} ta ochiq va {r.unplanned} ta rejasiz smena hisobga kirmadi.</p></details>)}
 {!rows.length&&<p>Smena topilmadi.</p>}
 <button className="red export936" disabled={!rows.some(r=>r.lines.length)} onClick={()=>download(rows,rate,total,sample)}>Taklifni yuklash ↓</button>
 </div><div>
 <h3>Reja bajarilishi</h3>
 {rows.map(r=><div className="progress936" key={r.id}><div>{r.name}<b>{r.goal?Math.floor(1000*r.gross/r.goal)/10+'%':'—'}</b></div>
 {r.goal?<><div className="track935"><i style={{width:Math.min(100,100*r.gross/r.goal)+'%'}}/></div><small>{fmt(r.gross)} / {fmt(r.goal)}</small></>:<small>Rejali yopilgan smena yo‘q</small>}</div>)}
 <h3>Tekshirish uchun · {left.length}</h3>
 <p>Bu belgilar qoidabuzarlikni tasdiqlamaydi. Tekshiruv belgilari shu oyna yopilguncha saqlanadi.</p>
 <button className="link" aria-pressed={pending} onClick={()=>filter(!pending)}>{pending?'Barchasini ko‘rsatish':'Faqat tekshirilmaganlar'}</button>
 {(pending?left:alerts).map(a=><article key={a.key}><b>{a.kind} {a.value!==null&&fmt(a.value)}</b><p>{a.name} · {sites[a.s.b]} · №{a.s.num}<br/>{stamp(a.s.start)} · {a.note||'Izoh yo‘q'}</p>
 {a.kind==="Qaytarish"&&<details><summary>Qaytarish tafsilotlari</summary>{a.s.ops.filter(o=>o.kind==="Qaytarish").map((o,i)=><p key={i}>{o.ref||"Chek raqami yo‘q"} · {fmt(o.amount||0)} · {o.why||"Izoh yo‘q"}</p>)}</details>}
 <button aria-pressed={done.includes(a.key)} onClick={()=>mark(list=>list.includes(a.key)?list.filter(k=>k!==a.key):[...list,a.key])}>{done.includes(a.key)?'✓ Tekshirildi · Bekor qilish':'Tekshirildi deb belgilash'}</button></article>)}
 {!(pending?left:alerts).length&&<p>Tekshiriladigan holat yo‘q.</p>}
 </div></div>
}
