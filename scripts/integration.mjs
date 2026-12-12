import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const origin=process.env.VELVET_TEST_ORIGIN || 'http://127.0.0.1:3100';
const base=origin+'/api';
let cookie='';
async function request(path,{method='GET',body,key,admin=false}={}) {
  return fetch(base+path,{
    method,headers:{...(body?{'Content-Type':'application/json'}:{}),...(key?{'X-Order-Key':key}:{}),...(admin?{Cookie:cookie}:{})},
    body:body?JSON.stringify(body):undefined
  });
}
const token=()=>randomBytes(32).toString('hex');
assert.equal((await request('/admin/orders')).status,401);
const login=await request('/admin/login',{method:'POST',body:{demo:true}});
assert.equal(login.status,200,'Run against an isolated demo server with ADMIN_DEMO_ACCESS=true.');
cookie=login.headers.get('set-cookie').split(';')[0];
const update=async(path,body,method='PATCH')=>{
  const result=await request('/admin'+path,{method,body,admin:true});
  assert.equal(result.status,200,await result.clone().text());
  return result.json();
};
const product='integration-'+token().slice(0,8);
await update('/menu/'+product,{name:'Integration Sandwich',description:'Test product',category_id:'sandwich',
  vegetarian:1,available:1,price:12000,image:'/images/sandwich.webp'},'PUT');
await update('/inventory/'+product,{quantity:1,threshold:1});
const items=[{id:product,quantity:1,variant:null}];
const quoted=await request('/quote',{method:'POST',body:{items}});
assert.equal(quoted.status,200);
const {total}=await quoted.json();
const orderBody={name:'Integration Guest',mobile:'9999999999',email:'',cinema:'velvet-mumbai',auditorium:'velvet-mumbai-2',
  seat:'F12',method:'cash',items,expectedTotal:total};
const keys=[token(),token()];
const results=await Promise.all(keys.map(key=>request('/orders',{method:'POST',body:orderBody,key})));
assert.deepEqual(results.map(result=>result.status).sort(),[201,409]);
const index=results.findIndex(result=>result.status===201);
const key=keys[index];
const {order}=await results[index].json();
const retry=await request('/orders',{method:'POST',body:orderBody,key});
assert.equal(retry.status,200);
assert.equal((await retry.json()).order.id,order.id);
assert.equal((await request('/orders/'+order.id)).status,404);
assert.equal((await request('/orders/'+order.id+'/events')).status,404);
const itemStock=async()=>((await (await request('/admin/catalog',{admin:true})).json()).items.find(i=>i.id===product)).quantity;
assert.equal(await itemStock(),0);
const publicItem=async()=>((await (await request('/catalog')).json()).items.find(i=>i.id===product)).available;
assert.equal(await publicItem(),0);
assert.equal((await request('/admin/orders/'+order.id,{method:'PATCH',body:{status:'out'},admin:true})).status,409);
await update('/orders/'+order.id,{status:'rejected',reason:'Test rejection'});
assert.equal(await itemStock(),1);
assert.equal(await publicItem(),1);

const secondKey=token();
const second={...(await (await request('/orders',{method:'POST',body:orderBody,key:secondKey})).json()).order};
assert.ok(second.id);
await update('/orders/'+second.id,{status:'accepted',expected:'placed'});
await update('/orders/'+second.id,{status:'preparing',expected:'accepted'});
await update('/orders/'+second.id,{status:'cancelled',reason:'Test cancellation after preparation'});
assert.equal(await itemStock(),0);
await update('/inventory/'+product,{quantity:1,available:1},'PATCH');
assert.equal(await publicItem(),1);

if(process.env.VELVET_TEST_SQLITE_PATH) {
  const holdKey=token();
  const hold=(await (await request('/orders',{method:'POST',body:orderBody,key:holdKey})).json()).order;
  // Fixture reproduces the stored state of an unpaid UPI reservation without making a gateway request.
  const db=new DatabaseSync(process.env.VELVET_TEST_SQLITE_PATH);
  db.prepare("UPDATE orders SET method='upi', status='payment_pending', created_at=? WHERE id=?")
    .run('2000-01-01T00:00:00.000Z',hold.id);
  db.close();
  let expired;
  for(let attempt=0;attempt<50;attempt++) {
    expired=await (await request('/orders/'+hold.id,{key:holdKey})).json();
    if(expired.status==='cancelled') break;
    await new Promise(resolve=>setTimeout(resolve,125));
  }
  assert.equal(expired.status,'cancelled');
  assert.equal(expired.paymentStatus,'failed');
  assert.equal(await itemStock(),1);
}
await request('/admin/menu/'+product,{method:'DELETE',admin:true});
assert.equal((await request('/admin/logout',{method:'POST',admin:true})).status,204);
assert.equal((await request('/admin/orders',{admin:true})).status,401);
console.log('Integration checks passed.');
