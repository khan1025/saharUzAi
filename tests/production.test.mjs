import test from 'node:test';
import assert from 'node:assert/strict';
import {issues} from '../scripts/check-production.mjs';
const env={TELEGRAM_BOT_TOKEN:'123:'+ 'x'.repeat(35),TELEGRAM_WEBAPP_URL:'https://app.example.org',
 SUPER_ADMIN_ID:'1234',SUPER_ADMIN_LOGIN:'owner',SUPER_ADMIN_PASSWORD_HASH:'a'.repeat(64),
 JWT_SECRET:'b'.repeat(32),CUSTOMER_SESSION_SECRET:'c'.repeat(32),POSTGRES_PASSWORD:'d'.repeat(32),JAVA_PASSWORD:'e'.repeat(32)};
test('release refuses missing, duplicate or invalid settings without printing values',()=>{
 assert.deepEqual(issues(env),[]);
 for(const key of Object.keys(env))assert.ok(issues({...env,[key]:''}).includes(key));
 const problems=issues({...env,SAHAR_TEST_APP_ONLY:'1',SAHAR_PLAN_AT:'25:05',SAHAR_VOICE_AT:'21:00',JAVA_PASSWORD:env.JWT_SECRET});
 assert.deepEqual(problems.sort(),['Azure Speech','SAHAR_PLAN_AT','SAHAR_TEST_APP_ONLY','duplicate secrets']);
});
test('incomplete optional paid services and invalid budget prevent activation',()=>{
 assert.deepEqual(issues({...env,SAHAR_GEMINI:'yes',SAHAR_PHONE:'yes',SAHAR_CAMPAIGNS:'yes',SAHAR_CAMPAIGN_BUDGET:'-1'}),
    ['Gemini','Phone','SAHAR_CAMPAIGN_BUDGET']);
});
