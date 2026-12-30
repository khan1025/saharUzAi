import {classify,forecast} from './matrix.cjs'
const fmt=n=>n.toLocaleString('en-US').replaceAll(',',' ')
function Panel({React,products,data,days,branch,history,period,site,localData}){
 const [key,set]=React.useState(''),[q,search]=React.useState('')
 const [local,toggle]=React.useState(false)
 const pos=React.useMemo(()=>local?localData():null,[local,localData])
 if(pos){products=pos.products;data=pos.data;history=pos.history}
 const rows=classify(products,data,days)
 const estimate=React.useMemo(()=>forecast(history,branch),[history,branch])
 const matches=(p,k)=>!k||k==='loss'&&p.profit<0||k==='other'&&(p.abc==='—'||p.xyz==='—')||p.abc+p.xyz===k
 const list=rows.filter(p=>matches(p,key)&&[p.name,p.sku,p.barcode].some(x=>String(x||'').toLowerCase().includes(q.toLowerCase().trim())))
 function csv(){
 const lines=[['Manba','Filial','Davr','SKU','Mahsulot','Tushum','Yalpi foyda','ABC','XYZ','Ulush %','CV %','Keyingi 7 kun, dona','Tavsiya'],...list.map(p=>[local?"Mahalliy POS":"Sinov savdolari bilan",site,period,p.sku,p.name,p.v,p.profit,p.abc,p.xyz,p.share.toFixed(2),p.cv===null?'':(p.cv*100).toFixed(2),estimate?.qty(p.i)??'',p.advice])]
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob(['\ufeff'+lines.map(row=>row.map(Sales79.csv).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}))
 a.download='Sahar-ABC-XYZ.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)
 }
 return <article className="card analytics921">
 <div className="band921"><div><small>{site} · {period}</small><h2>Mahsulotlar tahlili</h2></div><div>Keyingi 7 kun · tushum prognozi<strong>{estimate?fmt(estimate.sales)+' so‘m':'Tarix yetarli emas'}</strong></div></div>
 <div className="filters921"><label>Tahlil manbasi <select aria-label="Tahlil manbasi" value={local?'pos':'all'} onChange={e=>{toggle(e.target.value==='pos');set('');search('')}}><option value="all">Sinov savdolari bilan</option><option value="pos">Faqat mahalliy POS</option></select></label></div>
 <p>{local?'Faqat ushbu jadval va prognozga mahalliy POS cheklari va qaytarishlari kiritilgan.':'Sinov savdolari ham kiritilgan.'} Prognoz tanlangan filialning oxirgi 28 to‘liq kuniga asoslanadi.</p>
 {local&&!pos.count&&<p role="status">Davrda mahalliy POS yozuvi yo‘q. Mahsulot guruhlari aniqlanmadi.</p>}
 <div className="grid921">{['A','B','C'].flatMap(a=>['X','Y','Z'].map(b=>{
 const id=a+b,group=rows.filter(p=>matches(p,id))
 return <button key={id} disabled={!group.length} aria-pressed={key===id} onClick={()=>set(key===id?'':id)}><b>{id}</b><span>{group.length} ta</span><small>{group.reduce((s,p)=>s+p.share,0).toFixed(1)}%</small></button>
 }))}</div>
 {days<7&&<p>XYZ uchun kamida 7 kunlik davrni tanlang. ABC natijalari jadvalda ko‘rinadi.</p>}
 <div className="filters921"><input aria-label="Tahlildan qidirish" type="search" placeholder="Mahsulot, SKU, shtrixkod" value={q} onChange={e=>search(e.target.value)}/>
 <button className="lite" onClick={()=>{set('');search('')}}>Barchasi</button>
 <button className="lite" aria-pressed={key==='loss'} onClick={()=>set('loss')}>Zarar · {rows.filter(x=>x.profit<0).length}</button>
 <button className="lite" aria-pressed={key==='other'} onClick={()=>set('other')}>To‘liq baholanmagan</button>
 <button className="red export921" disabled={!list.length} onClick={csv}>CSV yuklash</button></div>
 <b>{list.length} mahsulot · Yalpi foyda {fmt(list.reduce((s,p)=>s+p.profit,0))} so‘m</b>
 <div className="scroll918"><table><thead><tr>{['Mahsulot','Guruh','Ulush','Yalpi foyda','Marja','7 kunlik prognoz','Tavsiya'].map(x=><th key={x}>{x}</th>)}</tr></thead>
 <tbody>{list.map(p=><tr key={p.i}><td><b>{p.name}</b><small>{p.sku}</small></td><td>{p.abc}{p.xyz}</td><td>{p.share.toFixed(1)}%</td><td className={p.profit<0?'red918':''}>{fmt(p.profit)}</td><td>{p.v>0?(100*p.profit/p.v).toFixed(1)+'%':'—'}</td><td>{estimate?fmt(estimate.qty(p.i))+' dona':'—'}</td><td>{p.advice}</td></tr>)}</tbody></table></div>
 <details><summary>Hisoblash usuli</summary><p>ABC ijobiy sof tushum bo‘yicha tartiblanadi. Yig‘indi 80% ga yetguncha A, 95% ga yetguncha B, qolganlari C. Teng tushumlar bir guruhda. Katakdagi foiz barcha mahsulotlar ijobiy tushumidagi ulushni ko‘rsatadi.</p>
 <p>XYZ kunlik sof sotilgan miqdorning standart og‘ishini o‘rtachaga bo‘ladi. Manfiy kunlar nol hisoblanadi. X 25% gacha, Y 50% gacha, Z 50% dan yuqori. Yalpi foyda yetkazish va umumiy xarajatlardan oldin hisoblanadi.</p>
 <p>To‘rt haftaga eng yangisidan boshlab 40%, 30%, 20%, 10% vazn beriladi. Biror kun cheksiz bo‘lsa, prognoz berilmaydi. Aksiyalar, bayramlar va mahsulot tugagan kunlar uchun tuzatish yo‘q.</p></details>
 </article>
}
window.Analytic921={Panel}
