import {report,quote} from './suppliers.cjs'
import {plan} from './planning.cjs'
const money=n=>Math.round(n).toLocaleString('en-US').replaceAll(',',' ')+' so‘m'
const total=rows=>rows.reduce((a,b)=>a+b.left,0)
const buckets=['Kechikkan','Bugun','1–7 kun','Keyinroq','Sanasiz']
function Panel({React,w,goods,sites,today,save,pay,view,tab}){
 const {vendors,draft922=[]}=w.accounts
 const [filter,set]=React.useState(''),[item,pick]=React.useState(()=>goods[1]?.active?1:goods.findIndex(g=>g.active)),[qty,count]=React.useState('10'),[branch,site]=React.useState(0),[days,horizon]=React.useState(7),[msg,note]=React.useState('')
 const {debts,prices,rates,issues}=React.useMemo(()=>report(w.accounts,today),[w.accounts,today])
 const demand=React.useMemo(()=>tab===5?plan(w,goods,sites,today,days):null,[w,days,today,tab])
 const row=demand?.rows.find(x=>x.i===item&&x.b===branch)
 const offers=prices.get(item)||[],best=quote(prices,item,+qty)
 const stale=x=>{
  const current=quote(prices,x.i,x.qty,x.v)
  return !goods[x.i]?.active||!sites[x.b]||!current||current.name!==x.name||current.date!==x.date||current.no!==x.no||current.cost!==x.cost||current.sum!==x.sum
 }
 const blocked=draft922.some(stale)
 const selected=debts.filter(b=>!filter||b.bucket===filter)
 function commit(lines){
  note(save({...w,accounts:{...w.accounts,draft922:lines}},'Xarid loyihasi yangilandi','',null)?'Loyiha saqlandi. Firma xabardor qilinmadi.':'Saqlanmadi. Ma’lumotni yangilab tekshiring.')
 }
 function add(v){
  const q=quote(prices,item,+qty,v)
  if(!q)return
  commit([...draft922.filter(x=>x.i!==item||x.b!==branch),{...q,b:branch}])
 }
 function download(){
  const lines=[['Filial','Firma','SKU','Mahsulot','Miqdor','Dona narxi','Jami','Hujjat','Narx sanasi'],...draft922.map(x=>[sites[x.b],x.name,goods[x.i].sku,goods[x.i].name,x.qty,x.cost.toFixed(2),x.sum,x.no,x.date])]
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob(['\ufeff'+lines.map(r=>r.map(v=>Sales79.csv(v)).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}))
  a.download='Sahar-xarid-loyihasi-'+today+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)
 }
 return <article className="card supplier922">
 <div className="banner920"><div><small>FIRMALAR · {today}</small><h2>{tab===5?'Xarid rejasi va narx reytingi':'To‘lov taqvimi'}</h2></div><span>Ochiq qarz · {money(total(debts))}</span></div>
 {issues.length>0&&<p role="alert">{issues.join(' · ')}</p>}
 {tab!==5?<><div className="tiles920">{buckets.filter(k=>k!=='Sanasiz'||debts.some(b=>b.bucket===k)).map(k=><button key={k} aria-pressed={filter===k} onClick={()=>set(filter===k?'':k)}>{k}<strong>{money(total(debts.filter(b=>b.bucket===k)))}</strong></button>)}</div>
 <details open={tab===1||!!filter}><summary>Hujjatlar · {selected.length}</summary>
 {selected.map(b=><div className="job920" key={b.id}><button className="link" onClick={()=>view(3,b.v)}>{vendors[b.v].name} · {b.no}</button><span>{b.due||'Sanasiz'}<small className={b.days<0?'alarm920':''}>{b.days<0?-b.days+' kun kechikkan':b.bucket}</small></span><button className="lite pay922" disabled={b.mismatch} onClick={()=>pay(b)}>{money(b.left)} · To‘lash</button></div>)}</details></>:<>
 <div className="fields922"><label>Filial<select value={branch} onChange={e=>site(+e.target.value)}>{sites.map((x,i)=><option key={i} value={i}>{x}</option>)}</select></label>
 <label>Mahsulot<select value={item} onChange={e=>pick(+e.target.value)}>{goods.map((x,i)=>x.active&&<option key={i} value={i}>{x.name} · {x.sku}</option>)}</select></label>
 <label>Reja<select value={days} onChange={e=>horizon(+e.target.value)}>{[7,14,30].map(n=><option key={n} value={n}>{n} kun</option>)}</select></label>
 <label>Miqdor, dona<input name="qty922" type="number" min="1" value={qty} onChange={e=>count(e.target.value)}/></label></div>
 <p>Yaroqli qoldiq · {row?.stock||0} dona. {row?.checks?'Ko‘chirishdan keyingi xarid ehtiyoji · '+row.order+' dona.':'Mahalliy POS savdo tarixi yo‘q.'}</p>
 {row?.order>0&&!demand.invalid&&<button className="link" onClick={()=>count(String(row.order))}>Tavsiya etilgan miqdorni olish</button>}
 {(!Number.isSafeInteger(+qty)||+qty<1)&&<p role="alert">Musbat butun miqdor kiriting.</p>}
 {!offers.length&&<p>Kirim hujjatlarida narx topilmadi.</p>}
 {offers.map(o=>{const cost=quote(prices,item,+qty,o.v);return <div key={o.v} className="job920"><b>{o.name}<small>{o.no} · {o.date}</small></b><span>{money(o.cost)} / dona<small>{o.age>90?'Eskirgan narx':cost&&best?'Eng arzondan farq · '+money(cost.sum-best.sum):'Narx yoki miqdorni tekshiring'}</small></span><button className="lite add922" disabled={!cost} onClick={()=>add(o.v)}>{cost?money(cost.sum)+' · Tanlash':'Tanlab bo‘lmaydi'}</button></div>})}
 <p>Oxirgi kirim narxlari barcha filiallardan olinadi. 90 kundan eski narxlar tanlanmaydi. Yangi tanlov shu filial va mahsulotning avvalgi qatorini almashtiradi.</p>
 <div className="tools919"><h3>Loyiha · {money(draft922.reduce((a,x)=>a+x.sum,0))}</h3><button disabled={!draft922.length||blocked} className="red export922" onClick={download}>CSV yuklash</button></div>
 {blocked&&<p role="alert">Narx yoki mahsulot o‘zgargan. Belgilangan qatorni yangilang yoki olib tashlang.</p>}
 {draft922.map((x,i)=><div key={i} className="job920"><b className={stale(x)?"alarm920":""}>{stale(x)?"Tekshiring · ":""}{sites[x.b]} · {goods[x.i]?.name||"Mahsulot topilmadi"}<small>{x.name} · {x.date}</small></b><span>{x.qty} dona · {money(x.sum)}</span><button className="link" onClick={()=>commit(draft922.filter((_,j)=>i!==j))}>Qatordan voz kechish</button></div>)}
 <p role="status">{msg}</p>
 <h3>Narx bo‘yicha reyting</h3><p>Har bir mahsulot uchun eng arzon narx firma narxiga bo‘linib, 100 ga ko‘paytiriladi. Ball kamida ikki firma narxi bor mahsulotlar bo‘yicha o‘rtacha hisoblanadi. Yetkazish sifati baholanmaydi.</p>
 {rates.map(r=><div key={r.i} className="job920"><button className="link" onClick={()=>view(3,r.i)}>{r.name}</button><span>{r.scores.length} ta taqqoslash</span><b>{r.score===null?'Ma’lumot yetarli emas':r.score.toFixed(1)+' / 100'}</b></div>)}
 </>}
 </article>
}
window.Supplier922={Panel}
