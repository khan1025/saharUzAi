const day=86400000
function date(s){
 if(!/^\d{4}-\d\d-\d\d$/.test(s))return NaN
 const t=Date.parse(s+'T00:00:00Z')
 return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===s?t:NaN
}
const valid=x=>Number.isSafeInteger(x)&&x>=0
function plan(w,goods,branches,today,horizon){
 const now=date(today),rows=[],by=new Map(),seen=new Set()
 let invalid=0
 if(!Number.isFinite(now)||![7,14,30].includes(horizon))throw Error('Davr xato')
 for(let b=0;b<branches.length;b++)goods.forEach((g,i)=>{
 const r={b,i,g,site:branches[b],stock:0,expired:0,soon:0,stable:0,sold:0,checks:0,last:Infinity,moves:[],cost:0}
 rows.push(r);by.set(b+':'+i,r)
 })
 for(const lot of w.lots||[]){
 const r=by.get(lot.b+':'+lot.i),left=lot.exp?(date(lot.exp)-now)/day:Infinity
 if(!r||!valid(lot.qty)||!valid(lot.cost)||Number.isNaN(left)||!valid(lot.qty*lot.cost)){invalid++;if(r)r.bad=true;continue}
 if(left<0){r.expired+=lot.qty;continue}
 r.stock+=lot.qty;r.cost+=lot.qty*lot.cost
 if(left<=7)r.soon+=lot.qty
 if(left>=horizon)r.stable+=lot.qty
 }
 function movement(x,sign){
 const age=(now-date(x.date))/day
 if(!Number.isFinite(age)||age<0||!branches[x.b]||!x.q||!Object.keys(x.q).length){invalid++;return}
 if(age>=30)return
 if(sign===1){
 if(!x.id||seen.has(x.id)){invalid++;return}
 seen.add(x.id)
 }
 for(const [i,q] of Object.entries(x.q)){
 const r=by.get(x.b+':'+i)
 if(!r||!valid(q)){invalid++;continue}
 r.sold+=sign*q
 if(sign===1&&q){r.last=Math.min(age,r.last);r.checks++}
 }
 }
 for(const x of w.receipts||[])movement(x,1)
 for(const x of w.ops||[])if(x.kind==='Qaytarish'&&!x.online)movement(x,-1)
 for(const r of rows){
 r.rate=Math.max(0,r.sold)/30
 r.cover=r.rate?Math.floor(r.stock/r.rate):null
 r.slow=r.stock>0&&(!r.rate||r.last>=14||r.cover>60)
 r.unit=r.stock?Math.ceil(r.cost/r.stock):r.g.cost
 r.loss=r.g.price<r.unit
 r.discount=r.soon&&r.g.price>0&&r.unit>0?Math.max(0,Math.min(15,Math.floor((r.g.price-r.unit)*100/r.g.price))):0
 r.target=Math.ceil(r.rate*horizon)
 r.need=r.g.active&&!r.bad?Math.max(0,r.target-r.stock):0
 r.spare=r.g.active&&!r.bad&&r.checks?Math.max(0,r.stable-Math.max(r.target,1)):0
 r.order=r.need
 }
 const sources=new Map()
 for(const s of rows)if(s.spare){if(!sources.has(s.i))sources.set(s.i,[]);sources.get(s.i).push(s)}
 for(const r of rows.filter(x=>x.need).sort((a,b)=>a.cover-b.cover||b.need-a.need)){
 for(const donor of sources.get(r.i)||[]){
 const qty=Math.min(r.order,donor.spare)
 if(!qty)continue
 donor.spare-=qty;r.order-=qty;r.moves.push({site:donor.site,qty})
 }
 }
 return {rows,invalid}
}
function compare(server,rows){
 const [sites,products,balances]=server
 const ids=new Map(sites.map(s=>[s.name,s.id])),productsBySku=new Map(products.map(p=>[p.sku,p]))
 const stock=new Map(balances.map(s=>[s.branch_id+':'+s.product_id,Number(s.quantity)]))
 return rows.map(r=>{
 const id=ids.get(r.site),p=productsBySku.get(r.g.sku)
 const qty=stock.get(id+':'+p?.id)
 const reason=!id?'Filial topilmadi':!p?'SKU topilmadi':r.bad?'Partiyani tekshiring':!Number.isFinite(qty)?'Qoldiq yozuvi yo‘q':qty!==r.stock+r.expired?'Qoldiq farqi':Number(p.price)!==r.g.price?'Narx farqi':'Mos'
 return {...r,remote:qty,serverPrice:p?Number(p.price):undefined,reason}
 })
}
module.exports={plan,compare,date}
