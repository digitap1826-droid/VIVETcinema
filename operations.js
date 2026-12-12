import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

export function setupAdmin(app,{get,all,run,transaction,now,hash,equal,fail,env,demo,online,provider,orderRow,publicOrder,setStatus,stockChange,releaseStock,stages,finalStates,stream,uploads}) {
  const demoAccess=demo && env.ADMIN_DEMO_ACCESS==='true';
  const supabase=env.SUPABASE_URL && env.SUPABASE_ANON_KEY;
  const scoped=(req,cinema)=>!req.admin.cinema_id || req.admin.cinema_id===cinema;
  if (demoAccess) run("INSERT INTO admin_profiles VALUES ('demo@velvet.example','manager',NULL) ON CONFLICT DO NOTHING");
  if (env.ADMIN_EMAIL) run("INSERT INTO admin_profiles VALUES (?,'manager',NULL) ON CONFLICT DO NOTHING",env.ADMIN_EMAIL.toLowerCase());
  const token=(req)=>/(?:^|; )velvet_admin=([a-f0-9]{64})(?:;|$)/.exec(req.get('Cookie') || '')?.[1];
  function admin(req) {
    if (env.ADMIN_API_TOKEN && equal('Bearer '+env.ADMIN_API_TOKEN,req.get('Authorization'))) return {role:'manager',email:'service',cinema_id:null};
    const key=token(req);
    const profile=key && get('SELECT p.* FROM admin_sessions s JOIN admin_profiles p ON p.email=s.email WHERE s.token_hash=? AND s.expires>?',hash(key),now());
    return profile?.email==='demo@velvet.example' && !demoAccess ? null : profile;
  }
  const throttles=new Map();
  function throttle(req) {
    const key=req.get('X-Forwarded-For')?.split(',').at(-1).trim() || req.ip;
    const time=Date.now();
    for (const [address,attempt] of throttles) if (attempt.until<time) throttles.delete(address);
    const record=throttles.get(key) || {count:0,until:time+60000};
    record.count++;
    throttles.set(key,record);
    if (record.count>12) fail(429,'Too many attempts. Try again in a minute.');
  }
  async function authRequest(path,body) {
    const response=await fetch(env.SUPABASE_URL.replace(/\/$/,'')+'/auth/v1/'+path,{
      method:'POST',headers:{apikey:env.SUPABASE_ANON_KEY,'Content-Type':'application/json'},body:JSON.stringify(body),
      signal:AbortSignal.timeout(8000)
    });
    return response.ok ? response.json().catch(()=>({})) : null;
  }
  function createSession(req,res,email) {
    const profile=get('SELECT * FROM admin_profiles WHERE email=?',email);
    if (!profile) fail(401,'Email or password is incorrect.');
    const old=token(req);
    if (old) run('DELETE FROM admin_sessions WHERE token_hash=?',hash(old));
    const key=randomBytes(32).toString('hex');
    run('DELETE FROM admin_sessions WHERE expires<=?',now());
    run('INSERT INTO admin_sessions VALUES (?,?,?)',hash(key),email,new Date(Date.now()+28800000).toISOString());
    res.cookie('velvet_admin',key,{httpOnly:true,sameSite:'strict',secure:!demo || req.secure || req.get('X-Forwarded-Proto')==='https',path:'/api/admin',maxAge:28800000});
    res.json(profile);
  }
  app.use('/api/admin',(req,_,next)=>{
    if (!['GET','HEAD','OPTIONS'].includes(req.method) && req.get('Sec-Fetch-Site')==='cross-site') fail(403,'Cross-site request blocked.');
    next();
  });
  app.get('/api/admin/session',(req,res)=>res.json({profile:admin(req) || null,demo:demoAccess,authConfigured:Boolean(supabase)}));
  app.post('/api/admin/login',async (req,res)=>{
    throttle(req);
    if (demoAccess && req.body?.demo===true) return createSession(req,res,'demo@velvet.example');
    if (!supabase) fail(503,'Admin email login needs Supabase configuration.');
    const {email,password}=req.body || {};
    if (typeof email!=='string' || email.length>160 || typeof password!=='string' || password.length>256) fail(400,'Enter your email and password.');
    const result=await authRequest('token?grant_type=password',{email,password});
    if (!result?.user?.email || !result.user.email_confirmed_at) fail(401,'Email or password is incorrect.');
    createSession(req,res,result.user.email.toLowerCase());
  });
  app.post('/api/admin/recover',async (req,res)=>{
    throttle(req);
    if (!supabase) fail(503,'Password recovery needs Supabase configuration.');
    const email=String(req.body?.email || '').trim().toLowerCase();
    const redirect=env.ADMIN_RECOVERY_URL;
    if (!email.includes('@') || email.length>160) fail(400,'Enter a valid email address.');
    if (get('SELECT email FROM admin_profiles WHERE email=?',email)) await authRequest('recover'+(redirect?'?redirect_to='+encodeURIComponent(redirect):''),{email});
    res.json({message:'If an account exists, a reset link has been sent.'});
  });
  app.post('/api/admin/reset',async (req,res)=>{
    throttle(req);
    if (!supabase) fail(503,'Password recovery needs Supabase configuration.');
    const {accessToken,password}=req.body || {};
    if (typeof accessToken!=='string' || accessToken.length>8192 || typeof password!=='string' || password.length<8 || password.length>256) fail(400,'Use a password of at least 8 characters.');
    const response=await fetch(env.SUPABASE_URL.replace(/\/$/,'')+'/auth/v1/user',{
      method:'PUT',headers:{apikey:env.SUPABASE_ANON_KEY,Authorization:'Bearer '+accessToken,'Content-Type':'application/json'},
      body:JSON.stringify({password}),signal:AbortSignal.timeout(8000)
    });
    if (!response.ok) fail(400,'The reset link is invalid or expired.');
    const user=await response.json();
    if (user.email) run('DELETE FROM admin_sessions WHERE email=?',user.email.toLowerCase());
    res.json({message:'Password changed. Sign in with your new password.'});
  });
  app.use('/api/admin',(req,_,next)=>{
    req.admin=admin(req);
    if (!req.admin) fail(401,'Admin authorization required.');
    next();
  });
  app.post('/api/admin/logout',(req,res)=>{
    if(token(req)) run('DELETE FROM admin_sessions WHERE token_hash=?',hash(token(req)));
    res.clearCookie('velvet_admin',{path:'/api/admin'});
    res.sendStatus(204);
  });
  const manager=(req)=>{
    if(req.admin.role!=='manager') fail(403,'A manager account is required.');
  };
  const globalManager=(req)=>{
    manager(req);
    if(req.admin.cinema_id) fail(403,'A company-wide manager is required for the shared menu and stock.');
  };
  const orderFor=(req)=>{
    const order=orderRow(req.params.id);
    if (!order || !scoped(req,order.cinema_id)) fail(404,'Order not found.');
    return order;
  };
  const adminOrder=(order)=>({
    ...publicOrder(order),mobile:order.customer_mobile,instructions:order.instructions,cinemaId:order.cinema_id,
    paymentId:order.provider_payment_id,paymentDate:order.payment_updated,refundStatus:order.refund_status,
    sales:all('SELECT i.item_id,i.name,i.quantity,i.price,c.category FROM order_items i LEFT JOIN order_item_categories c ON c.order_id=i.order_id AND c.item_id=i.item_id WHERE i.order_id=?',order.id)
  });
  function orders(req) {
    const cinema=req.admin.cinema_id;
    return (cinema?all('SELECT id FROM orders WHERE cinema_id=? ORDER BY created_at DESC,id DESC',cinema):
      all('SELECT id FROM orders ORDER BY created_at DESC,id DESC')).map(({id})=>adminOrder(orderRow(id)));
  }
  app.get('/api/admin/orders',(req,res)=>res.json(orders(req)));
  app.get('/api/admin/order-events',(req,res)=>{
    const cinema=req.admin.cinema_id;
    stream(req,res,()=>{
      if (!admin(req)) {res.end();return null;}
      const rows=cinema?all('SELECT id,updated_at,status FROM orders WHERE cinema_id=? ORDER BY updated_at DESC,id DESC LIMIT 500',cinema):
        all('SELECT id,updated_at,status FROM orders ORDER BY updated_at DESC,id DESC LIMIT 500');
      return rows;
    });
  });
  app.patch('/api/admin/orders/:id',(req,res)=>{
    const {status,reason,eta,cashReceived,expected}=req.body || {};
    const result=transaction(()=>{
      const order=orderFor(req);
      if(expected && expected!==order.status) fail(409,'Order changed. Refresh and try again.');
      if (eta!==undefined && (typeof eta!=='string' || eta.length>100)) fail(400,'Invalid delivery estimate.');
      if (reason!==undefined && (typeof reason!=='string' || reason.length>300)) fail(400,'Invalid reason.');
      if (status && status!==order.status) {
        const next=stages[stages.indexOf(order.status)+1];
        if (finalStates.includes(order.status) || order.status==='payment_pending' || ![next,'cancelled',...(order.status==='placed'?['rejected']:[])].includes(status)) fail(409,'Invalid order status transition.');
        if (['cancelled','rejected'].includes(status)) {
          if (!reason?.trim()) fail(400,'Enter a cancellation or rejection reason.');
          if (['placed','accepted'].includes(order.status)) releaseStock(order.id);
        }
        if(status==='preparing') {
          for(const line of all('SELECT DISTINCT item_id FROM order_items WHERE order_id=?',order.id))
            stockChange(line.item_id,0,'deduction',order.id);
        }
        setStatus(order.id,status,reason || null,eta ?? null);
      } else if(eta!==undefined) {
        if(finalStates.includes(order.status)) fail(409,'The order is already closed.');
        run('UPDATE orders SET eta=?,updated_at=? WHERE id=?',eta,now(),order.id);
      }
      if(cashReceived) {
        if(order.method!=='cash' || (status || order.status)!=='delivered') fail(409,'Only delivered cash orders can be settled.');
        if(order.payment_status!=='paid') {
          run("UPDATE payments SET state='paid',updated_at=? WHERE order_id=?",now(),order.id);
          run('UPDATE orders SET updated_at=? WHERE id=?',now(),order.id);
        }
      }
      return adminOrder(orderRow(order.id));
    });
    res.json(result);
  });

  const slug=(value)=>typeof value==='string' && /^[a-z0-9-]{1,60}$/.test(value);
  const validText=(value,max)=>typeof value==='string' && Boolean(value.trim()) && value.length<=max;
  const stock=()=>all('SELECT m.*,i.quantity,i.threshold FROM menu_items m JOIN inventory i ON i.item_id=m.id ORDER BY m.name');
  const catalog=(req)=>{
    const cinemas=all('SELECT c.*,COALESCE(s.location,\'\') AS location FROM cinema_locations c LEFT JOIN cinema_settings s ON s.cinema_id=c.id ORDER BY c.name').filter(c=>scoped(req,c.id));
    const auditoriums=all('SELECT a.*,COALESCE(s.enabled,1) AS enabled FROM auditoriums a LEFT JOIN auditorium_settings s ON s.auditorium_id=a.id ORDER BY a.number').filter(a=>scoped(req,a.cinema_id));
    return {cinemas,auditoriums,seats:all('SELECT * FROM seats ORDER BY number').filter(s=>auditoriums.some(a=>a.id===s.auditorium_id)),
      items:stock(),categories:all('SELECT * FROM menu_categories ORDER BY sort_order'),variants:all('SELECT * FROM product_variants ORDER BY name'),demo,online};
  };
  app.get('/api/admin/catalog',(req,res)=>res.json(catalog(req)));
  app.get('/api/admin/inventory/history',(req,res)=>{
    globalManager(req);
    res.json(all('SELECT t.*,m.name FROM inventory_transactions t JOIN menu_items m ON m.id=t.item_id ORDER BY t.created_at DESC LIMIT 200'));
  });
  app.put('/api/admin/menu/:id',(req,res)=>{
    globalManager(req);
    const id=req.params.id;
    const item={...get('SELECT * FROM menu_items WHERE id=?',id),...req.body};
    const options=req.body?.variants;
    const imagePath=/^(?:https:\/\/[^\s]{1,390}|\/(?:images|uploads)\/[a-z0-9.-]{1,100})$/i;
    if(!slug(id) || !validText(item.name,100) || typeof item.description!=='string' || item.description.length>300 ||
      !Number.isInteger(item.price) || item.price<0 || item.price>10000000 || ![0,1].includes(item.vegetarian) ||
      ![0,1].includes(item.available) || typeof item.image!=='string' || !imagePath.test(item.image) ||
      !slug(item.category_id) || !get('SELECT id FROM menu_categories WHERE id=?',item.category_id)) fail(400,'Check the menu item fields.');
    if(options!==undefined && (!Array.isArray(options) || options.length>20 || options.some(v=>!v || !slug(v.id) || !validText(v.name,75) ||
      !Number.isInteger(v.price_delta) || v.price_delta<0 || v.price_delta>10000000 || ![0,1].includes(v.available)))) fail(400,'Check the variant fields.');
    transaction(()=>{
      run(`INSERT INTO menu_items VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET category_id=excluded.category_id,
        name=excluded.name,description=excluded.description,price=excluded.price,vegetarian=excluded.vegetarian,
        available=excluded.available,image=excluded.image`,id,item.category_id,item.name,item.description,item.price,item.vegetarian,item.available,item.image);
      run('INSERT INTO inventory VALUES (?,0,5) ON CONFLICT DO NOTHING',id);
      if(options) {
        run('DELETE FROM product_variants WHERE item_id=?',id);
        for(const v of options) {
          if(get('SELECT id FROM product_variants WHERE id=?',v.id)) fail(409,'Variant ID already exists.');
          run('INSERT INTO product_variants VALUES (?,?,?,?,?)',v.id,id,v.name,v.price_delta,v.available);
        }
      }
    });
    res.json({id});
  });
  app.delete('/api/admin/menu/:id',(req,res)=>{
    globalManager(req);
    if(!run('UPDATE menu_items SET available=0 WHERE id=?',req.params.id).changes) fail(404,'Menu item not found.');
    res.sendStatus(204);
  });
  app.patch('/api/admin/inventory/:id',(req,res)=>{
    globalManager(req);
    const id=req.params.id;
    const {quantity,adjust,threshold,available,expected}=req.body || {};
    const valid=n=>Number.isInteger(n) && n>=0 && n<=100000;
    transaction(()=>{
      const item=get('SELECT * FROM inventory WHERE item_id=?',id);
      if(!item) fail(404,'Item not found.');
      if(expected!==undefined && expected!==item.quantity) fail(409,'Stock changed. Check the current quantity and try again.');
      const next=quantity ?? (adjust===undefined?item.quantity:item.quantity+adjust);
      if(!valid(next) || (threshold!==undefined && !valid(threshold)) || (available!==undefined && ![0,1].includes(available))) fail(400,'Enter a valid stock quantity and threshold.');
      if(next!==item.quantity) stockChange(id,next-item.quantity,next>item.quantity?'restock':'adjustment');
      if(threshold!==undefined) run('UPDATE inventory SET threshold=? WHERE item_id=?',threshold,id);
      if(available!==undefined) run('UPDATE menu_items SET available=? WHERE id=?',available,id);
    });
    res.json(get('SELECT * FROM inventory WHERE item_id=?',id));
  });
  app.put('/api/admin/cinemas/:id',(req,res)=>{
    manager(req);
    const {id}=req.params;
    const {name,location}=req.body || {};
    if(!scoped(req,id)) fail(404,'Cinema not found.');
    if(!slug(id) || !validText(name,100) || !validText(location,160)) fail(400,'Enter the cinema name and location.');
    transaction(()=>{
      run('INSERT INTO cinema_locations VALUES (?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name',id,name.trim());
      run('INSERT INTO cinema_settings VALUES (?,?) ON CONFLICT(cinema_id) DO UPDATE SET location=excluded.location',id,location.trim());
    });
    res.json({id});
  });
  app.put('/api/admin/auditoriums/:id',(req,res)=>{
    manager(req);
    const {id}=req.params;
    const {cinema,number,enabled,seats}=req.body || {};
    const current=get('SELECT * FROM auditoriums WHERE id=?',id);
    if(!scoped(req,cinema) || (current && current.cinema_id!==cinema)) fail(404,'Auditorium not found.');
    if(!slug(id) || !get('SELECT id FROM cinema_locations WHERE id=?',String(cinema)) || !validText(number,20) ||
      ![0,1].includes(enabled) || !Array.isArray(seats) || seats.length>2000 || seats.some(s=>typeof s!=='string' || !/^[A-Z]{1,3}[0-9]{1,3}$/.test(s) || !Number(s.match(/\d+$/)[0]))) fail(400,'Check auditorium and seat information.');
    transaction(()=>{
      if(get('SELECT id FROM auditoriums WHERE cinema_id=? AND number=? AND id<>?',cinema,number.trim(),id)) fail(409,'This screen number is already in use.');
      run('INSERT INTO auditoriums VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET number=excluded.number',id,cinema,number.trim());
      run('INSERT INTO auditorium_settings VALUES (?,?) ON CONFLICT(auditorium_id) DO UPDATE SET enabled=excluded.enabled',id,enabled);
      run('DELETE FROM seats WHERE auditorium_id=?',id);
      for(const seat of new Set(seats)) run('INSERT INTO seats VALUES (?,?)',id,seat);
    });
    res.json({id});
  });
  app.post('/api/admin/images',(req,res,next)=>{globalManager(req);next();},(req,res,next)=>{
    // The regular JSON parser ignores image content types.
    return app.locals.imageParser(req,res,next);
  },(req,res)=>{
    const bytes=req.body;
    if(!Buffer.isBuffer(bytes)) fail(400,'Choose a JPG, PNG or WebP file.');
    let ext;
    if(bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))) ext='png';
    else if(bytes.subarray(0,3).equals(Buffer.from('ffd8ff','hex'))) ext='jpg';
    else if(bytes.toString('ascii',0,4)==='RIFF' && bytes.toString('ascii',8,12)==='WEBP') ext='webp';
    if(!ext) fail(400,'Choose a JPG, PNG or WebP file.');
    const file=randomUUID()+'.'+ext;
    mkdirSync(uploads,{recursive:true,mode:0o700});
    writeFileSync(resolve(uploads,file),bytes,{flag:'wx'});
    res.status(201).json({image:'/uploads/'+file});
  });

  const refundsInProgress=new Set();
  app.post('/api/admin/orders/:id/refund',async(req,res)=>{
    manager(req);
    const order=orderFor(req);
    if(!online || order.method!=='upi' || !order.provider_payment_id || !['cancelled','rejected'].includes(order.status) ||
      !['paid','refunded'].includes(order.payment_status)) fail(409,'Only verified, cancelled UPI payments are eligible.');
    if(refundsInProgress.has(order.id)) fail(409,'Refund check is already running.');
    refundsInProgress.add(order.id);
    try {
      let refund=get('SELECT * FROM payment_refunds WHERE order_id=?',order.id);
      const paymentPath='payments/'+order.provider_payment_id;
      const receipt=order.id+'-refund';
      let result;
      if(refund?.provider_refund_id) result=await provider(paymentPath+'/refunds/'+refund.provider_refund_id);
      else {
        const list=await provider(paymentPath+'/refunds?count=100');
        result=list.items?.find(entry=>entry.receipt===receipt && entry.amount===order.total);
        if(!result && refund?.status==='requested') fail(409,'A refund request is awaiting reconciliation. Check Razorpay before retrying.');
        if(!result) {
          run("INSERT INTO payment_refunds(order_id,status,updated_at) VALUES (?,'requested',?) ON CONFLICT DO NOTHING",order.id,now());
          result=await provider(paymentPath+'/refund',{amount:order.total,receipt});
        }
      }
      if(!result?.id || result.payment_id!==order.provider_payment_id || result.amount!==order.total) fail(409,'Refund could not be verified.');
      transaction(()=>{
        run('INSERT INTO payment_refunds VALUES (?,?,?,?) ON CONFLICT(order_id) DO UPDATE SET provider_refund_id=excluded.provider_refund_id,status=excluded.status,updated_at=excluded.updated_at',order.id,result.id,result.status,now());
        run('UPDATE orders SET updated_at=? WHERE id=?',now(),order.id);
      });
      res.json(adminOrder(orderRow(order.id)));
    } finally {refundsInProgress.delete(order.id);}
  });
}
