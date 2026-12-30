import {plan,compare} from './planning.cjs'
const fmt=n=>Number.isFinite(n)?n.toLocaleString('en-US').replaceAll(',',' '):'—'
const money=n=>fmt(n)+' so‘m'
const margin=g=>g.price>0?((g.price-g.cost)*100/g.price).toFixed(1)+'%':'—'
function Prices({React,list,edit}){
 const loss=list.filter(g=>g.price<g.cost),zero=list.filter(g=>g.price===g.cost)
 const [mode,set]=React.useState('loss')
 return <details className="price918"><summary>Narx nazorati · {loss.length} ta zarariga · {zero.length} ta foydasiz</summary>
 <p>Katalogdagi tannarx asosida. Marja sotuv narxiga nisbatan hisoblanadi.</p>
 <select aria-label="Marja bo‘yicha" value={mode} onChange={e=>set(e.target.value)}><option value="loss">Zarariga va foydasiz</option><option value="all">Barcha natijalar</option></select>
 <div className="scroll918"><table><thead><tr>{['Mahsulot','Tannarx','Narx','Birlik foydasi','Marja'].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{list.filter(g=>mode==='all'||g.price<=g.cost).map(g=><tr key={g.id}><td><button className="link" onClick={()=>edit(g)}>{g.name}</button></td><td>{fmt(g.cost)}</td><td>{fmt(g.price)}</td><td className={g.price<g.cost?'red918':''}>{fmt(g.price-g.cost)}</td><td>{margin(g)}</td></tr>)}</tbody></table></div>
 {!loss.length&&!zero.length&&mode==='loss'&&<p>Tanlangan ro‘yxatda zarariga yoki foydasiz mahsulot yo‘q.</p>}
 </details>
}
const moves=r=>r.moves.map(x=>x.site+' → '+r.site+' · '+x.qty+' dona').join(', ')
function action(r){
 return [r.bad?'Partiyani tekshiring':'',r.expired?r.expired+' dona ajratilsin':'',r.loss?'Narx tannarxdan past':'',r.soon?(r.discount?r.soon+' dona · '+r.discount+'% gacha sinov chegirmasi':'Muddatni tekshiring, avval shu partiyani soting'):'',moves(r),r.order?'Xarid · '+r.order+' dona':'',r.slow?(r.checks?'Sekin sotuv':'30 kunda sotuv qayd etilmagan'):''].filter(Boolean).join(' / ')||'Kuzatish'
}
function download(rows,horizon,today){
 const lines=[['Sana','Reja (kun)','Filial','SKU','Shtrixkod','Mahsulot','Qoldiq','Sof sotuv (30 kun)','Ko‘chirish','Xarid (dona)','Katalog tannarxi','Xarid qiymati','Izoh'],...rows.map(r=>[today,horizon,r.site,r.g.sku,r.g.barcode,r.g.name,r.stock,r.sold,moves(r),r.order,r.g.cost,r.order*r.g.cost,action(r)])]
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob(['\ufeff'+lines.map(row=>row.map(x=>Sales79.csv(x??'')).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}))
 a.download='Sahar-xarid-'+today+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
}
function Panel({React,w,goods,branches,today,branch,choose}){
 const [days,set]=React.useState(7),[q,query]=React.useState(''),[tab,show]=React.useState('all'),[remote,save]=React.useState(null),[info,note]=React.useState(''),[busy,wait]=React.useState(false)
 const {rows,invalid}=React.useMemo(()=>plan(w,goods,branches,today,days),[w,goods,branches,today,days])
 const filtered=rows.filter(r=>(branch<0||r.b===branch)&&(r.g.active||r.stock||r.expired)&&[r.g.name,r.g.sku,r.g.barcode,r.site].some(x=>String(x??'').toLowerCase().includes(q.trim().toLowerCase())))
 const result=remote?compare(remote,filtered):filtered
 const tabs=[['all','Hammasi',()=>true],['buy','Xarid',r=>r.order],['move','Ko‘chirish',r=>r.moves.length],['expiry','Muddat',r=>r.expired||r.soon],['slow','Sekin sotuv',r=>r.slow&&r.checks>0],['silent','Sotuv yo‘q',r=>r.stock>0&&!r.checks],['loss','Zarar',r=>r.loss],...(remote?[['diff','Server farqi',r=>r.reason!=='Mos']]:[])]
 const list=result.filter((tabs.find(t=>t[0]===tab)||tabs[0])[2])
 const draft=list.filter(r=>r.need)
 async function refresh(){
 wait(true);save(null);show('all')
 try{save(await window.readStock918());note('Serverdan olindi · '+new Date().toLocaleTimeString('uz-UZ',{timeZone:'Asia/Tashkent'})+' · Jismoniy qoldiq muddati o‘tgan tovarni ham qamraydi.')}
 catch(e){note(e.message)}finally{wait(false)}
 }
 return <article className="card stock918">
 <div className="head918"><div><small>OMBOR · 30 KUNLIK POS SAVDOSI</small><h2>Xarid va taqsimot</h2></div>
 <select value={branch} aria-label="Reja filiali" onChange={e=>choose(+e.target.value)}><option value="-1">Barcha filiallar</option>{branches.map((site,i)=><option key={i} value={i}>{site}</option>)}</select><select value={days} aria-label="Reja muddati" onChange={e=>set(+e.target.value)}>{[7,14,30].map(x=><option key={x} value={x}>{x} kunlik reja</option>)}</select></div>
 <div className="controls918"><input type="search" aria-label="Rejadan izlash" placeholder="Mahsulot, shtrixkod, SKU yoki filial" value={q} onChange={e=>query(e.target.value)}/><button className="lite" disabled={busy} onClick={refresh}>{busy?'Tekshirilmoqda…':'Server bilan solishtirish'}</button></div>
 {info&&<p role="status">{info}</p>}
 {invalid>0&&<p className="red918" role="alert">{invalid} ta yozuvda xato bor. Xarid qilishdan avval ma’lumotlarni tekshiring.</p>}
 <div className="pills918">{tabs.map(([id,name,test])=><button key={id} aria-pressed={id===tab} onClick={()=>show(id)}>{name} · {result.filter(test).length}</button>)}</div>
 <div className="scroll918"><table><thead><tr>{['Mahsulot / filial','Yaroqli','Sof sotuv','Yetadi','Tavsiya',...(remote?['Server qoldig‘i / narxi']:[])].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{list.map(r=><tr key={r.b+':'+r.i}><td><b>{r.g.name}</b><small>{r.site} · {r.g.sku}</small></td><td>{fmt(r.stock)}</td><td>{fmt(r.sold)}</td><td>{r.cover==null?'—':r.cover+' kun'}</td><td className={r.loss||r.expired?'red918':''}>{action(r)}</td>{remote&&<td>{fmt(r.remote)} / {fmt(r.serverPrice)}<small>{r.reason}</small></td>}</tr>)}</tbody></table></div>
 {!list.length&&<p>Mos mahsulot topilmadi.</p>}
 {!w.receipts?.length&&<p>Mahalliy POS cheklari yo‘q. Sotuv qayd etilgach, xarid ehtiyoji hisoblanadi.</p>}
 <div className="end918"><b>Xarid loyihasi · {money(draft.reduce((s,r)=>s+r.order*r.g.cost,0))}</b><button className="red" disabled={!draft.length||!!invalid} onClick={()=>download(draft,days,today)}>CSV yuklash</button></div>
 <details><summary>Hisoblash va cheklovlar</summary><p>Mahalliy POS savdosidan qaytarishlar ayrilib, 30 kunga bo‘linadi. Sotuv tarixi qisqa bo‘lsa, ehtiyoj past baholanishi mumkin. Muddati o‘tgan partiyalar qoldiqdan chiqariladi. Bugun va keyingi 7 kunda muddati tugaydigan mahsulotlarni tekshiring.</p><p>Avval boshqa filialning reja davriga yetadigan ortiqcha zaxirasi ajratiladi. Qolgani katalog tannarxida xaridga yoziladi. Chegirma hisobida o‘rtacha tannarx ishlatiladi. Har bir partiya narxi va yaroqliligini alohida tekshiring. Bu tavsiyalar hech qanday amalni avtomatik bajarmaydi.</p></details>
 </article>
}
window.Stock918={Prices,Panel}
