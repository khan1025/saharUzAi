import assert from 'node:assert/strict';
import test from 'node:test';
import {once} from 'node:events';
import express from 'express';
import {mountSaharAdminBridge} from '../src/server/saharAdminBridge';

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
  await call('v1/users/worker31/enabled',{enabled:false},200,admin,'PATCH');
  await call(path,sale,401,token);
});
