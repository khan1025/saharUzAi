import assert from 'node:assert/strict';
import test from 'node:test';
import {once} from 'node:events';
import express from 'express';
import {summarize} from '../src/telegram/director';
import {bridgeDay,bridgeAlerts,mountSaharAdminBridge} from '../src/server/saharAdminBridge';

test('937 bridge keeps cashier identity, rejects changed sales and revokes disabled sessions',async t=>{
  assert.ok(process.cwd().includes('.sahar-test-'));
  const app=express();
  app.use(express.json());
  mountSaharAdminBridge(app,{db:{},authenticateStaffRequest:()=>({valid:false}),
    verifyPassword:(a,b)=>a===b,getSuperAdminLogin:()=>'owner',getSuperAdminTelegramId:()=>'',
    getSuperAdminPasswordHash:()=>'fixture-owner'});
  const server=app.listen(0,'127.0.0.1');
  t.after(()=>{server.closeAllConnections();server.close()});
  await once(server,'listening');
  const address=server.address();
  assert.ok(address && typeof address==='object');
  const base='http://127.0.0.1:'+address.port;
  async function call(path:string,body:any,status:number,token='',method='POST'){
    const res=await fetch(base+'/api/'+path,{method,headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body)});
    assert.equal(res.status,status,path);
    return res.ok?res.json():null;
  }
  const login=(username:string,password:string)=>call('auth/login',{username,password},200);
  const admin=(await login('owner','fixture-owner')).access_token;
  const worker={username:'worker31',password:'fixture-pass-31',employeeId:4,siteId:2,fullName:'Test Worker'};
  await call('v1/users/cashier',worker,401);
  await call('v1/users/cashier',worker,201,admin);
  const token=(await login(worker.username,worker.password)).access_token;
  await call('v1/live-bootstrap',undefined,403,token,'GET');
  await call('v1/snapshot',undefined,403,token,'GET');
  const sale={saleId:'fixture-31',employee:4,site:2,amount:100,cash:100,receipt:'r31',detail:{}};
  const path='v1/pos/sales';
  await call(path,{...sale,employee:5},403,token);
  await call(path,{...sale,site:1},403,token);
  await call(path,{...sale,cash:-2},400,token);
  assert.equal((await call(path,sale,200,token)).created,true);
  assert.equal((await call(path,sale,200,token)).created,false);
  const sales=await call(path,undefined,200,token,'GET');
  assert.equal(sales.length,1);
  assert.equal(sales[0].full_name,worker.fullName);
  await call(path,{...sale,amount:110},409,token);
  const started=Date.now()-1000;
  const shift={started,opening:0,site:2,refunds:[]};
  const shifts='v1/pos/shifts';
  await call(shifts,shift,200,token);
  const approval={saleId:sale.saleId,actor:worker.username,amount:60,cash:60,reason:'Fixture'};
  const approve='v1/pos/control/approve';
  await call(approve,approval,403,token);
  const first=await call(approve,approval,200,admin);
  const second=await call(approve,approval,200,admin);
  const refund={...approval,id:first.id,occurred:Date.now()};
  const day=new Date(Date.now()+18000000).toISOString().slice(0,10);
  await call(shifts,{...shift,refunds:[refund,{...refund,id:second.id}]},409,token);
  assert.equal(bridgeDay(day)?.returned,0);
  await call(shifts,{...shift,refunds:[{...refund,reason:'Other'}]},403,token);
  const close={...shift,ended:Date.now(),counted:39,difference:-1,refunds:[refund]};
  await call(shifts,close,200,token);
  await call(shifts,close,200,token);
  await call(shifts,{...close,counted:38},409,token);
  const bridge=bridgeDay(day);
  assert.deepEqual(bridge,{checks:1,gross:100,returned:60,differences:1});
  assert.equal(bridgeAlerts().length,1);
  const text=summarize({bridge,startDate:day,endDate:day,inferredPayments:0,
    offline:{revenue:0},online:{realizedRevenue:0,pendingOrdersCount:0,cancelledOrdersCount:0},
    totals:{realizedRevenue:0,totalTransactions:0,averageCheck:0,refundedAmount:0,
      cashAmount:0,cardAmount:0,clickAmount:0,paymeAmount:0,otherAmount:0}},day,'12:00');
  assert.match(text,/Kassa 9.3.7.*sof 40/);
  assert.doesNotMatch(text,/worker31|Fixture|fixture-31/);
  await call('v1/users/worker31/enabled',{enabled:false},200,admin,'PATCH');
  await call(path,sale,401,token);
});
