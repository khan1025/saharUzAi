const {day,stamp,seal,daily}=require('./close927.cjs')
const fmt=n=>n.toLocaleString('ru-RU')+' so‘m'
function lines(z){
 return [['Filial',z.site],['Kassir',z.worker],['Topshirgan akkaunt',z.login||'Mahalliy'],['Boshlanish',stamp(z.start)],['Yakun',stamp(z.end)],
 ['Cheklar',z.count],['Tozalangan savatlar',z.cleared],['Yalpi savdo',fmt(z.gross)],['Qaytarilgan',fmt(z.refund)],['Sof savdo',fmt(z.net)],['Naqdsiz sof savdo',fmt(z.otherNet)],
 ['Boshlang‘ich naqd',fmt(z.opening)],['Naqd savdo',fmt(z.cash)],['Naqd qaytarish',fmt(z.cashBack)],['Boshqa naqd kirim',fmt(z.incoming)],['Chiqim va inkassatsiya',fmt(z.outgoing)],
 ['Kutilgan naqd',fmt(z.expected)],['Sanalgan naqd',fmt(z.counted)],['Farq',fmt(z.diff)],['Izoh',z.reason||'—']]
}
function download(z){
 const t=['SAHAR.UZ · Z-hisobot №'+z.num,'Ichki hisobot · Fiskal emas',...lines(z).map(([k,v])=>k+' — '+v)].join('\n')
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob(['\uFEFF',t],{type:'text/plain;charset=utf-8'}));a.download='Sahar-Z-'+day(z.end)+'-'+z.num+'.txt';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
function Daily({React,team}){
 const ops=React.useMemo(()=>{try{return JSON.parse(localStorage.SaharCatalog30).w.ops||[]}catch{return []}},[team])
 const [date,pick]=React.useState(()=>day(Date.now())),[id,select]=React.useState('')
 const {stats:s,grouped,events,closed}=daily(team,id,date,ops)
 const signals=closed.filter(z=>z.diff!==0)
 const advice=signals.map(z=>'№'+z.num+' · '+z.worker+' · '+(z.diff<0?'Kamomad ':'Ortiqcha ')+fmt(Math.abs(z.diff))+' · '+(z.reason||'Sababni tekshiring'))
 if(s.returns)advice.push(s.returns+' ta qaytarish. Asl chek va qaytarish sababini solishtiring.')
 for(const g of grouped)if(g.clears>=3)advice.push(g.who+' · '+g.clears+' ta savat tozalangan. Sabablarini ko‘rib chiqing.')
 return <section className="card day927"><small>SAHAR.UZ · TOSHKENT VAQTI</small><h2>Kunlik kassa nazorati</h2>
 <div className="fields925"><label>Hisobot sanasi<input type="date" value={date} onChange={e=>pick(e.target.value)}/></label>
 <label>Kassir<select value={id} onChange={e=>select(e.target.value)}><option value="">Barcha kassirlar</option>{team.staff.map((x,i)=><option key={i} value={i}>{x.name}</option>)}</select></label></div>
 <div className="stats925">{[['Yalpi savdo',s.gross],['Qaytarishlar',s.refund],['Sof savdo',s.net],['Naqd pul o‘zgarishi',s.cashNet+s.moves]].map(([key,v])=><div key={key}>{key}<strong>{fmt(v)}</strong></div>)}</div>
 <aside><b>SAHAR AI · Qoidalar bo‘yicha tekshiruv</b>{advice.length?advice.map((a,i)=><p key={i}>{a}</p>):<p>{grouped.length||closed.length?'Tekshirilgan qoidalarga ko‘ra ogohlantirish yo‘q.':'Bu sanada yozuv yo‘q.'}</p>}</aside>
 <h3>Kassirlar ko‘rsatkichlari</h3>
 <p>To‘lov vaqti to‘lov oynasi ochilishidan tasdiqlashgacha o‘lchanadi. Qaytarish uni rasmiylashtirgan smenaga kiradi.</p>
 {grouped.map(g=><article key={g.id}><b>{g.who} · {g.count} chek</b><p>Sof savdo {fmt(g.net)} · O‘rtacha chek {fmt(g.avg)}</p><p>To‘lov vaqti {g.timed?g.seconds+' soniya ('+g.timed+' chek)':'o‘lchanmagan'} · Qaytarish {g.returns} · Savat tozalash {g.clears}</p></article>)}
 <h3>Qaytarish va savat tarixi · {events.length}</h3>
 {events.map((x,i)=><article key={i}><b>{x.kind} · {fmt(x.amount)}</b><p>№{x.num} · {x.who} · {x.t} {x.ref&&' · '+x.ref}</p>{x.why}</article>)}
 <h3>Yopilgan smenalar · {closed.length}</h3><p>Z-hisobot yopilish sanasida butun smenani qamrab oladi. Ichki hisobot fiskal hujjat hisoblanmaydi.</p>
 {closed.map(z=><details key={z.num}><summary>№{z.num} · {z.worker} · Farq {fmt(z.diff)}</summary>{lines(z).map(([k,v])=><div key={k} className="pair927"><span>{k}</span><b>{v}</b></div>)}<button className="red" onClick={()=>download(z)}>Z-hisobotni yuklash</button></details>)}
 </section>
}
window.Close927={Daily,seal}
