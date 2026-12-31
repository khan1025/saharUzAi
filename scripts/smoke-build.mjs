import {mkdtempSync,rmSync,existsSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

if(!process.env.SAHAR_SMOKE_CHILD){
  assert.ok(existsSync('dist/index.html'));
  assert.doesNotMatch(readdirSync('dist',{recursive:true}).join('\n'),/server\.cjs|\.map$|\.env\b/m);
  const cwd=mkdtempSync(join(tmpdir(),'sahar-build-'));
  try{
    const result=spawnSync(process.execPath,[fileURLToPath(import.meta.url)],{cwd,stdio:'inherit',timeout:30000,
      env:{PATH:process.env.PATH,HOME:cwd,SAHAR_SMOKE_CHILD:'1',NODE_ENV:'production',SAHAR_TEST_APP_ONLY:'1',DISABLE_TUNNEL:'true'}});
    assert.equal(result.status,0);
  }finally{rmSync(cwd,{recursive:true,force:true})}
}else{
  assert.equal(process.env.SAHAR_TEST_APP_ONLY,'1');
  const {default:bundle}=await import('../build/server.cjs');
  const app=await bundle.startServer();
  const server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  const res=await fetch('http://127.0.0.1:'+server.address().port+'/ready');
  assert.equal(res.status,200);
  assert.equal((await res.json()).ready,true);
  for(const path of ['/health','/api/health']){
    const health=await fetch('http://127.0.0.1:'+server.address().port+path);
    assert.equal(health.status,200);
    assert.deepEqual(Object.keys(await health.json()).sort(),['backend','database','memory','service','status','timestamp']);
  }
  for(const [method,path] of [['GET','reliability/status'],['GET','telegram/bot-info'],['GET','telegram/webhook-info'],['GET','telegram/polling-status'],['GET','telegram/health'],['GET','inbound-receipts'],['GET','reliability/logs'],['POST','reliability/backups/create'],
    ['POST','database/sync'],['POST','database/migrate-to-firestore']]){
    const denied=await fetch('http://127.0.0.1:'+server.address().port+'/api/'+path,{method});
    assert.equal(denied.status,401,path);
  }
  for(const path of ['my-orders','orders/available','orders/active']){
    const response=await fetch('http://127.0.0.1:'+server.address().port+'/api/courier/'+path+'?courierId=fixture');
    assert.equal(response.status,401,path);
  }
  for(const step of ['accept','arrive-store','pickup','start-delivery','arrive-customer','delivered']){
    const response=await fetch('http://127.0.0.1:'+server.address().port+'/api/courier/orders/fixture/'+step,{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({courierId:'fixture'})
    });
    assert.equal(response.status,401,step);
  }
  server.close();
  console.log('PASS · bundled API /ready and separate public files');
  process.exit(0);
}
