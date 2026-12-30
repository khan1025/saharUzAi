const {plan,compare,date}=require('./planning.cjs'),assert=require('node:assert/strict')
const today='2026-12-28',goods=[{name:'Sinov',sku:'SH1',active:true,price:100,cost:90}],sites=['A','B','C']
const w={lots:[{i:0,b:0,qty:5,cost:90,exp:'2026-12-27'},{i:0,b:0,qty:2,cost:90,exp:'2026-12-29'},{i:0,b:1,qty:12,cost:95,exp:''}],receipts:[34,30,30].map((v,b)=>({id:'s'+b,b,date:today,q:{0:v}})),ops:[{kind:'Qaytarish',b:0,date:today,q:{0:4}}]}
const run=()=>plan(w,goods,sites,today,7)
const {rows,invalid}=run()
assert.equal(invalid,0)
assert.equal(rows[0].stock,2)
assert.equal(rows[0].sold,30)
assert.equal(rows[0].cover,2)
assert.equal(rows[0].discount,10)
assert.equal(rows[0].expired,5)
assert.equal(rows[0].soon,2)
assert.equal(rows[2].moves[0].qty,5)
assert.equal(rows[2].order,2)
assert.equal(rows[0].order,5)
assert.equal(rows[0].moves.length,0)
assert.equal(compare([[{name:'A',id:1}],[{sku:'SH1',price:100,id:8}],[{branch_id:1,product_id:8,quantity:7}]],rows)[0].reason,'Mos')
w.receipts=[];w.ops=[]
assert(run().rows.every(x=>x.order===0&&x.cover===null))
w.lots[0].exp='2026-02-30'
assert.equal(run().invalid,1)
assert(Number.isNaN(date('2026-02-30')))
console.log('Transfers, expiry, margin floor, returns, no history and server matching OK')
