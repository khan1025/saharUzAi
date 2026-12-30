export const t=Date.parse('2026-12-29T21:00:00+05:00')
export function sample(){
 const goods=['Sut','Choy','Yogurt','Qahva'].map((name,i)=>({name,sku:'SH-'+i,price:10000,unit:'dona'}))
 const lots=['2026-12-28','','2026-12-31',''].map((exp,i)=>({b:0,i,exp,date:'2026-12-01',qty:20,cost:i===3?9600:7500,lot:'A-'+i}))
 const receipts=[{b:0,date:'2026-12-22',q:{1:2,2:8,3:1}}]
 const w={lots,receipts,team:{sites:[{name:'Chilonzor'},{name:'Yunusobod'}]}}
 return {goods,w}
}
export function snapshot(catalog=sample(),time=t){
 return {changed_at:new Date(time).toISOString(),data:JSON.stringify({SaharCatalog30:catalog})}
}
