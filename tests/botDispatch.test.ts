import test from 'node:test';
import assert from 'node:assert/strict';

test('main bot routes private director messages, isolates sales and keeps chat responsive',async t=>{
  Object.assign(process.env,{SAHAR_DIRECTOR:'yes',SAHAR_OWNER_ID:'777',SUPER_ADMIN_ID:'777',
    TELEGRAM_BOT_TOKEN:'fixture',SAHAR_GEMINI:'yes',GEMINI_API_KEY:'test',SAHAR_GEMINI_MODEL:'fixture'});
  const messages:string[]=[];
  const destinations:string[]=[];
  t.mock.method(globalThis,'fetch',async (url:string,options:RequestInit)=>{
    if (url.startsWith('https://generativelanguage.googleapis.com/'))
      return Response.json({candidates:[{content:{parts:[{text:'Sinov javobi'}]}}]});
    assert.equal(url,'https://api.telegram.org/botfixture/sendMessage');
    const body=typeof options.body==='string'?new Map(Object.entries(JSON.parse(options.body))):options.body as FormData;
    destinations.push(String(body.get('chat_id')));
    messages.push(String(body.get('text')));
    return Response.json({ok:true});
  });
  const {webhookService}=await import('../src/telegram/webhookService');
  let seq=1;
  const send=(text:string,id=777,type='private')=>webhookService.processUpdate({
    update_id:seq++,message:{message_id:seq,date:Math.floor(Date.now()/1000),text,from:{id,is_bot:false,first_name:'Test'},chat:{id,type}}
  } as any,true);
  await send('/kunlik',778);
  await send('/kunlik',777,'group');
  assert.equal(messages.length,0);
  await send('/ai');
  assert.match(messages[0],/fixture/);
  await send('/kunlik');
  assert.ok(messages[1]);
  assert.match(messages[1],/SAHAR/i);
  await send('/suhbat');
  await send('Sinov savoli');
  await new Promise(resolve=>setImmediate(resolve));
  assert.ok(messages.some(s=>s.includes('Sinov javobi')),JSON.stringify(messages));
  await send('/yopish');
  process.env.SAHAR_DIRECTOR='no';
  await send('/ai');
  assert.match(messages.at(-1)!,/SAHAR_DIRECTOR/);
  await send('/muammo');
  assert.match(messages.at(-1)!,/SAHAR_OWNER_ID/);
  assert.deepEqual([...new Set(destinations)],['777']);
});
