const fmt=n=>n.toLocaleString('ru-RU')+' so‘m'
export default function Shift({React,edit:x,update,team,sites,list,calc,err,clear}){
 const closing=x.close,shift=closing?team.shifts[x.index]:null
 const site=shift?.b??x.b,prev=closing?null:window.Cashier925.last(team,site)
 const info=closing?calc(shift):null,expected=info?.expected??prev?.counted
 const [notes,set]=React.useState({}),ref=React.useRef(null)
 React.useEffect(()=>{ref.current.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})},[])
 const total=Object.entries(notes).reduce((n,[v,c])=>n+v*c,0)
 const valid=/^\d+$/.test(x.amount)&&+x.amount<=1e12
 const diff=valid&&expected!=null?+x.amount-expected:null
 const reason=closing?'reason':'reason925'
 function change(p){clear('');update({...x,...p})}
 function amount(v){if(v===x.amount)return;change({amount:v,[reason]:''})}
 return <div className="shift934" ref={ref}>
 <header><small>SAHAR.UZ　 /　 {sites[site]}</small>
 <h2>{closing?'Smenani yopish':prev?'Smenani qabul qilish':'Smena ochish'}</h2>
 {closing?<span>{team.staff[shift.id].name} · {info.time} · {shift.sales.length} ta chek</span>:prev?<span>Topshirdi · {prev.worker} · №{team.shifts.indexOf(prev)+1}</span>:null}
 {expected!=null&&<section>{closing?'Kutilgan naqd':'Topshirilgan naqd'}<strong>{fmt(expected)}</strong></section>}</header>
 {closing?<details><summary>Naqd pul hisobi</summary>{[['Boshlang‘ich naqd',shift.opening],['Naqd savdo',info.cashSum],['Boshqa naqd harakatlar',expected-shift.opening-info.cashSum]].map(([k,n])=><div className="line934" key={k}>{k}<b>{fmt(n)}</b></div>)}</details>:
 <label>Qabul qiluvchi kassir<select disabled={!!x.plan} name="cashier" value={x.id} onChange={e=>change({id:+e.target.value})}>{list(site).map(j=><option key={j.i} value={j.i}>{j.name}</option>)}</select></label>}
 <label>{closing?'Sanalgan naqd':'Boshlang‘ich naqd pul'}, so‘m<input inputMode="numeric" type="text" autoComplete="off" name="amount" placeholder="0" value={x.amount} onChange={e=>amount(e.target.value.replace(/\s/g,''))}/></label>
 <div aria-live="polite">{x.amount===''?<small>Summani kiriting yoki kupyuralarni sanang.</small>:!valid?<div className="bad934">Naqd summani 0 dan 1 000 000 000 000 gacha butun so‘mda kiriting.</div>:<div className={diff?'bad934':'ok934'} key={Math.sign(diff)}><span>{diff===null?'Qabul qilinadi':diff===0?'Summa mos':diff<0?'Kamomad':'Ortiqcha'}</span><b>{fmt(Math.abs(diff??+x.amount))}</b></div>}</div>
 {diff!==null&&diff!==0&&<label>{closing?'Farq sababi':'Qabuldagi farq sababi'}<input name={reason} maxLength={100} placeholder="Sababni yozing" value={x[reason]||''} onChange={e=>change({[reason]:e.target.value})}/></label>}
 <details className="count926"><summary>Kupyura va tangalarni sanash</summary>
 <div className="notes934">{[200000,100000,50000,20000,10000,5000,2000,1000,500,200,100,50].map(v=><label key={v}>{v.toLocaleString('ru-RU')}<input inputMode="numeric" type="text" placeholder="0 dona" value={notes[v]??''} onChange={e=>{const c=e.target.value;if(/^\d{0,6}$/.test(c)){const next={...notes,[v]:c};set(next);amount(String(total-v*(notes[v]||0)+v*c))}}}/></label>)}</div>
 <button type="button" className="lite" onClick={e=>{amount(String(total));e.currentTarget.closest('details').open=false}}>Jami {fmt(total)} · Kiritish</button></details>
 {err&&<div role="alert" className="bad934">{err}</div>}
 </div>
}
