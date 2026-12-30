panel.className='sync924'
panel.innerHTML=`<header><div><small>SAHAR.UZ · TIZIM</small><h2>Server va zaxira</h2></div><button data-a="close" aria-label="Yopish">×</button></header>
<section data-form><input data-user autocomplete="username" value="admin" aria-label="Foydalanuvchi"><input type="password" autocomplete="current-password" placeholder="Parol" aria-label="Admin paroli"><button data-a="login">Kirish</button></section>
<section data-session hidden><b data-who></b><button data-a="logout">Sessiyadan chiqish</button></section>
<p role="status" aria-live="polite"></p>
<div data-admin hidden><h3>Server nusxasi</h3><section><button data-a="read">Server holati</button><button data-a="save">Nusxani yuborish</button><button data-a="auto">Avto sinxronizatsiya</button></section>
<section><button data-a="restore">Serverdan tiklash</button><button data-a="history">Versiyalar tarixi</button></section>
<div data-history></div><div data-preview hidden></div></div>
<h3>Mahalliy ma’lumot</h3><p>JSON nusxada mijozlar va ish haqi ma’lumotlari bo‘lishi mumkin. Faylni himoyalangan joyda saqlang. Chiqish brauzerdagi yozuvlarni o‘chirmaydi.</p>
<button data-a="backup">Mahalliy zaxira</button>`
const el924=s=>panel.querySelector(s)
let user924='',role924='',until924=0,preview924=null
function clear924(){
 preview924=null
 el924('[data-preview]').replaceChildren()
 el924('[data-preview]').hidden=true
}
function reset924(){
 token='';user924='';role924='';until924=0;revision=null;serverData=null;baseline=null;auto=false
 clear924();el924('[data-history]').replaceChildren()
 el924('input[type=password]').value=''
 render924()
}
function render924(){
 window.dispatchEvent(new Event("session924"))
 const seconds=Math.ceil((until924-Date.now())/1000)
 if(token&&seconds<=0){reset924();say('Sessiya tugadi. Qayta kiring.');return}
 el924('[data-session]').hidden=!token
 el924('[data-form]').hidden=!!token
 el924('[data-admin]').hidden=role924!=='ADMIN'
 el924('[data-who]').textContent=token?user924+' · '+role924+' · '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0'):''
 el924('[data-a=auto]').textContent=auto?'Avto sinxronizatsiyani to‘xtatish':'Avto sinxronizatsiya'
 el924('[data-a=backup]').disabled=location.protocol!=='file:'&&role924!=='ADMIN'
}
panel.addEventListener('close',()=>{el924('input[type=password]').value='';clear924()})
function describe924(v){
 return '№'+v.revision+' · '+(v.saved_by||'Muallif noma’lum')+(v.changed_at?' · '+new Date(v.changed_at).toLocaleString('uz-UZ',{timeZone:'Asia/Tashkent'}):'')
}
function line924(parent,tag,text,action){
 const e=document.createElement(tag);e.textContent=text;if(action)e.dataset.a=action
 parent.append(e);return e
}
// PostgreSQL jsonb may reorder object keys. Array order remains significant.
function normalized924(value){
 if(Array.isArray(value))return value.map(normalized924)
 if(value && typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[k,normalized924(value[k])]))
 return value
}
function previewVersion924(snapshot){
 const remote=JSON.parse(snapshot.data)
 if(!remote||typeof remote!=='object'||Array.isArray(remote)||!Object.keys(remote).length)throw Error('Nusxa bo‘sh.')
 for(const [key,value] of Object.entries(remote))if(!allowed(key)||!value||typeof value!=='object'||Array.isArray(value))throw Error('Nusxadagi yozuv noto‘g‘ri.')
 const local=collect()
 const box=el924('[data-preview]');box.hidden=false
 line924(box,'h3','Tiklashdan oldin · '+describe924(snapshot))
 const keys=new Set([...Object.keys(local),...Object.keys(remote)])
 let changed=0
 for(const k of keys){
  const same=JSON.stringify(normalized924(local[k]))===JSON.stringify(normalized924(remote[k]))
  if(!same&&remote[k])changed++
  line924(box,'p',k+' · '+(same?'Bir xil':!remote[k]?'Faqat mahalliy, saqlanadi':!local[k]?'Qo‘shiladi':'Almashadi'))
 }
 if(!changed){say('Tiklanadigan o‘zgarish yo‘q.');return}
 preview924={revision:snapshot.revision,local:JSON.stringify(local),remote,backed:false}
 line924(box,'p','Ochiq oynalardagi saqlanmagan tahrirlar yo‘qolishi mumkin. Avval ularni saqlang.')
 line924(box,'button','1. Hozirgi nusxani yuklash','before')
 line924(box,'button','2. Mahalliy yozuvlarni tiklash','apply').disabled=true
 say('Avto sinxronizatsiya to‘xtatildi. Serverdagi yozuvlar o‘zgarmaydi.')
}
async function action924(a,button){
 if(a==='backup'){if(location.protocol!=='file:'&&role924!=='ADMIN')throw Error('Admin sifatida kiring.');download(collect());say('Yuklash boshlandi.');return}
 if(a==='logout'){reset924();say('Brauzer sessiyasi tugatildi.');return}
 if(location.protocol==='file:')throw Error('Server uchun Spring Boot orqali oching.')
 if(a==='login'){
  const input=el924('input[type=password]'),password=input.value,username=el924('[data-user]').value.trim()
  reset924()
  const result=await api('/api/auth/login','POST',{username,password})
  if(!result.access_token||!['ADMIN','VIEWER'].includes(result.role)||!(result.expires_in>0))throw Error('Server versiyasini tekshiring.')
  token=result.access_token;user924=username;role924=result.role;until924=Date.now()+result.expires_in*1000
  say('Kirish muvaffaqiyatli. '+(role924==='ADMIN'?'Server holatini tekshiring.':'Filial, mahsulot va omborni ko‘rish huquqi.'));return
 }
 if(!token||role924!=='ADMIN'||Date.now()>=until924)throw Error('Administrator sessiyasi kerak.')
 if(a==='before'||a==='apply'){
  const p=preview924
  if(!p||p.local!==JSON.stringify(collect())){clear924();throw Error('Mahalliy ma’lumot o‘zgardi. Nusxani qayta tanlang.')}
  if(a==='before'){download(JSON.parse(p.local));p.backed=true;el924('[data-a=apply]').disabled=false;say('Yuklangan faylni tekshirgach tiklashni tasdiqlang.');return}
  if(!p.backed||!confirm('Zaxira fayli saqlanganini tekshirdingizmi? №'+p.revision+' nusxa mos mahalliy yozuvlarni almashtiradi.'))return
  if(p.local!==JSON.stringify(collect()))throw Error('Mahalliy yozuvlar o‘zgardi.')
  restore(p.remote);clear924();location.reload();return
 }
 clear924()
 const path='/api/v1/snapshot'
 if(a==='auto'){auto=!auto;baseline=null;say(auto?'Avto sinxronizatsiya yoqildi (15 soniya).':'Avto sinxronizatsiya o‘chirildi.');return}
 if(a==='history'){
  const rows=await api(path+'/history')
  const box=el924('[data-history]');box.replaceChildren()
  for(const row of rows)line924(box,'button',describe924(row),'version').dataset.version=row.revision
  say(rows.length?'Versiyani tanlang.':'Avvalgi versiyalar topilmadi.');return
 }
 if(a==='restore'||a==='version'){
  auto=false;baseline=null
  previewVersion924(await api(a==='restore'?path:path+'/history/'+encodeURIComponent(button.dataset.version)));return
 }
 if(a==='read'){
  const s=await api(path);revision=s.revision;serverData=JSON.parse(s.data)
  say(describe924(s)+' · '+Object.keys(serverData).length+' ta yozuv');return
 }
 if(a==='save'){
  if(revision===null)throw Error('Avval server holatini tekshiring.')
  const data=collect()
  if(!Object.keys(data).length)throw Error('Mahalliy ma’lumotlar mavjud emas.')
  const missing=Object.keys(serverData).filter(k=>!(k in data))
  if(missing.length)throw Error('Serverda qo‘shimcha yozuvlar bor. Almashtirish bloklandi. '+missing.join(', '))
  if(!confirm('Serverdagi №'+revision+' nusxani mahalliy ma’lumotlar bilan almashtirasizmi?'))return
  revision=(await api(path,'PUT',{revision,data})).revision;serverData=data;baseline=data;clearPending()
  say('Serverda saqlandi. Versiya №'+revision)
 }
}
