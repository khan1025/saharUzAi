function same930(a,b){
 if(a===b)return true
 return JSON.stringify(normalized924(a))===JSON.stringify(normalized924(b))
}
function checkRestore930(data){
 if(!data.SaharCatalog30)return
 const raw=localStorage.getItem('SaharCatalog30')
 if(!raw)return
 const current=JSON.parse(raw)
 if(same930(current,data.SaharCatalog30))return
 const w=current.w
 const pending=(w?.receipts||[]).filter(r=>r.uuid926&&!localStorage.getItem('sent926:'+r.uuid926))
 if(pending.length)throw Error('Tiklash bloklandi. Server tasdiqlamagan cheklar · '+pending.length+'. Kassadan qayta yuboring.')
 const shifts=(w?.team?.shifts||[]).filter(s=>!s.demo&&s.login925)
 if(shifts.some(s=>!s.end))throw Error('Tiklash bloklandi. Avval ochiq smenani yoping.')
 if(shifts.some(s=>!localStorage.getItem('closed928:'+s.login925+':'+s.start)))
  throw Error('Tiklash bloklandi. Server tasdiqlamagan smena bor. Shu kassir bilan qayta kiring.')
}
