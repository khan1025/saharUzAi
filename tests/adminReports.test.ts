import test from 'node:test';
import assert from 'node:assert/strict';
import {adminReports} from '../src/telegram/adminReports';
const env={SAHAR_JAVA_REPORTS:'yes',SAHAR_JAVA_LOGIN:'fixture',SAHAR_JAVA_PASSWORD:'test'};
const date='2026-12-30';
test('off by default, invalid paths and non-admin roles prevent reads', async()=>{
  let count=0;
  const request=async()=>{count++;return Response.json({role:'CASHIER',access_token:'test'})};
  assert.match((await adminReports({},request)('smena',date))[0],/ulanmagan/);
  const report=adminReports(env,request);
  await assert.rejects(report('filial','../'));
  await assert.rejects(report('stop',date));
  assert.equal(count,0);
  await assert.rejects(report('jamoa',date));
  await assert.rejects(report('jamoa',date));
  assert.equal(count,1);
});
test('renew expired Java session once and label stale branch totals',async()=>{
  let logins=0,reads=0;
  const report=adminReports(env,async(url,opts)=>{
    assert.equal(opts?.redirect,'error');
    if(String(url).endsWith('/login'))return Response.json({role:'ADMIN',access_token:String(++logins)});
    assert.equal(url,'http://127.0.0.1:8080/api/v1/site-sales/'+date);
    assert.equal(new Headers(opts?.headers).get('authorization'),'Bearer '+logins);
    if(++reads===1)return new Response(null,{status:401});
    return Response.json({revision:1,checkedAt:'2000-01-01T00:00:00Z',branches:[]});
  });
  assert.match((await report('filial',date))[0],/Eskirgan/);
  await report('filial',date);
  assert.equal(logins,2);assert.equal(reads,3);
});
