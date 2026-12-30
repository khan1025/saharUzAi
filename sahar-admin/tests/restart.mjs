import {api} from '../automation/owner.mjs'
import assert from 'node:assert/strict'
const read=api({SAHAR_USER:'admin',SAHAR_PASSWORD:process.env.ADMIN_PASSWORD,SAHAR_URL:'http://127.0.0.1:18087'})
const ops=await read('ops-read')
assert.equal(ops.revision,3)
assert.equal(ops.data.branches[0].items[0].available,4)
assert.equal(ops.data.employees[0].position,'Kassir')
assert.equal(ops.data.shifts[0].sales,40000)
const site=await read('site-read',{day:process.env.TEST_SALE_DAY})
assert.equal(site.revision,2)
assert.equal(site.branches.reduce((n,r)=>n+r.net,0),27000)
console.log('PASS · after restart, auth, branch receipts, inventory, employee, shift and revisions')
