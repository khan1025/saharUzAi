const fmt=n=>Math.round(n).toLocaleString('en-US').replaceAll(',',' ')+' so‘m'
const sum=(rows,f)=>rows.reduce((t,x)=>t+f(x),0)
const valid=v=>/^\d+$/.test(v)&&Number.isSafeInteger(+v)&&+v<=1e12
function Grid({React,items}){
 return <div className="fgrid917">{items.map(([title,n])=><div key={title}>{title}<strong>{fmt(n)}</strong></div>)}</div>
}
function Profit({React,s,prev,rows}){
 const returned=rows.filter(x=>x.refund)
 const difference=s.profit-prev.profit
 return <section className="f917 card">
 <div className="row"><h2>Sinov modeli · Foyda tahlili</h2><b className={difference<0?'loss917':''}>{difference>0?'+':''}{fmt(difference)} · oldingi davrga nisbatan</b></div>
 <Grid React={React} items={[[ "Qaytarishdan oldingi savdo",sum(rows.filter(x=>!x.refund),x=>x.total)],["Qaytarishlar · "+returned.length,-sum(returned,x=>x.total)],["Qaytarishdan keyingi tushum",s.sales],["Hisoblangan sof foyda",s.profit]]}/>
 <div className="explain917"><div><b>Taxminiy xarajatlar · {fmt(s.exp-s.manual)}</b><p>Hisob har bir chekdan taxminan 10% ajratadi. Qaytarishlar hisobga olinadi.</p></div><div><b>Kiritilgan xarajatlar · {fmt(s.manual)}</b><p>Bu summa qo‘shimcha ayriladi. Ijara, ish haqi va kommunal to‘lovlar takrorlanmaganini tekshiring.</p></div></div>
 </section>
}
function Count({React,value,set,expected}){
 const [notes,edit]=React.useState({})
 const units=[200000,100000,50000,20000,10000,5000,2000,1000,500,200,100,50]
 const diff=Number(value)-expected
 function update(u,v){
 const next={...notes,[u]:v}
 edit(next)
 const vals=Object.values(next).filter(Boolean)
 set(vals.length&&vals.every(valid)?String(sum(units,d=>d*Number(next[d]||0))):'')
 }
 return <section className="f917 count917">
 <label>Naqd pulni sanash<input name="count917" type="text" inputMode="numeric" placeholder="Sanab chiqilgan summa" value={value} onChange={e=>{edit({});set(e.target.value)}}/></label>
 <details><summary>Banknot va tangalar bo‘yicha sanash</summary>
 <div className="notes917">{units.map(d=><label key={d}>{fmt(d)}<input aria-label={d+' so‘mlik soni'} type="text" inputMode="numeric" maxLength={7} placeholder="0 dona" value={notes[d]||''} onChange={e=>update(d,e.target.value)}/></label>)}</div>
 <button className="link" onClick={()=>{edit({});set('')}}>Sanoqni tozalash</button></details>
 <div aria-live="polite">{Object.values(notes).some(v=>v&&!valid(v))?<p role="alert">Dona sonini butun musbat son yoki nol bilan kiriting.</p>:value!==''&&(!valid(value)?<p role="alert">0 dan 1 000 000 000 000 gacha butun summa kiriting.</p>:<b className={diff?'loss917':'ok917'}>{diff===0?'Kassa mos':(diff<0?'Kamomad · ':'Ortiqcha · ')+fmt(Math.abs(diff))}</b>)}</div>
 <small>Sanoq smenani yopmaydi. Bo‘lim yoki filial almashganda tozalanadi.</small>
 </section>
}
function download(rows,site){
 const table=[['Filial','Sana','Vaqt','Hujjat','Amal','Summa','Naqd o‘zgarishi','Kassir','Izoh','Tasdiqladi'],...rows.map(x=>[x.site||site,x.date,x.t,x.no,x.kind,x.amount,x.delta||0,x.operator,x.why,x.approvedBy])]
 const text=table.map(r=>r.map(v=>Sales79.csv(v??'')).join(';')).join('\r\n')
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob(['\ufeff',text],{type:'text/csv;charset=utf-8'}))
 a.download='Sahar-kassa.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
function Journal({React,rows,kind,change,clear,site}){
 const incoming=sum(rows,x=>Math.max(0,x.delta||0)),outgoing=sum(rows,x=>Math.max(0,-x.delta||0))
 return <section className="f917 journal917">
 <div className="tools917"><select aria-label="Amal turi" value={kind} onChange={e=>change(e.target.value)}><option value="">Barcha amallar</option>{['Savdo','Naqd kirim','Inkassatsiya','Xarajat','Boshqa xarajat','Qaytarish','Ariza'].map(k=><option key={k}>{k}</option>)}</select>
 <button className="link" onClick={clear}>Filtrni tozalash</button><button className="lite" disabled={!rows.length} onClick={()=>download(rows,site)}>CSV yuklash</button></div>
 <Grid React={React} items={[['Naqd kirim va savdo',incoming],['Naqd chiqim',outgoing],['Naqd o‘zgarishi',incoming-outgoing]]}/>
 <small>{rows.length?'Faqat tanlangan amallar. Smena boshidagi pul kiritilmagan.':'Mos amal topilmadi.'}</small>
 </section>
}
window.Finance917={Profit,Journal,Count,valid}
