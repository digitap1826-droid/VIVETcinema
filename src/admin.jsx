import React,{useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import QRCode from 'qrcode';
import {
  Activity, Armchair, ArrowDownToLine, ArrowRight, Bell, BellOff, Building2, ChartNoAxesCombined, Check,
  CircleAlert, Clock3, CreditCard, ExternalLink, Eye, EyeOff, Film, LayoutDashboard,
  LogOut, Menu as MenuIcon, Package, PackageCheck, Plus, Popcorn, Printer, QrCode, ReceiptText,
  Search, Settings, Ticket, Truck, X
} from 'lucide-react';
import './styles.css';
import './admin.css';

const navigation=[
  ['dashboard','Dashboard',LayoutDashboard],['live','Live Orders',Bell],['history','Order History',ReceiptText],
  ['menu','Menu Management',Popcorn],['stock','Stock Management',Package],['payments','Payments',CreditCard],
  ['analytics','Sales & Analytics',ChartNoAxesCombined],['cinemas','Cinema & Auditorium',Building2],
  ['qr','QR Code Management',QrCode],['settings','Settings',Settings]
];
const stages=[
  ['placed','New Order','Accept Order',Ticket],['accepted','Accepted','Start Preparing',Check],
  ['preparing','Preparing','Mark as Ready',Popcorn],['ready','Ready for Delivery','Send for Delivery',PackageCheck],
  ['out','Out for Delivery','Mark as Delivered',Truck],['delivered','Delivered',null,Armchair],['cancelled','Cancelled',null,X]
];
const statuses={...Object.fromEntries(stages.map(([id,label])=>[id,label])),rejected:'Rejected',payment_pending:'Awaiting payment'};
const pending=new Set(['placed','accepted','preparing','ready','out']);
const money=value=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:(value || 0)%100?2:0}).format((value || 0)/100);
const dateTime=value=>value?new Date(value).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'}):'—';
const day=value=>new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Asia/Kolkata'}).format(new Date(value));
const paymentLabel=order=>order.paymentStatus==='refunded'?'Refunded':order.paymentStatus==='demo'?'Demo UPI':order.paymentStatus==='failed'?'Failed':
  order.method==='cash'?(order.paymentStatus==='paid'?'Cash Collected':['cancelled','rejected'].includes(order.status)?'Cash not collected':'Cash to Be Collected'):
  order.paymentStatus==='paid'?'Paid':'Pending';
const methodLabel=method=>method==='cash'?'Cash':method==='demo'?'Demo UPI':'UPI';
const slug=()=>crypto.randomUUID().slice(0,12);
const blankCatalog={items:[],categories:[],variants:[],cinemas:[],auditoriums:[],seats:[]};
const descriptions={
  dashboard:'A live overview of your in-seat dining operations.',live:'Manage each order from acceptance to delivery.',
  history:'Search past and current orders, print receipts, or export records.',menu:'Edit the menu shown to customers.',
  stock:'Manage availability, stock levels, and inventory changes.',payments:'Review checkout payments and confirm cash collection.',
  analytics:'Review revenue, sales trends, and preparation times.',cinemas:'Configure cinema venues, screens, and permitted seats.',
  qr:'Create QR codes that open the ordering site at the correct location.',settings:'Manage dashboard preferences and view your access.'
};
async function api(path,{method='GET',body,signal}={}) {
  const file=body instanceof File;
  const response=await fetch('/api/admin'+path,{method,signal,cache:'no-store',
    headers:body?{'Content-Type':file?body.type:'application/json'}:{},body:file?body:body?JSON.stringify(body):undefined});
  if(response.status===204) return;
  const result=await response.json().catch(()=>null);
  if(!response.ok || !result) throw Object.assign(new Error(result?.message || 'Could not reach the admin server.'),{status:response.status});
  return result;
}
function download(name,text,type) {
  const url=URL.createObjectURL(new Blob([text],{type}));
  const link=document.createElement('a');link.href=url;link.download=name;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function csvOrders(orders) {
  const safe=value=>{
    const raw=String(value ?? '');
    return '"'+(/^[\s\u0000]*[=+@-]/.test(raw)||/^[\t\r\n]/.test(raw)?"'":"")+raw.replaceAll('"','""')+'"';
  };
  const rows=[['Order ID','Customer','Mobile','Cinema','Screen','Seat','Status','Method','Payment status','Total INR','Date'],
    ...orders.map(o=>[o.id,o.name,o.mobile,o.cinema,o.screen,o.seat,statuses[o.status],methodLabel(o.method),paymentLabel(o),o.total/100,o.created])];
  download('velvet-orders.csv','\uFEFF'+rows.map(row=>row.map(safe).join(',')).join('\r\n'),'text/csv;charset=utf-8');
}
function Brand() {
  return <span className="brand"><span className="brand-icon"><Film size={21}/></span><span><strong>VELVET</strong><small>CINEMA</small></span></span>;
}
function Pill({children,tone=''}) {return <span className={'a-pill '+tone}>{children}</span>;}
function Status({order}) {return <Pill tone={order.status==='delivered'?'green':['rejected','cancelled'].includes(order.status)?'red':order.status==='placed'?'gold':''}>{statuses[order.status] || order.status}</Pill>;}
function Button({children,variant='outline',...props}) {return <button type="button" className={variant==='gold'?'gold-button':'a-button'} {...props}>{children}</button>;}
function Notice({children}) {return children?<div className="a-error" role="alert"><CircleAlert size={16}/>{children}</div>:null;}
function Field({label,children}) {return <label className="a-field"><span>{label}</span>{['input','select','textarea'].includes(children.type)?React.cloneElement(children,{'aria-label':label}):children}</label>;}
function Empty({children='No records found.'}) {return <div className="a-empty"><Package size={23}/><p>{children}</p></div>;}
function Modal({title,close,children,wide=false}) {
  const ref=useRef(null);
  useEffect(()=>{ref.current.showModal();},[]);
  return <dialog ref={ref} className={'a-dialog '+(wide?'wide':'')} onCancel={close}>
    <div className="a-dialog-head"><h2>{title}</h2><button className="a-icon" aria-label="Close dialog" onClick={close}><X size={20}/></button></div>{children}
  </dialog>;
}
function Login({session,enter}) {
  const initialToken=new URLSearchParams(location.hash.slice(1)).get('access_token');
  const [mode,setMode]=useState(initialToken?'reset':'login');
  const [email,setEmail]=useState('');
  const [password,setPassword]=useState('');
  const [shown,setShown]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  async function submit(event,demo=false) {
    event?.preventDefault();
    setBusy(true);setError('');setMessage('');
    try {
      if(mode==='recover') {
        const result=await api('/recover',{method:'POST',body:{email}});
        setMessage(result.message);
      } else if(mode==='reset') {
        const result=await api('/reset',{method:'POST',body:{accessToken:initialToken,password}});
        history.replaceState(null,'',location.pathname);
        setMode('login');setPassword('');setMessage(result.message);
      } else enter(await api('/login',{method:'POST',body:demo?{demo:true}:{email,password}}));
    } catch(e){setError(e.message);}
    finally{setBusy(false);}
  }
  return <div className="a-login"><div className="a-login-backdrop"/><section className="a-login-card panel">
    <Brand/><div className="a-kicker"><span/> CINEMA OPERATIONS</div><h1>{mode==='login'?'Admin sign in':mode==='recover'?'Reset password':'Choose a new password'}</h1>
    <p>{mode==='login'?'Sign in to manage orders, inventory, and venue settings.':mode==='recover'?'Enter the email associated with your admin account.':'Use at least eight characters.'}</p>
    <form onSubmit={submit}>
      {mode!=='reset' && <Field label="Admin email"><input required type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} placeholder="name@cinema.com"/></Field>}
      {mode!=='recover' && <Field label="Password"><div className="a-password"><input required aria-label="Password" type={shown?'text':'password'} autoComplete={mode==='reset'?'new-password':'current-password'} minLength={mode==='reset'?8:1} value={password} onChange={e=>setPassword(e.target.value)}/><button type="button" className="a-icon" aria-label={shown?'Hide password':'Show password'} onClick={()=>setShown(!shown)}>{shown?<EyeOff size={17}/>:<Eye size={17}/>}</button></div></Field>}
      <Notice>{error}</Notice>{message && <p className="a-success" role="status">{message}</p>}
      <button className="gold-button full" disabled={busy || (!session.authConfigured && mode==='login')}>{busy?'Please wait…':mode==='login'?'Sign in':mode==='recover'?'Send reset link':'Save password'} <ArrowRight size={17}/></button>
    </form>
    <button className="text-button" onClick={()=>{setMode(mode==='login'?'recover':'login');setError('');setMessage('');}}>{mode==='login'?'Forgot password?':'Back to sign in'}</button>
    {session.demo && mode==='login' && <Button onClick={()=>submit(null,true)} disabled={busy}>Enter demo dashboard <ArrowRight size={16}/></Button>}
    <a href="/" className="a-customer-link">Customer website <ExternalLink size={14}/></a>
  </section></div>;
}
function OrderTable({orders,onOrder,compact=false}) {
  return orders.length?<div className="a-table-wrap"><table><thead><tr><th>Order ID</th><th>Customer</th><th>Screen / Seat</th><th>Status</th><th>Total</th>{!compact && <th>Placed</th>}<th><span className="sr-only">Details</span></th></tr></thead>
  <tbody>{orders.map(order=><tr key={order.id}><td><button className="a-order-id" onClick={()=>onOrder(order.id)}>{order.id}</button></td><td>{order.name}</td><td>Screen {order.screen} · <strong>{order.seat}</strong></td><td><Status order={order}/></td><td>{money(order.total)}</td>{!compact && <td>{dateTime(order.created)}</td>}<td><Button aria-label={'View '+order.id} onClick={()=>onOrder(order.id)}><ArrowRight size={15}/></Button></td></tr>)}</tbody></table></div>:<Empty>No orders to display.</Empty>;
}
function RevenueChart({orders,days=7}) {
  const values=Array.from({length:days},(_,i)=>{
    const date=new Date(Date.now()-(days-i-1)*86400000);
    const total=orders.filter(o=>day(o.created)===day(date)&&o.paymentStatus==='paid').reduce((sum,o)=>sum+o.total,0);
    return {label:date.toLocaleDateString('en-IN',{weekday:'short',timeZone:'Asia/Kolkata'}),total};
  });
  const max=Math.max(1,...values.map(v=>v.total));
  return <div className="a-chart" aria-label="Daily paid revenue">
    <div className="a-chart-lines"><span>{money(max===1?0:max)}</span><span>{money(max===1?0:Math.round(max/2))}</span><span>₹0</span></div>
    <div className="a-bars">{values.map((point,i)=><div className="a-bar-col" key={i}><div className="a-bar-track" title={point.label+' '+money(point.total)}><div className="a-bar" style={{height:Math.max(2,point.total/max*100)+'%'}}/></div><small>{point.label}</small></div>)}</div>
  </div>;
}
function Dashboard({orders,catalog,onOrder,navigate}) {
  const todays=orders.filter(o=>day(o.created)===day(Date.now())&&o.status!=='payment_pending');
  const count=status=>orders.filter(o=>o.status===status).length;
  const revenue=todays.filter(o=>o.paymentStatus==='paid').reduce((sum,o)=>sum+o.total,0);
  const metrics=[
    ['Today’s Total Orders',todays.length,Ticket],['New Orders',count('placed'),Bell],['Orders Being Prepared',count('preparing'),Popcorn],
    ['Ready for Delivery',count('ready'),PackageCheck],['Out for Delivery',count('out'),Truck],['Completed Orders',count('delivered'),Check],
    ['Cancelled Orders',count('cancelled')+count('rejected'),X],['Today’s Revenue',money(revenue),CreditCard],
    ['Low Stock Items',catalog.items.filter(i=>i.quantity>0 && i.quantity<=i.threshold).length,Activity],
    ['Out of Stock Items',catalog.items.filter(i=>!i.quantity).length,Package]
  ];
  return <>
    <section className="a-metrics" aria-label="Overview statistics">{metrics.map(([label,value,Icon])=><article className="a-metric" key={label}><div><span>{label}</span><strong>{value}</strong></div><span className="a-metric-icon"><Icon size={19}/></span></article>)}</section>
    <section className="a-panel a-sales"><div className="a-panel-head"><div><h2>Daily sales</h2><p>Paid revenue over the last seven days</p></div><Pill tone="gold">INR</Pill></div><RevenueChart orders={orders}/></section>
    <section className="a-panel"><div className="a-panel-head"><div><h2>Recent orders</h2><p>Latest activity across your cinema operations</p></div><Button onClick={()=>navigate('history')}>View history <ArrowRight size={16}/></Button></div>
      <OrderTable orders={orders.slice(0,6)} onOrder={onOrder} compact/></section>
  </>;
}
function OrderContents({order}) {
  return <>
    <div className="a-order-location"><Armchair size={20}/><div><strong>Screen {order.screen} · Seat {order.seat}</strong><small>{order.cinema}</small></div></div>
    <div className="a-guest"><strong>{order.name}</strong><a href={'tel:'+order.mobile}>{order.mobile}</a></div>
    <ul className="a-line-items">{order.items.map((line,i)=><li key={i}><span>{line.quantity} × {line.name}{line.variant_name?' · '+line.variant_name:''}</span><strong>{money(line.price*line.quantity)}</strong></li>)}</ul>
    {order.instructions && <p className="a-instructions">{order.instructions}</p>}
    <div className="a-order-total"><span>{methodLabel(order.method)} · {paymentLabel(order)}</span><strong>{money(order.total)}</strong></div>
    {order.eta && <p className="a-order-note"><Clock3 size={14}/> {order.eta}</p>}
    {order.reason && <p className="a-order-note">{order.reason}</p>}
  </>;
}
function OrderCard({order,highlight,open,update,busy}) {
  const stage=stages.findIndex(([id])=>id===order.status);
  const waiting=Math.max(0,Math.floor((Date.now()-Date.parse(order.created))/60000));
  return <article className={'a-order-card '+(highlight?'highlight':'')}>
    <div className="a-order-head"><button className="a-order-id" onClick={()=>open(order.id)}>{order.id}</button><Status order={order}/></div>
    <small className="a-order-time">{dateTime(order.created)}{pending.has(order.status)?' · '+waiting+' min elapsed':''}</small>
    <OrderContents order={order}/>
    {stage>=0 && stage<5 && <Button variant="gold" disabled={busy} onClick={()=>update(order,{status:stages[stage+1][0]})}>{stages[stage][2]} <ArrowRight size={15}/></Button>}
    {order.status==='placed' && <Button disabled={busy} onClick={()=>open(order.id,'rejected')}>Reject Order</Button>}
    {order.method==='cash'&&order.status==='delivered'&&order.paymentStatus!=='paid' && <Button disabled={busy} onClick={()=>update(order,{cashReceived:true})}>Mark Cash as Collected</Button>}
  </article>;
}
function Live({orders,highlight,open,update,busy}) {
  const [filter,setFilter]=useState('all');
  const [,tick]=useState(0);
  useEffect(()=>{const interval=setInterval(()=>tick(n=>n+1),30000);return()=>clearInterval(interval);},[]);
  const board=stages.map(([id,label,,Icon])=>{
    const rows=orders.filter(o=>id==='cancelled'?['cancelled','rejected'].includes(o.status):o.status===id);
    return {id,label,Icon,rows};
  });
  return <>
    <div className="a-pills" aria-label="Filter by stage">{[{id:'all',label:'All stages'},...board].map(col=><button aria-pressed={filter===col.id} className={filter===col.id?'selected':''} key={col.id} onClick={()=>setFilter(col.id)}>{col.label}{col.rows?' · '+col.rows.length:''}</button>)}</div>
    {board.filter(col=>filter===col.id || (filter==='all' && col.rows.length)).map(({id,label,Icon,rows})=><section className="a-panel a-board-panel" key={id}><div className="a-panel-head"><h2><Icon size={20}/> {label}</h2><Pill>{rows.length}</Pill></div>
      {rows.length?<div className="a-order-grid">{rows.map(o=><OrderCard key={o.id} order={o} highlight={highlight.includes(o.id)} open={open} update={update} busy={busy===o.id}/>)}</div>:<Empty>No orders at this stage.</Empty>}
    </section>)}
    {filter==='all'&&!board.some(col=>col.rows.length>0)&&<section className="a-panel"><Empty>New customer orders will appear here.</Empty></section>}
  </>;
}
function History({orders,open}) {
  const [filters,setFilters]=useState({search:'',status:'',date:'',method:'',payment:''});
  const update=(field,value)=>setFilters({...filters,[field]:value});
  const rows=orders.filter(o=>(!filters.status || o.status===filters.status) && (!filters.date || day(o.created)===filters.date) &&
    (!filters.method || o.method===filters.method) && (!filters.payment || paymentLabel(o)===filters.payment) &&
    [o.id,o.name,o.mobile,o.seat,o.screen,'Screen '+o.screen,o.cinema].join(' ').toLowerCase().includes(filters.search.trim().toLowerCase()));
  return <section className="a-panel"><div className="a-panel-head"><h2>Order records</h2><Button onClick={()=>csvOrders(rows)}><ArrowDownToLine size={16}/> Export CSV</Button></div>
    <div className="a-filters">
      <label className="a-search"><Search size={17}/><input value={filters.search} onChange={e=>update('search',e.target.value)} placeholder="Order, name, phone, screen or seat" aria-label="Search orders"/></label>
      <input type="date" aria-label="Order date" value={filters.date} onChange={e=>update('date',e.target.value)}/>
      <select aria-label="Order status" value={filters.status} onChange={e=>update('status',e.target.value)}><option value="">All statuses</option>{Object.entries(statuses).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select>
      <select aria-label="Payment method" value={filters.method} onChange={e=>update('method',e.target.value)}><option value="">All methods</option>{['cash','upi','demo'].map(id=><option value={id} key={id}>{methodLabel(id)}</option>)}</select>
      <select aria-label="Payment status" value={filters.payment} onChange={e=>update('payment',e.target.value)}><option value="">Any payment status</option>{[...new Set(orders.map(paymentLabel))].sort().map(label=><option key={label}>{label}</option>)}</select>
    </div><OrderTable orders={rows} onOrder={open}/></section>;
}
function Payments({orders,open,update,refund,busy,allowRefund}) {
  return <section className="a-panel"><div className="a-panel-head"><h2>Payment records</h2><Pill>{orders.length} records</Pill></div>
    {orders.length?<div className="a-table-wrap"><table><thead><tr><th>Order / Customer</th><th>Seat</th><th>Amount / Method</th><th>Transaction</th><th>Status</th><th>Updated</th><th>Action</th></tr></thead>
    <tbody>{orders.map(o=><tr key={o.id}><td><button className="a-order-id" onClick={()=>open(o.id)}>{o.id}</button><small>{o.name}</small></td><td>{o.seat}</td><td>{money(o.total)}<small>{methodLabel(o.method)}</small></td><td>{o.paymentId || '—'}</td><td><Pill tone={o.paymentStatus==='paid'?'green':o.paymentStatus==='failed'?'red':''}>{paymentLabel(o)}</Pill>{o.refundStatus && o.refundStatus!=='processed' && <small>Refund {o.refundStatus}</small>}</td><td>{dateTime(o.paymentDate)}</td><td>{o.method==='cash'&&o.status==='delivered'&&o.paymentStatus!=='paid'?<Button onClick={()=>update(o,{cashReceived:true})} disabled={busy===o.id}>Collect cash</Button>:allowRefund&&o.method==='upi'&&o.paymentStatus==='paid'&&['cancelled','rejected'].includes(o.status)?<Button disabled={busy===o.id} onClick={()=>refund(o)}>{o.refundStatus?'Check refund':'Refund'}</Button>:'—'}</td></tr>)}</tbody></table></div>:<Empty>No payment records yet.</Empty>}
  </section>;
}
function ProductEditor({item,catalog,close,save,perform}) {
  const [form,setForm]=useState(()=>({...item,rupees:item.price/100,variants:catalog.variants.filter(v=>v.item_id===item.id).map(v=>({...v,rupees:v.price_delta/100}))}));
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const change=(key,value)=>setForm(f=>({...f,[key]:value}));
  const changeVariant=(index,key,value)=>setForm(f=>({...f,variants:f.variants.map((v,i)=>i===index?{...v,[key]:value}:v)}));
  async function upload(file) {
    if(!file) return;
    setBusy(true);setError('');
    try{change('image',(await api('/images',{method:'POST',body:file})).image);}
    catch(e){setError(e.message);}finally{setBusy(false);}
  }
  async function submit(e) {
    e.preventDefault();setBusy(true);setError('');
    try {
      await save(form.id,{name:form.name,category_id:form.category_id,description:form.description,price:Math.round(Number(form.rupees)*100),
        vegetarian:form.vegetarian,available:form.available,image:form.image,
        variants:form.variants.map(v=>({id:v.id,name:v.name,price_delta:Math.round(Number(v.rupees)*100),available:v.available}))});
      close();
    } catch(e){setError(e.message);}finally{setBusy(false);}
  }
  return <Modal title={item.name?'Edit menu item':'Add menu item'} close={close} wide><form className="a-editor" onSubmit={submit}>
    <div className="a-form-grid"><Field label="Product name"><input required maxLength={100} value={form.name} onChange={e=>change('name',e.target.value)}/></Field>
      <Field label="Category"><select required value={form.category_id} onChange={e=>change('category_id',e.target.value)}>{catalog.categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
      <Field label="Price (₹)"><input required type="number" min="0" max="100000" step=".01" value={form.rupees} onChange={e=>change('rupees',e.target.value)}/></Field>
      <Field label="Diet"><select value={form.vegetarian} onChange={e=>change('vegetarian',Number(e.target.value))}><option value={1}>Vegetarian</option><option value={0}>Non-vegetarian</option></select></Field>
    </div>
    <Field label="Description"><textarea rows="2" maxLength={300} value={form.description} onChange={e=>change('description',e.target.value)}/></Field>
    <div className="a-form-grid"><Field label="Image URL or uploaded path"><input required value={form.image} onChange={e=>change('image',e.target.value)}/></Field>
      <Field label="Upload image"><input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>upload(e.target.files[0])}/></Field></div>
    <label className="a-check"><input type="checkbox" checked={Boolean(form.available)} onChange={e=>change('available',Number(e.target.checked))}/> Enabled for ordering when in stock</label>
    <div className="a-variant-head"><h3>Flavours and variants</h3><Button onClick={()=>change('variants',[...form.variants,{id:'variant-'+slug(),name:'',available:1,rupees:0}])}><Plus size={15}/> Add variant</Button></div>
    {form.variants.map((v,i)=><div className="a-variant-row" key={v.id}><Field label="Variant name"><input required value={v.name} onChange={e=>changeVariant(i,'name',e.target.value)}/></Field>
      <Field label="Extra ₹"><input required type="number" min="0" max="100000" step=".01" value={v.rupees} onChange={e=>changeVariant(i,'rupees',e.target.value)}/></Field>
      <label className="a-check"><input type="checkbox" checked={Boolean(v.available)} onChange={e=>changeVariant(i,'available',Number(e.target.checked))}/> Enabled</label>
      <button type="button" className="a-icon" aria-label="Remove variant" onClick={()=>change('variants',form.variants.filter((_,index)=>index!==i))}><X size={17}/></button></div>)}
    <Notice>{error}</Notice><div className="a-form-actions">{item.name && item.available===1 && <Button disabled={busy} onClick={async()=>{setBusy(true);try{await perform('/menu/'+item.id,{method:'DELETE'});close();}catch(e){setError(e.message);}finally{setBusy(false);}}}>Deactivate item</Button>}<button className="gold-button" disabled={busy}>{busy?'Saving…':'Save item'}</button></div>
  </form></Modal>;
}
function StockEditor({item,close,save}) {
  const [quantity,setQuantity]=useState(item.quantity);
  const [threshold,setThreshold]=useState(item.threshold);
  const [available,setAvailable]=useState(item.available);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  async function submit(e) {e.preventDefault();setBusy(true);setError('');try{await save(item.id,{quantity:Number(quantity),threshold:Number(threshold),available,expected:item.quantity});close();}catch(e){setError(e.message);}finally{setBusy(false);}}
  return <Modal close={close} title={'Stock · '+item.name}><form onSubmit={submit} className="a-editor">
    <Field label="Available quantity"><input type="number" required min="0" max="100000" value={quantity} onChange={e=>setQuantity(e.target.value)}/></Field>
    <div className="a-form-actions left"><Button onClick={()=>setQuantity(q=>Math.max(0,Number(q)-1))}>−1</Button><Button onClick={()=>setQuantity(q=>Number(q)+1)}>+1</Button><Button onClick={()=>{setQuantity(q=>Number(q)+10);setAvailable(1);}}>Restock +10</Button><Button onClick={()=>setQuantity(0)}>Mark out of stock</Button></div>
    <Field label="Low stock threshold"><input required type="number" min="0" max="100000" value={threshold} onChange={e=>setThreshold(e.target.value)}/></Field>
    <label className="a-check"><input type="checkbox" checked={Boolean(available)} onChange={e=>setAvailable(Number(e.target.checked))}/> Enabled for ordering</label>
    <Notice>{error}</Notice><button className="gold-button" disabled={busy}>{busy?'Saving…':'Save stock'}</button>
  </form></Modal>;
}
function Catalog({kind,catalog,perform,canEdit}) {
  const [search,setSearch]=useState('');
  const [category,setCategory]=useState('');
  const [edit,setEdit]=useState(null);
  const [log,setLog]=useState(null);
  const [error,setError]=useState('');
  const isStock=kind==='stock';
  const rows=catalog.items.filter(i=>(!category||i.category_id===category)&&i.name.toLowerCase().includes(search.toLowerCase().trim()));
  const saveStock=(id,body)=>perform('/inventory/'+id,{method:'PATCH',body});
  return <section className="a-panel">
    <div className="a-panel-head"><div><h2>{isStock?'Inventory':'Food menu'}</h2><p>{rows.length} items</p></div>{canEdit && (isStock?<Button onClick={async()=>{try{setLog(await api('/inventory/history'));}catch(e){setError(e.message);}}}>Inventory history</Button>:
      <Button variant="gold" onClick={()=>setEdit({id:'item-'+slug(),name:'',price:0,category_id:catalog.categories[0]?.id,description:'',available:1,vegetarian:1,image:'/images/sandwich.webp'})}><Plus size={16}/> Add item</Button>)}</div>
    <div className="a-filters"><label className="a-search"><Search size={17}/><input placeholder="Search food items" value={search} onChange={e=>setSearch(e.target.value)}/></label><select aria-label="Filter by category" value={category} onChange={e=>setCategory(e.target.value)}><option value="">All categories</option>{catalog.categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
    <Notice>{error}</Notice>
    {rows.length?<div className="a-table-wrap"><table><thead><tr><th>Product</th><th>Category</th><th>Price</th>{isStock?<><th>Quantity</th><th>Threshold</th><th>Stock status</th></>:<th>Variants</th>}<th>Availability</th>{canEdit&&<th>Action</th>}</tr></thead>
      <tbody>{rows.map(i=><tr key={i.id}><td><div className="a-product-cell"><img src={i.image} alt=""/><span><strong>{i.name}</strong><small>{i.vegetarian?'Vegetarian':'Non-vegetarian'}</small></span></div></td><td>{catalog.categories.find(c=>c.id===i.category_id)?.name}</td><td>{money(i.price)}</td>
      {isStock?<><td>{i.quantity}</td><td>{i.threshold}</td><td><Pill tone={!i.quantity?'red':i.quantity<=i.threshold?'gold':'green'}>{!i.quantity?'Out of Stock':i.quantity<=i.threshold?'Low Stock':'In Stock'}</Pill></td></>:<td>{catalog.variants.filter(v=>v.item_id===i.id).length || '—'}</td>}
      <td>{isStock&&canEdit?<label className="a-check"><input type="checkbox" aria-label={'Enable '+i.name} checked={Boolean(i.available)} onChange={async e=>{try{setError('');await saveStock(i.id,{available:Number(e.target.checked)});}catch(err){setError(err.message);}}}/>{i.available?'Enabled':'Disabled'}</label>:<Pill tone={i.available?'green':''}>{i.available?'Enabled':'Disabled'}</Pill>}</td>
      {canEdit&&<td><Button onClick={()=>setEdit(i)}>{isStock?'Edit stock':'Edit item'}</Button></td>}</tr>)}</tbody></table></div>:<Empty>No matching products.</Empty>}
    {edit&&(isStock?<StockEditor item={edit} close={()=>setEdit(null)} save={saveStock}/>:<ProductEditor item={edit} catalog={catalog} close={()=>setEdit(null)} perform={perform} save={(id,body)=>perform('/menu/'+id,{method:'PUT',body})}/>)}
    {log&&<Modal title="Inventory transactions" close={()=>setLog(null)} wide>{log.length?<div className="a-table-wrap"><table><thead><tr><th>Product</th><th>Activity</th><th>Change</th><th>Date</th></tr></thead><tbody>{log.map(row=><tr key={row.id}><td>{row.name}</td><td>{row.kind}</td><td>{row.delta>0?'+':''}{row.delta}</td><td>{dateTime(row.created_at)}</td></tr>)}</tbody></table></div>:<Empty>No inventory changes recorded.</Empty>}</Modal>}
  </section>;
}
function CinemaEditor({editor,close,perform,catalog}) {
  const [state,setState]=useState(editor);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const set=(key,value)=>setState(s=>({...s,[key]:value}));
  async function submit(e) {
    e.preventDefault();setBusy(true);setError('');
    try{
      const seats=state.seatText?.split(/[\s,]+/).filter(Boolean);
      await perform('/'+(state.kind==='cinema'?'cinemas':'auditoriums')+'/'+state.id,{method:'PUT',
        body:state.kind==='cinema'?{name:state.name,location:state.location}:{cinema:state.cinema_id,number:state.number,enabled:state.enabled,seats}});
      close();
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  return <Modal title={state.kind==='cinema'?'Cinema details':'Auditorium details'} close={close}><form onSubmit={submit} className="a-editor">
    {state.kind==='cinema'?<>
      <Field label="Cinema name"><input required maxLength={100} value={state.name} onChange={e=>set('name',e.target.value)}/></Field>
      <Field label="Location"><input required maxLength={160} value={state.location} onChange={e=>set('location',e.target.value)}/></Field>
    </>:<>
      <Field label="Cinema"><select required value={state.cinema_id} disabled={editor.existing} onChange={e=>set('cinema_id',e.target.value)}>{catalog.cinemas.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
      <Field label="Screen number or name"><input required maxLength={20} value={state.number} onChange={e=>set('number',e.target.value)}/></Field>
      <Field label="Valid seats, separated by commas or spaces"><textarea rows="5" value={state.seatText} onChange={e=>set('seatText',e.target.value.toUpperCase())} placeholder="F11, F12, F13"/></Field>
      <label className="a-check"><input type="checkbox" checked={Boolean(state.enabled)} onChange={e=>set('enabled',Number(e.target.checked))}/> Seat ordering available</label>
    </>}
    <Notice>{error}</Notice><button className="gold-button" disabled={busy}>{busy?'Saving…':'Save changes'}</button>
  </form></Modal>;
}
function Cinemas({catalog,perform,profile}) {
  const [edit,setEdit]=useState(null);
  const canEdit=profile.role==='manager';
  return <section className="a-panel"><div className="a-panel-head"><h2>Cinema locations</h2><div className="a-form-actions">
    {canEdit&&!profile.cinema_id&&<Button onClick={()=>setEdit({id:'cinema-'+slug(),kind:'cinema',name:'',location:''})}><Plus size={16}/> Add cinema</Button>}
    {canEdit&&catalog.cinemas.length>0&&<Button variant="gold" onClick={()=>setEdit({id:'screen-'+slug(),kind:'screen',cinema_id:catalog.cinemas[0].id,number:'',enabled:1,seatText:''})}><Plus size={16}/> Add auditorium</Button>}</div></div>
    {!catalog.cinemas.length&&<Empty>No cinemas configured.</Empty>}
    <div className="a-venues">{catalog.cinemas.map(c=><article className="a-venue" key={c.id}><div className="a-panel-head"><div><h3><Building2 size={18}/> {c.name}</h3><p>{c.location || 'Location details pending'}</p></div>{canEdit&&<Button onClick={()=>setEdit({...c,kind:'cinema'})}>Edit cinema</Button>}</div>
      {catalog.auditoriums.filter(a=>a.cinema_id===c.id).map(a=>{
        const seats=catalog.seats.filter(s=>s.auditorium_id===a.id);
        return <div className="a-screen" key={a.id}><Armchair size={19}/><span><strong>Screen {a.number}</strong><small>{seats.length} configured seats</small></span><Pill tone={a.enabled?'green':'red'}>{a.enabled?'Ordering enabled':'Disabled'}</Pill>{canEdit&&<Button onClick={()=>setEdit({...a,kind:'screen',existing:true,seatText:seats.map(s=>s.number).join(', ')})}>Edit</Button>}</div>;
      })}</article>)}</div>{edit&&<CinemaEditor editor={edit} close={()=>setEdit(null)} perform={perform} catalog={catalog}/>}</section>;
}
function QR({catalog}) {
  const [cinema,setCinema]=useState('');
  const [screen,setScreen]=useState('');
  const [seat,setSeat]=useState('');
  const [base,setBase]=useState(location.origin);
  const [image,setImage]=useState('');
  const [url,setUrl]=useState('');
  const [error,setError]=useState('');
  useEffect(()=>{setImage('');setUrl('');},[cinema,screen,seat,base]);
  async function generate(e) {
    e.preventDefault();setError('');
    try{
      const target=new URL(base);
      if(!['http:','https:'].includes(target.protocol)) throw Error('Enter an HTTP or HTTPS customer site URL.');
      target.searchParams.set('cinema',cinema);
      if(screen) target.searchParams.set('screen',screen);
      else target.searchParams.delete('screen');
      if(seat) target.searchParams.set('seat',seat);
      else target.searchParams.delete('seat');
      const link=target.href;
      setImage(await QRCode.toDataURL(link,{width:500,margin:3,errorCorrectionLevel:'M'}));setUrl(link);
    }catch(e){setError(e.message);}
  }
  return <div className="a-split"><section className="a-panel"><div className="a-panel-head"><h2>Generate QR code</h2></div><form className="a-editor" onSubmit={generate}>
    <Field label="Customer site URL"><input type="url" required value={base} onChange={e=>setBase(e.target.value)}/></Field>
    <Field label="Cinema"><select required value={cinema} onChange={e=>{setCinema(e.target.value);setScreen('');setSeat('');}}><option value="">Select cinema</option>{catalog.cinemas.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
    <Field label="Auditorium (optional)"><select value={screen} disabled={!cinema} onChange={e=>{setScreen(e.target.value);setSeat('');}}><option value="">All auditoriums</option>{catalog.auditoriums.filter(a=>a.cinema_id===cinema&&a.enabled).map(a=><option key={a.id} value={a.id}>Screen {a.number}</option>)}</select></Field>
    <Field label="Seat (optional)"><select value={seat} disabled={!screen} onChange={e=>setSeat(e.target.value)}><option value="">Any seat</option>{catalog.seats.filter(s=>s.auditorium_id===screen).map(s=><option key={s.number}>{s.number}</option>)}</select></Field>
    <Notice>{error}</Notice><button className="gold-button"><QrCode size={17}/> Generate QR</button>
  </form></section>
  <section className="a-panel"><div className="a-panel-head"><h2>QR preview</h2></div>{image?<div className="a-qr-result"><div className="a-printable"><h2>Velvet Cinema</h2><p>{catalog.cinemas.find(c=>c.id===cinema)?.name}{seat?' · Seat '+seat:''}</p><img src={image} alt="QR code for the customer ordering website"/><p>Scan to order at your seat</p></div>
    <a className="a-qr-link" href={url} target="_blank" rel="noreferrer">{url}</a><div className="a-form-actions"><a className="a-button" href={image} download="velvet-seat-qr.png"><ArrowDownToLine size={16}/> Download PNG</a><Button onClick={()=>window.print()}><Printer size={16}/> Print QR</Button></div>
    </div>:<Empty>Generate a QR code to preview and download it.</Empty>}</section></div>;
}
function Analytics({orders}) {
  const paid=orders.filter(o=>o.paymentStatus==='paid');
  const completed=orders.filter(o=>o.status!=='payment_pending');
  const recent=(days)=>paid.filter(o=>day(o.created)>=day(Date.now()-(days-1)*86400000)).reduce((sum,o)=>sum+o.total,0);
  const prep=orders.map(o=>{
    const from=o.history.find(e=>e.status==='preparing'),to=o.history.find(e=>e.status==='ready');
    return from&&to?(Date.parse(to.created_at)-Date.parse(from.created_at))/60000:null;
  }).filter(n=>n!==null);
  function aggregate(entries) {
    const counts=new Map();
    for(const [key,value] of entries) counts.set(key,(counts.get(key) || 0)+value);
    return [...counts].sort((a,b)=>b[1]-a[1]);
  }
  const panels=[
    ['Best-selling items',aggregate(paid.flatMap(o=>o.sales.map(i=>[i.name,i.quantity]))),v=>v+' sold'],
    ['Sales by category',aggregate(paid.flatMap(o=>o.sales.map(i=>[i.category||'Unassigned',i.price*i.quantity]))),money],
    ['Payment mix',aggregate(paid.map(o=>[methodLabel(o.method),o.total])),money],
    ['Orders by auditorium',aggregate(completed.map(o=>[o.cinema+' · Screen '+o.screen,1])),v=>v+' orders']
  ];
  return <>
    <section className="a-metrics">{[['Daily revenue',money(recent(1))],['Weekly revenue',money(recent(7))],['Monthly revenue',money(recent(30))],['Total orders',completed.length],
      ['Average paid order',money(paid.length?Math.round(paid.reduce((n,o)=>n+o.total,0)/paid.length):0)],['Average prep time',prep.length?(prep.reduce((n,p)=>n+p,0)/prep.length).toFixed(1)+' min':'—']].map(([label,value])=><article className="a-metric" key={label}><div><span>{label}</span><strong>{value}</strong></div></article>)}</section>
    <section className="a-panel a-sales"><div className="a-panel-head"><h2>Revenue over time</h2></div><RevenueChart orders={orders}/></section>
    <div className="a-split">{panels.map(([title,rows,format])=><section className="a-panel" key={title}><div className="a-panel-head"><h2>{title}</h2></div>{rows.length?<div className="a-breakdown">{rows.slice(0,10).map(([name,v])=><div key={name}><span>{name}</span><strong>{format(v)}</strong></div>)}</div>:<Empty>No activity recorded.</Empty>}</section>)}</div>
  </>;
}
function OrderDetail({order,close,update,busy,initialAction}) {
  const [eta,setEta]=useState(order.eta || '');
  const [reason,setReason]=useState('');
  const [action,setAction]=useState(initialAction || '');
  const active=pending.has(order.status);
  return <Modal title={'Order '+order.id} close={close}><div className="a-editor">
    <div className="a-printable"><div className="a-order-head"><Status order={order}/><span>{dateTime(order.created)}</span></div><OrderContents order={order}/></div>
    <div className="a-form-actions left"><Button onClick={()=>window.print()}><Printer size={16}/> Print receipt</Button></div>
    <details className="a-status-history"><summary>Status history</summary>{order.history.map((event,i)=><div key={i}><span>{statuses[event.status]}</span><small>{dateTime(event.created_at)}</small></div>)}</details>
    {active&&<><form onSubmit={e=>{e.preventDefault();update(order,{eta});}}><Field label="Estimated preparation or delivery time"><input maxLength={100} value={eta} onChange={e=>setEta(e.target.value)} placeholder="e.g. 10–15 minutes"/></Field><button className="a-button" disabled={busy}>Save estimate</button></form>
      <div className="a-form-actions left">{order.status==='placed'&&<Button onClick={()=>setAction('rejected')}>Reject order</Button>}<Button onClick={()=>setAction('cancelled')}>Cancel order</Button></div>
      {action&&<form onSubmit={async e=>{e.preventDefault();if(await update(order,{status:action,reason}))setAction('');}}>
        <Field label={action==='rejected'?'Rejection reason':'Cancellation reason'}><textarea required rows="2" maxLength={300} value={reason} onChange={e=>setReason(e.target.value)}/></Field><button className="gold-button" disabled={busy}>{action==='rejected'?'Confirm rejection':'Confirm cancellation'}</button>
      </form>}
    </>}
  </div></Modal>;
}
function AdminApp() {
  const [session,setSession]=useState(null);
  const [profile,setProfile]=useState(null);
  const [page,setPage]=useState('dashboard');
  const [catalog,setCatalog]=useState(blankCatalog);
  const [orders,setOrders]=useState([]);
  const [selected,setSelected]=useState(null);
  const [busy,setBusy]=useState('');
  const [error,setError]=useState('');
  const [toast,setToast]=useState('');
  const [highlight,setHighlight]=useState([]);
  const [drawer,setDrawer]=useState(false);
  const [sound,setSound]=useState(()=>localStorage.getItem('velvet-admin-sound')==='on');
  const [connected,setConnected]=useState(false);
  const [loaded,setLoaded]=useState(false);
  const audio=useRef(null);
  const activeSound=useRef(sound);
  const previous=useRef(null);
  const requestSequence=useRef(0);
  const toastTimer=useRef(null);
  const profileRef=useRef(profile);
  profileRef.current=profile;
  function notify(message) {
    setToast(message);
    clearTimeout(toastTimer.current);
    toastTimer.current=setTimeout(()=>setToast(''),6500);
  }
  function playSound() {
    const ctx=audio.current;
    if(!ctx || ctx.state!=='running') return;
    const oscillator=ctx.createOscillator();
    const gain=ctx.createGain();
    oscillator.frequency.setValueAtTime(640,ctx.currentTime);
    oscillator.frequency.setValueAtTime(880,ctx.currentTime+.1);
    gain.gain.setValueAtTime(.13,ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+.26);
    oscillator.connect(gain).connect(ctx.destination);
    oscillator.start();oscillator.stop(ctx.currentTime+.27);
  }
  async function toggleSound() {
    const enabled=!activeSound.current;
    if(enabled) {
      try {audio.current ||= new AudioContext();await audio.current.resume();} catch {notify('This browser could not enable notification audio.');return;}
    }
    activeSound.current=enabled;setSound(enabled);localStorage.setItem('velvet-admin-sound',enabled?'on':'off');
    if(enabled) playSound();
  }
  async function getSession() {
    setError('');
    try {const state=await api('/session');setSession(state);setProfile(state.profile);}
    catch(e){setError(e.message);}
  }
  useEffect(()=>{getSession();return ()=>clearTimeout(toastTimer.current);},[]);
  useEffect(()=>{
    if(!profile) return;
    let expired=false;
    function handleExpiry(e) {
      if(e.status===401) {
        if(!expired){expired=true;setProfile(null);setError('');}
      } else setError(e.message);
    }
    refresh().catch(handleExpiry);
    const events=new EventSource('/api/admin/order-events');
    events.onopen=()=>setConnected(true);
    events.onmessage=()=>refresh().catch(handleExpiry);
    events.onerror=()=>setConnected(false);
    const poll=setInterval(()=>refresh().catch(handleExpiry),7000);
    return ()=>{events.close();clearInterval(poll);previous.current=null;setConnected(false);setLoaded(false);};
  },[profile]);
  async function refreshOrders() {
    const seq=++requestSequence.current;
    const current=profileRef.current;
    const rows=await api('/orders');
    if(seq!==requestSequence.current || current!==profileRef.current) return;
    const visible=new Set(rows.filter(o=>o.status!=='payment_pending').map(o=>o.id));
    if(previous.current) {
      const fresh=rows.filter(o=>o.status==='placed'&&!previous.current.has(o.id));
      if(fresh.length) {
        setHighlight(last=>[...last,...fresh.map(o=>o.id)].slice(-30));
        notify(fresh.length===1?'New order for Screen '+fresh[0].screen+' · Seat '+fresh[0].seat:fresh.length+' new orders received');
        if(activeSound.current) playSound();
      }
    }
    previous.current=visible;
    setOrders(rows);setLoaded(true);
  }
  async function refreshCatalog() {
    const current=profileRef.current;
    const result=await api('/catalog');
    if(current===profileRef.current) setCatalog(result);
  }
  async function refresh() {await Promise.all([refreshOrders(),refreshCatalog()]);}
  async function perform(path,options) {
    const result=await api(path,options);
    await refresh();
    return result;
  }
  async function update(order,body) {
    if(busy) return false;
    setBusy(order.id);setError('');
    try {
      await perform('/orders/'+order.id,{method:'PATCH',body:{...body,expected:order.status}});
      notify('Order updated');return true;
    } catch(e) {setError(e.message);return false;} finally {setBusy('');}
  }
  async function refund(order) {
    if(busy) return;
    setBusy(order.id);setError('');
    try {const result=await perform('/orders/'+order.id+'/refund',{method:'POST',body:{}});notify('Refund '+result.refundStatus);}
    catch(e){setError(e.message);}finally{setBusy('');}
  }
  async function logout() {
    try{await api('/logout',{method:'POST',body:{}});setProfile(null);setSelected(null);setOrders([]);setCatalog(blankCatalog);setDrawer(false);setPage('dashboard');setError('');setToast('');}
    catch(e){setError(e.message);}
  }
  const open=(id,action='')=>setSelected({id,action});
  const navigate=(id)=>{setPage(id);setDrawer(false);setError('');window.scrollTo(0,0);};
  const order=selected&&orders.find(o=>o.id===selected.id);
  const openCount=orders.filter(o=>o.status==='placed').length;
  const allowMenu=profile?.role==='manager'&&!profile.cinema_id;
  if(!session) return <div className="a-login"><section className="a-login-card panel"><Brand/><p>{error || 'Loading admin sign in…'}</p>{error&&<Button onClick={getSession}>Retry</Button>}</section></div>;
  if(!profile) return <Login session={session} enter={setProfile}/>;
  const title=navigation.find(([id])=>id===page)?.[1];
  return <div className="a-shell">
    {drawer&&<button type="button" className="a-overlay" aria-label="Close navigation" onClick={()=>setDrawer(false)}/>}
    <aside className={'a-sidebar '+(drawer?'open':'')}>
      <div className="a-sidebar-brand"><Brand/><span>OPERATIONS</span></div>
      <nav aria-label="Admin navigation">{navigation.map(([id,label,Icon])=><button key={id} className={page===id?'active':''} aria-current={page===id?'page':undefined} onClick={()=>navigate(id)}><Icon size={18}/><span>{label}</span>{id==='live'&&openCount>0&&<b>{openCount}</b>}</button>)}</nav>
      <div className="a-sidebar-foot"><a href="/" target="_blank" rel="noreferrer"><ExternalLink size={16}/> Customer website</a><button onClick={logout}><LogOut size={17}/> Logout</button></div>
    </aside>
    <main className="a-main"><header className="a-top"><div><button className="a-icon a-mobile-menu" aria-label="Open navigation" onClick={()=>setDrawer(true)}><MenuIcon size={22}/></button><span>Velvet Cinema <em>/</em> Operations</span></div>
      <div className="a-top-actions">{catalog.demo&&<Pill tone="gold">Demo mode</Pill>}<span className={'a-connection '+(connected?'online':'')} title={connected?'Live updates connected':'Checking for updates periodically'}><i/>{connected?'Live':'Syncing'}</span>
        <button className="a-icon" aria-label={sound?'Mute order sounds':'Enable order sounds'} onClick={toggleSound}>{sound?<Bell size={18}/>:<BellOff size={18}/>}</button></div></header>
      <div className="a-content">
        <header className="a-page-heading"><div><div className="a-kicker"><span/> CINEMA OPERATIONS</div><h1>{title}</h1><p>{descriptions[page]}</p></div>
          {page==='dashboard'&&<Button variant="gold" onClick={()=>navigate('live')}><Bell size={17}/> Live Orders <ArrowRight size={16}/></Button>}
        </header>
        <Notice>{error}</Notice>
        {!loaded&&<p className="a-loading" role="status">Loading records…</p>}
        {page==='dashboard'&&<Dashboard orders={orders} catalog={catalog} onOrder={open} navigate={navigate}/>}
        {page==='live'&&<Live orders={orders} highlight={highlight} open={open} update={update} busy={busy}/>}
        {page==='history'&&<History orders={orders} open={open}/>}
        {page==='menu'&&<Catalog key="menu" kind="menu" catalog={catalog} perform={perform} canEdit={allowMenu}/>}
        {page==='stock'&&<Catalog key="stock" kind="stock" catalog={catalog} perform={perform} canEdit={allowMenu}/>}
        {page==='payments'&&<Payments orders={orders} open={open} update={update} refund={refund} busy={busy} allowRefund={catalog.online&&profile.role==='manager'}/>}
        {page==='analytics'&&<Analytics orders={orders}/>}
        {page==='cinemas'&&<Cinemas catalog={catalog} perform={perform} profile={profile}/>}
        {page==='qr'&&<QR catalog={catalog}/>}
        {page==='settings'&&<section className="a-panel"><div className="a-panel-head"><h2>Preferences</h2></div><div className="a-breakdown"><div><span>Order notification sound</span><Button onClick={toggleSound}>{sound?'Turn off':'Turn on'}</Button></div><div><span>Signed in as</span><strong>{profile.email}</strong></div><div><span>Role</span><Pill>{profile.role}</Pill></div><div><span>Data mode</span><strong>{catalog.demo?'Demonstration':'Operational'}</strong></div></div></section>}
      </div>
    </main>
    {order&&<OrderDetail key={order.id+(selected.action || '')} order={order} close={()=>setSelected(null)} update={update} busy={busy===order.id} initialAction={selected.action}/>}
    {toast&&<div className="a-toast" role="status"><Bell size={19}/><span>{toast}</span><button className="a-icon" aria-label="Dismiss notification" onClick={()=>setToast('')}><X size={17}/></button></div>}
  </div>;
}
createRoot(document.getElementById('root')).render(<AdminApp/>);
