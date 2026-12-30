const {metrics,leaders}=require('./metrics935.cjs')
const money=n=>n.toLocaleString('ru-RU')+' so‘m'
const duration=n=>Math.floor(n/3600000)+' soat '+Math.floor(n/60000)%60+' daq'
export default function Board({React,now,staff,shifts,all,id,select,busy}){
 const [key,sort]=React.useState('net')
 const s=metrics(shifts,now),rows=leaders(all,staff,now,key)
 const max=Math.max(1,...rows.map(r=>Math.abs(r[key])))
 const show=(k,n)=>k==='count'?n+' chek':k==='ms'?duration(n):money(n)
 return <div className="board935"><div>
 <div className="hero935" aria-live="polite"><small>{staff[id]?.name||'Barcha kassirlar'} · {shifts.length} ta smena</small>
 <div>Sof savdo</div><strong>{money(s.net)}</strong>
 <footer><span>Yalpi savdo<b>{money(s.gross)}</b></span><span>Qaytarilgan<b>{money(s.refund)}</b></span></footer></div>
 <div className="grid935">{[['Smenadagi vaqt',duration(s.ms)],['Cheklar',s.count+' ta'],['O‘rtacha chek',money(s.avg)],['Soatiga sof savdo',s.hour===null?'—':money(s.hour)],['Kamomad',money(s.short)],['Ortiqcha',money(s.extra)]].map(([k,v])=><div key={k}>{k}<b>{v}</b></div>)}</div>
 <p className="note935">O‘rtacha chek yalpi savdodan hisoblanadi. Qaytarish uni rasmiylashtirgan smenaga kiradi. Qabul va yopilish farqlari alohida qayd etiladi.</p>
 </div><div><h3>Kassirlar reytingi</h3>
 <div className="sort935">{[['net','Sof savdo'],['gross','Yalpi'],['count','Cheklar'],['ms','Vaqt']].map(([k,v])=><button key={k} aria-pressed={key===k} onClick={()=>sort(k)}>{v}</button>)}</div>
 {rows.map((r,i)=><button className="rank935" key={r.id} disabled={busy} aria-pressed={String(r.id)===id} onClick={()=>select(String(r.id)===id?'':String(r.id))}>
 <span>{i+1}</span><div><div><b>{r.name}</b><strong>{show(key,r[key])}</strong></div>
 <div className="track935"><i key={key} style={{width:Math.abs(r[key])*100/max+'%',background:r[key]<0?'#c0522e':undefined}}/></div>
 <small>{duration(r.ms)} · {r.count} chek {r.active>0&&' · Smenada'}</small></div></button>)}
 {!rows.length&&<p>Bu davrda smena topilmadi.</p>}
 {id!==''&&<button className="link" disabled={busy} onClick={()=>select('')}>Barcha kassirlarni ko‘rish</button>}
 </div></div>
}
