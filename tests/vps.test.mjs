import test from 'node:test';
import assert from 'node:assert/strict';
import {buildSync} from 'esbuild';
const source=buildSync({entryPoints:['src/telegram/keyboardService.ts'],bundle:true,platform:'node',format:'cjs',write:false,external:['../services/database']}).outputFiles[0].text;
const mod={exports:{}};
new Function('module','require',source)(mod,k=>k==='../services/database'?{db:{}}:process.getBuiltinModule(k));
const {getEffectiveWebAppUrl:resolve,setSaharUzDnsStatus:set}=mod.exports;
process.env.SAHAR_VPS='yes';
test('pin beats DNS and custom URL',()=>{
 process.env.TELEGRAM_WEBAPP_URL='https://app.example.org/';
 set(true);assert.equal(resolve('https://sahar.uz'),'https://app.example.org');
 set(false);assert.equal(resolve('https://x.trycloudflare.com'),'https://app.example.org');
});
test('IPv4 accepted',()=>{
 process.env.TELEGRAM_WEBAPP_URL='https://203.0.113.10';
 assert.equal(resolve(),'https://203.0.113.10');
});
test('missing or wrong VPS origin fails closed',()=>{
 for (const value of ['','https://sahar.uz','https://app.sahar.uz','https://x.trycloudflare.com','https://ais-dev-1.run.app','http://app.example.org','https://127.0.0.1','https://user@example.org','https://app.example.org/a']){
 process.env.TELEGRAM_WEBAPP_URL=value;assert.throws(()=>resolve());
 }
});
