import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,createHmac} from 'node:crypto';
import {once} from 'node:events';

const bot='777:fixture';
function miniAppHeaders(id:number){
  const fields = {auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id,first_name:'Sinov'})};
  const key = createHmac('sha256','WebAppData').update(bot).digest();
  const hash = createHmac('sha256',key).update('auth_date='+fields.auth_date+'\nuser='+fields.user).digest('hex');
  return {'x-telegram-init-data':new URLSearchParams({...fields,hash}).toString()};
}

test('Mini App checkout → Click → courier → owner report through HTTP',async t=>{
  assert.ok(process.cwd().includes('.sahar-test-'),'Run via npm test in isolation');
  Object.assign(process.env,{SAHAR_TEST_APP_ONLY:'1',TELEGRAM_WEBAPP_URL:'https://store.example',DISABLE_TUNNEL:'true',TELEGRAM_BOT_TOKEN:bot,
    SAHAR_DIRECTOR:'yes',SAHAR_OWNER_ID:'777',SUPER_ADMIN_ID:'777',TELEGRAM_WEBHOOK_SECRET:'fixture',
    PAYME_ENABLED:'true',PAYME_MERCHANT_ID:'fixture',PAYMENT_ENV:'test',PAYMENT_ENABLED:'true',CLICK_ENABLED:'true',CLICK_SECRET_KEY:'fixture',
    CLICK_SERVICE_ID:'12345',CLICK_MERCHANT_ID:'67890'});
  const messages:string[]=[];
  const localFetch=globalThis.fetch;
  t.mock.method(globalThis,'fetch',async(url:string,init:RequestInit)=>{
    if (String(url).startsWith('https://api.telegram.org/bot'+bot+'/')) {
      if (init?.body instanceof FormData && init.body.get('chat_id')==='777') messages.push(String(init.body.get('text')));
      return Response.json({ok:true,result:{message_id:1}});
    }
    throw Error('Unexpected outgoing request in isolated test');
  });
  const {startServer}=await import('../server');
  const {db}=await import('../src/services/database');
  const app=await startServer();
  const server=app.listen(0,'127.0.0.1');
  t.after(()=>{server.closeAllConnections();server.close()});
  await once(server,'listening');
  const addr=server.address();
  assert.ok(addr && typeof addr==='object');
  async function request(path:string, body?:unknown, headers:Record<string,string>={},expected=200){
    const res=await localFetch('http://127.0.0.1:'+(addr as {port:number}).port+'/api/'+path,{
      method:body?'POST':'GET',headers:{'content-type':'application/json',...headers},
      body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(6000)});
    const text=await res.text();
    assert.equal(res.status,expected,path+' '+text.slice(0,240));
    return JSON.parse(text);
  }
  for (const mode of ['home','kassa','smena','kpi','nazorat','kassirlar']){
    const url='http://127.0.0.1:'+addr.port+'/sahar-admin'+(mode==='home'?'':'/'+mode);
    const result=await localFetch(url);
    assert.equal(result.status,200,mode);
    const page=await result.text();
    assert.ok(page.includes('var MODE="'+mode+'"'),mode);
    assert.equal(page.split('id="sahar-push-layout-fix"').length,2);
  }
  await request('v1/live-bootstrap',undefined,{},401);
  const customer=miniAppHeaders(12345),driver=miniAppHeaders(12346);
  assert.deepEqual(await request('payments/methods'),{methods:['click']});
  const product=db.getProducts().find(p=>!p.has_variants && !p.variants?.length && p.price>0 && (p.stock_quantity??p.stockQuantity??0)>=2)!;
  assert.ok(product);
  const before=db.getPosDashboardReport().totals;
  const {order}=await request('orders',{customerName:'Sinov',customerPhone:'+998000000000',
    deliveryAddress:'Chirchiq shahri, Sinov 1',deliveryMethod:'standard',paymentMethod:'click',
    items:[{productId:product.id,quantity:2}]},customer,201);
  assert.ok(order.id && order.total>0);
  const orderId=order.id;
  const statusPath='orders/'+orderId+'/payment-status';
  await request(statusPath,undefined,{},401);
  await request(statusPath,undefined,driver,404);
  await request('payments/create',{orderId,provider:'CLICK',customerId:order.customer_id},driver,404);
  await request('payments/create',{orderId,provider:'PAYME'},customer,409);
  const session=await request('payments/create',{orderId,provider:'CLICK',returnUrl:'https://other.example'},customer);
  assert.equal(new URL(session.redirectUrl).searchParams.get('return_url'),
    'https://store.example/payment/result?orderId='+orderId+'&provider=CLICK');
  assert.equal(session.success,true);
  assert.equal((await request(statusPath,undefined,customer)).paymentStatus,'PENDING');
  const sign_time='2026-12-31 12:00:00';
  const wrongTotal=order.total+1;
  const rejected=await request('payments/callback/click/prepare',{
    click_trans_id:111,service_id:12345,merchant_trans_id:orderId,amount:wrongTotal,action:0,sign_time,
    sign_string:createHash('md5').update('11112345fixture'+orderId+wrongTotal+'0'+sign_time).digest('hex')});
  assert.notEqual(rejected.error,0);
  assert.equal((await request(statusPath,undefined,customer)).paymentStatus,'PENDING');
  let prepare='';
  for(const action of [0,1]){
    const sign_string=createHash('md5').update('11112345fixture'+orderId+prepare+order.total+action+sign_time).digest('hex');
    const result=await request('payments/callback/click/'+(action?'complete':'prepare'),{
      click_trans_id:111,service_id:12345,merchant_trans_id:orderId,amount:order.total,action,sign_time,sign_string,
      ...(action?{merchant_prepare_id:prepare}:{})});
    assert.equal(result.error,0,JSON.stringify(result));
    prepare=String(result.merchant_prepare_id);
  }
  assert.equal(db.getOrderById(orderId)?.payment_status,'PAID');
  const paid=await request(statusPath,undefined,customer);
  assert.equal(paid.paymentStatus,'PAID');
  await request('payments/'+paid.paymentId,undefined,driver,404);
  const {payment}=await request('payments/'+paid.paymentId,undefined,customer);
  assert.equal(payment.status,'PAID');
  assert.equal(payment.metadata,undefined);
  const courierId='fixture-courier';
  db.saveCourier({id:courierId,telegramId:12346,fullName:'Sinov',status:'ONLINE',verification_status:'ACTIVE',
    branch_id:order.branch_id || db.getDefaultBranchId()} as any);
  assert.ok(db.assignCourierToOrder(orderId,courierId,{id:'operator',role:'admin',name:'Test'}).success);
  const list=await request('courier/my-orders',undefined,driver);
  assert.ok(list.orders.some((o:{id:string})=>o.id===orderId));
  const route='courier/orders/'+orderId+'/';
  await request(route+'accept',{courierId},customer,401);
  for(const step of ['accept','arrive-store','pickup','start-delivery','arrive-customer','delivered']){
    assert.equal((await request(route+step,{courierId},driver)).success,true,step);
  }
  await request(route+'delivered',{courierId},driver,409);
  const receipt=await request('orders/'+orderId,undefined,customer);
  assert.equal(receipt.order.status,'Yetkazildi');
  assert.equal(receipt.order.payment_status,'PAID');
  const payload={update_id:1,message:{message_id:1,from:{id:777,is_bot:false,first_name:'Owner'},
    chat:{id:777,type:'private'},text:'/kunlik',date:Math.floor(Date.now()/1000)}};
  await request('telegram/webhook',payload,{},403);
  assert.equal(messages.length,0);
  await request('telegram/webhook',payload,{'x-telegram-bot-api-secret-token':'fixture'});
  for(let i=0;!messages.length&&i<50;i++)await new Promise(r=>setTimeout(r,10));
  assert.equal(messages.length,1);
  const after=db.getPosDashboardReport().totals;
  assert.equal(after.clickAmount-before.clickAmount,order.total);
  assert.equal(after.totalTransactions-before.totalTransactions,1);
  const amount=String(before.clickAmount+order.total).replace(/\B(?=(\d{3})+(?!\d))/g,' ');
  assert.ok(messages[0].includes('Click '+amount+' so‘m.'),messages[0]);
  assert.ok(!messages[0].includes(orderId)&&!messages[0].includes('998000000000'));
});
