import {local,stamp,validate,amount,calculate} from './hours.cjs'
const money=n=>n==null?'—':n.toLocaleString('en-US').replaceAll(',',' ')+' so‘m'
const duration=ms=>Math.floor(ms/3600000)+' soat '+Math.floor(ms/60000)%60+' daq'
function Editor({React,team,row,month,commit}){
 const use=React.useState
 const {id,pay,person}=row
 const [rate,set]=use(pay.rate??''),[bonus,award]=use(pay.bonus??0),[note,why]=use(pay.note||''),[from,start]=use(''),[to,end]=use(''),[reason,explain]=use(''),[err,error]=use(''),[remove,ask]=use(null)
 const top=React.useRef(null)
 React.useEffect(()=>{top.current?.scrollIntoView({block:'start'})},[])
 function savePay(){
 if(!amount(rate)||+rate<1||!amount(bonus)||+bonus&&!note.trim())return error('Soatbay haq musbat, mukofot nol yoki musbat butun so‘m bo‘lsin. Mukofot sababini yozing.')
 const rates=team.rates923||{}
 if(commit({...team,rates923:{...rates,[month]:{...rates[month],[id]:{rate:+rate,bonus:+bonus,note:note.trim()}}}},person.name+' · '+month+' · Tarif saqlandi',id))error('')
 }
 function add(){
 const x=stamp(from),y=stamp(to),problem=validate(team,id,x,y,Date.now())
 if(problem)return error(problem)
 if(from.slice(0,7)!==month||!reason.trim())return error('Ish tanlangan oyda boshlanishi va izoh yozilishi kerak.')
 if(commit({...team,work923:[...(team.work923||[]),{id,b:person.b,start:x,end:y,reason:reason.trim()}]},person.name+' · Ish vaqti qo‘shildi',id)){error('');start('');end('');explain('');ask(null)}
 }
 return <div className="edit923" ref={top}>
 <h3>{person.name} · {month}</h3>
 <div className="tiles923">{[['Ish kunlari',row.days],['Yopilgan vaqt',duration(row.ms)],['Asosiy haq',money(row.base)],['Mukofot bilan',money(row.sum)]].map(([k,v])=><div key={k}>{k}<b>{v}</b></div>)}</div>
 <p>Rejali smenalar · {row.planned}　 Kech ochilgan · {row.late}　 Reja bo‘yicha ochilmagan · {row.missed}</p>
 <p>Cheklar · {row.checks}　 Yalpi savdo · {money(row.total)}　 Mutlaq kassa farqi · {money(row.variance)}</p>
 <p>O‘rtacha chek · {money(row.avg)}　 Kassa soatiga savdo · {money(row.perHour)}　 Savdo rejasi · {row.goalPct==null?'—':row.goalPct+'%'}</p>
 <p>Hisobdan tashqari · {row.open} ochiq va {row.demo} sinov smenasi.</p>
 {row.conflict&&<p role="alert">Vaqtlar kesishgan yoki sana noto‘g‘ri. Hisoblash to‘xtatildi.</p>}
 <div className="inputs923"><label>Soatbay haq, so‘m<input name="rate923" type="number" value={rate} onChange={e=>set(e.target.value)}/></label><label>Oylik mukofot, so‘m<input name="bonus923" type="number" value={bonus} onChange={e=>award(e.target.value)}/></label><label>Mukofot sababi<input name="note923" maxLength={140} value={note} onChange={e=>why(e.target.value)}/></label><button className="red save923" onClick={savePay}>Tarifni saqlash</button></div>
 <details className="manual923"><summary>Ish vaqtini qo‘lda kiritish</summary>
 <div className="inputs923"><label>Boshlanish<input name="from923" type="datetime-local" value={from} onChange={e=>start(e.target.value)}/></label><label>Tugash<input name="to923" type="datetime-local" value={to} onChange={e=>end(e.target.value)}/></label><label>Bajarilgan ish<input name="reason923" maxLength={140} value={reason} onChange={e=>explain(e.target.value)}/></label><button className="lite add923" onClick={add}>Vaqtni qo‘shish</button></div></details>
 {err&&<p role="alert">{err}</p>}
 {row.logs.map(x=><div key={x.manual+'-'+x.index} className="job920"><span>{local(x.start).replace('T',' ')} → {local(x.end).replace('T',' ')}</span><span>{duration(x.end-x.start)}<small>{x.manual?x.reason:'Kassa smenasi'}</small></span>{x.manual&&(remove===x.index?<div className="tools919"><button className="link" onClick={()=>ask(null)}>Ortga</button><button className="red" onClick={()=>{if(commit({...team,work923:team.work923.filter((_,i)=>i!==x.index)},person.name+' · Qo‘lda kiritilgan vaqt olib tashlandi',id))ask(null)}}>Tasdiqlash</button></div>:<button className="link" onClick={()=>ask(x.index)}>Qaydni olib tashlash</button>)}</div>)}
 </div>
}
function Panel({React,team,commit,sites}){
 const [month,change]=React.useState(local(Date.now()).slice(0,7)),[branch,site]=React.useState(-1),[id,select]=React.useState(null),[q,search]=React.useState('')
 const rows=calculate(team,month,Date.now()).filter(r=>(branch<0||r.person.b===branch)&&r.person.name.toLowerCase().includes(q.toLowerCase().trim()))
 const current=rows.find(x=>x.id===id),ready=rows.filter(r=>r.sum!=null)
 function csv(){
 const lines=[['Oy','Xodim','Joriy filial','Kun','Daqiqa','Soatbay haq','Asosiy haq','Mukofot','Hisoblangan','Chek','Yalpi savdo','O‘rtacha chek','Kassa soatiga savdo','Savdo rejasi %','Kech ochilgan','Ochilmagan reja','Holat'],...rows.map(r=>[month,r.person.name,sites[r.person.b],r.days,Math.floor(r.ms/60000),r.pay.rate??'',r.base??'',r.pay.bonus??'',r.sum??'',r.checks,r.total,r.avg??"",r.perHour??"",r.goalPct??"",r.late,r.missed,r.conflict?'Tekshiring':r.sum==null?'Tarif yo‘q':'Loyiha'])]
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob(['\ufeff'+lines.map(r=>r.map(x=>Sales79.csv(x)).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}));a.download='Sahar-davomat-'+month+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)
 }
 return <article className="card staff923"><div className="banner920"><div><small>JAMOA · TOSHKENT VAQTI</small><h2>Davomat va ish haqi</h2></div><span>{money(ready.reduce((s,r)=>s+r.sum,0))} · {ready.length}/{rows.length} xodim hisoblandi</span></div>
 <div className="inputs923"><label>Hisob oyi<input type="month" value={month} onChange={e=>{if(/^\d{4}-(0[1-9]|1[012])$/.test(e.target.value))change(e.target.value)}}/></label><label>Joriy filial<select value={branch} onChange={e=>{site(+e.target.value);select(null)}}><option value="-1">Barcha filiallar</option>{sites.map((x,i)=><option key={i} value={i}>{x}</option>)}</select></label><label>Ism bo‘yicha qidirish<input type="search" value={q} onChange={e=>{search(e.target.value);select(null)}}/></label><button className="lite export923" disabled={!rows.length} onClick={csv}>CSV yuklash</button></div>
 <p>Faqat yopilgan kassa smenalari va qo‘lda qayd etilgan vaqt. Sinov smenalari kirmaydi. Summalar to‘lov loyihasi, soliq va ushlanmalar hisoblanmagan.</p>
 {current&&<Editor key={month+'-'+id} {...{React,team,month,commit}} row={current}/>}
 {rows.map(r=><button key={r.id} className="person923" aria-pressed={r.id===id} onClick={()=>select(id===r.id?null:r.id)}><b>{r.person.name}<small>{sites[r.person.b]}</small></b><span>{r.days} kun · {duration(r.ms)}</span><span>{r.checks} chek</span><b>{r.conflict?'Tekshiring':r.sum==null?'Tarif kiriting':money(r.sum)} →</b></button>)}
 {!rows.length&&<p>Xodim topilmadi.</p>}
 <details><summary>Hisoblash tartibi</summary><p>Hisobda oydagi aniq ish vaqti soatbay tarifga ko‘paytirilib, butun so‘mga yaxlitlanadi va mukofot bir marta qo‘shiladi. Ekranda to‘liq daqiqalar ko‘rsatiladi. Oy chegarasidagi vaqt ikki oyga taqsimlanadi. Smena savdosi va cheklar ochilgan oyga yoziladi. Soatlik savdo yopilgan kassa smenalarining to‘liq vaqtiga bo‘linadi. Reja bajarilishi maqsad kiritilgan smenalardan olinadi. Savdo qaytimlardan oldin ko‘rsatiladi. Filtr xodimning joriy filialiga qaraydi. Kassa farqi maoshdan ayrilmaydi.</p></details>
 </article>
}
window.Staff923={Panel}
