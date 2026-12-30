import test from 'node:test'
import assert from 'node:assert/strict'
import {syncOperations,operationsPages} from './operations.mjs'
import {fixture} from '../tests/operations-fixture.mjs'
import {siteApi} from './site.mjs'
const date='2026-12-29'
async function importData(source){
 let body
 await syncOperations(date,async(_,mode)=>source[mode],async(k,v)=>{
  if(k==='ops-version')return {revision:2}
  body=v
  return {revision:3}
 })
 return {revision:3,data:body.data,checkedAt:date+'T10:00:00Z'}
}
test('import excludes customer and staff secrets',async()=>{
 const result=await importData(fixture(date))
 assert.doesNotMatch(JSON.stringify(result),/private|phone|pin_hash|cost_price/)
})
for(const [name,change] of Object.entries({
 'wrong branch':x=>x.stock.branchId='z',
 'incomplete list':x=>x.stock.count=10,
 'duplicate employee':x=>x.employees.employees.push(x.employees.employees[0]),
 'partial employee scope':x=>x.employees.effective_branch_id='b',
 'broken shift':x=>x.shifts.shifts[0].closed_at=null,
 'negative stock':x=>x.stock.items[0].available_quantity=-1,
 'no branches':x=>x.branches.branches=[]
}))test(name,async()=>{
 const source=fixture(date)
 change(source)
 await assert.rejects(importData(source),/Incomplete/)
})
test('stale open duration is frozen at sync time',async()=>{
 const f=fixture(date)
 Object.assign(f.shifts.shifts[0],{closed_at:null,status:'OPEN'})
 const result=await importData(f)
 const msg=operationsPages(result,'/smena',date,Date.parse(date+'T18:00:00Z'))[0]
 assert.match(msg,/4 soat 0 daqiqa/);assert.match(msg,/Eskirgan/)
})
test('site routes use authenticated session',async t=>{
 const seen=[]
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
  if(url.endsWith('/login'))return Response.json({success:true,role:'super_admin',token:'staff'})
  assert.equal(opts.headers.authorization,'Bearer staff')
  seen.push(new URL(url).pathname)
  return Response.json({success:true})
 })
 const read=siteApi({})
 for(const k of ['branches','stock','employees','shifts'])await read(date,k,'a b')
 assert.deepEqual(seen,['/api/admin/branches','/api/admin/branches/a%20b/inventory','/api/admin/pos-employees','/api/pos/shifts'])
})
