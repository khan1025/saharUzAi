function Audit({React,items}){
 const [q,search]=React.useState(''),[count,more]=React.useState(25)
 const rows=items.filter(x=>String(x).toLowerCase().includes(q.trim().toLowerCase()))
 return <section className="audit924"><h2>Mahalliy amallar · {rows.length}</h2><input type="search" aria-label="Amaldan qidirish" placeholder="Amal yoki chek raqami" value={q} onChange={e=>{search(e.target.value);more(25)}}/>
 {rows.slice(0,count).map((x,i)=><p key={i}>{x}</p>)}{rows.length>count&&<button className="link" onClick={()=>more(count+25)}>Yana ko‘rsatish</button>}
 {!rows.length&&<p>Mos amal yo‘q.</p>}</section>
}
function Guard({React,children,title="Davomat va maosh"}){
 const [ok,set]=React.useState(()=>location.protocol==='file:'||window.admin924?.())
 React.useEffect(()=>{const sync=()=>set(location.protocol==='file:'||window.admin924?.());sync();window.addEventListener('session924',sync);return()=>window.removeEventListener('session924',sync)},[])
 return ok?<>{location.protocol==='file:'&&<p>Mahalliy sinov rejimi. Faqat namuna ma’lumotlaridan foydalaning.</p>}{children}</>:<article className="card"><h2>{title}</h2><p>Bu bo‘lim uchun serverga administrator sifatida kiring.</p><button className="red" onClick={()=>document.querySelector('.sync924').showModal()}>Serverga kirish</button></article>
}
window.Guard924={Audit,Guard}
