import React, {useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {
  ArrowLeft, ArrowRight, Armchair, Banknote, Check, ChevronRight, CircleAlert,
  Clapperboard, Clock3, CreditCard, Film, HandPlatter, LockKeyhole, Mail, MapPin,
  Minus, Phone, Plus, Popcorn, Search, ShoppingBag, Smartphone, Ticket, Trash2, UserRound, X
} from 'lucide-react';
import './styles.css';

const currency = (paise) => new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:paise % 100 ? 2 : 0}).format(paise/100);
const steps = ['Your details','Your seat','Menu'];
const progress = [
  ['placed','Order Placed',Ticket],['accepted','Order Accepted',Check],
  ['preparing','Preparing Your Food',Popcorn],['ready','Your Food Is Ready',Check],['out','Out for Seat Delivery',HandPlatter],['delivered','Delivered',Armchair]
];
const featured = [
  ['sandwich','Sandwiches'],['burger','Gourmet Burgers'],['pizza','Napolitan Pizza'],
  ['nachos','Loaded Nachos'],['pasta','Fresh Pasta'],['dessert','Desserts']
];
const storage = {
  read(key,fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } },
  write(key,value) { try { localStorage.setItem(key,JSON.stringify(value)); } catch {} }
};
const makeKey = () => Array.from(crypto.getRandomValues(new Uint8Array(32)),byte=>byte.toString(16).padStart(2,'0')).join('');
async function api(path,{body,key,signal}={}) {
  const response = await fetch('/api'+path,{
    method:body === undefined?'GET':'POST',signal,cache:'no-store',
    headers:{...(body === undefined?{}:{'Content-Type':'application/json'}),...(key?{'X-Order-Key':key}:{})},
    body:body === undefined?undefined:JSON.stringify(body)
  });
  const result = await response.json().catch(()=>null);
  if (!response.ok || result === null) throw new Error(result?.message || 'Connection interrupted. Please try again.');
  return result;
}
function Brand() {
  return <span className="brand"><span className="brand-icon"><Film size={21}/></span><span><strong>VELVET</strong><small>CINEMA</small></span></span>;
}
function Deco({children}) {
  return <div className="deco-label"><span/>{children}<span/></div>;
}
function Feedback({children}) {
  return children ? <p className="feedback" role="alert"><CircleAlert size={17}/>{children}</p> : null;
}
function Field({label,icon:Icon,children,optional}) {
  return <label className="field"><span>{label}{optional && <small>Optional</small>}</span>
    <div className="field-input">{Icon && <Icon size={17}/ >}{children}</div></label>;
}
function StepProgress({active}) {
  return <ol className="steps" aria-label="Order progress">{steps.map((label,i)=><li key={label} aria-current={i===active?'step':undefined} className={i<=active?'active':''}><b>{i<active?<Check size={12}/>:i+1}</b><span>{label}</span></li>)}</ol>;
}
function Quantity({value,onChange,name,disabled=false}) {
  return <div className="quantity">
    <button type="button" aria-label={'Decrease '+name} onClick={()=>onChange(value-1)} disabled={disabled}><Minus size={15}/></button>
    <span aria-live="polite">{value}</span>
    <button type="button" aria-label={'Increase '+name} onClick={()=>onChange(value+1)} disabled={disabled || value>=20}><Plus size={15}/></button>
  </div>;
}
function Totals({quote}) {
  if (!quote) return null;
  return <dl className="totals">
    <div><dt>Subtotal</dt><dd>{currency(quote.subtotal)}</dd></div>
    <div><dt>Taxes</dt><dd>{currency(quote.tax)}</dd></div>
    {quote.service>0 && <div><dt>Service charge</dt><dd>{currency(quote.service)}</dd></div>}
    <div className="grand"><dt>Total payable</dt><dd>{currency(quote.total)}</dd></div>
  </dl>;
}
function Seats({name,cinema,screen,seat}) {
  return <div className="seat-card"><span className="seat-icon"><Armchair size={23}/></span><div><strong>{cinema || 'Your seat'}</strong>
    <small>{name && name+' · '}{screen && 'Screen '+screen+' · '}{seat?'Seat '+seat:'Enter your seat number'}</small></div></div>;
}
function startCheckout(payment,customer) {
  return new Promise((resolve,reject)=>{
    function open() {
      try {
        const checkout = new window.Razorpay({
          ...payment,name:'Velvet Cinema',description:'In-seat dining',
          prefill:{name:customer.name,...(customer.mobile?{contact:'+91'+customer.mobile}:{}),email:customer.email,method:'upi'},
          config:{display:{blocks:{upi:{name:'Pay via UPI',instruments:[{method:'upi'}]}},sequence:['block.upi'],preferences:{show_default_blocks:false}}},
          theme:{color:'#141D3D'},handler:resolve,
          modal:{ondismiss:()=>reject(new Error('Payment window closed. You can retry or check its status.'))}
        });
        checkout.on('payment.failed',()=>reject(new Error('Payment failed. Please retry or check the payment status.')));
        checkout.open();
      } catch { reject(new Error('The payment window could not open. Please retry.')); }
    }
    if (window.Razorpay) return open();
    const script = document.createElement('script');
    script.src='https://checkout.razorpay.com/v1/checkout.js';
    script.onload=open;
    script.onerror=()=>{script.remove();reject(new Error('Could not load online checkout. Please retry.'));};
    document.head.append(script);
  });
}
function App() {
  const [catalog,setCatalog]=useState(null);
  const [catalogError,setCatalogError]=useState('');
  const [screen,setScreen]=useState('welcome');
  const [customer,setCustomer]=useState({name:'',mobile:'',email:''});
  const [location,setLocation]=useState({cinema:'',auditorium:'',seat:''});
  const [confirmedSeat,setConfirmedSeat]=useState(null);
  const [selection,setSelection]=useState('all');
  const [diet,setDiet]=useState('All');
  const [query,setQuery]=useState('');
  const [cart,setCart]=useState(()=>storage.read('velvet-cart',[]));
  const [note,setNote]=useState('');
  const [method,setMethod]=useState('cash');
  const [quote,setQuote]=useState(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [variantItem,setVariantItem]=useState(null);
  const [chosenVariant,setChosenVariant]=useState('');
  const [receipt,setReceipt]=useState(()=>storage.read('velvet-order',null));
  const [order,setOrder]=useState(null);
  const [failed,setFailed]=useState(false);
  const [simulateFailure,setSimulateFailure]=useState(false);
  const checkout=useRef(null);
  const submitting=useRef(false);
  const form=useRef(null);
  const firstRender=useRef(true);
  const qr = new URLSearchParams(window.location.search);
  const qrCinema = catalog?.cinemas.find(c=>c.id===qr.get('cinema'));
  const qrScreen = catalog?.screens.find(a=>a.cinema_id===qrCinema?.id && (a.number===qr.get('screen') || a.id===qr.get('screen')));
  const itemCount=cart.reduce((sum,line)=>sum+line.quantity,0);
  const displaySeat={name:customer.name,cinema:catalog?.cinemas.find(c=>c.id===location.cinema)?.name,screen:catalog?.screens.find(a=>a.id===location.auditorium)?.number,seat:location.seat};

  async function loadCatalog(signal) {
    setCatalogError('');
    try { setCatalog(await api('/catalog',{signal})); }
    catch(error) { if (error.name!=='AbortError') setCatalogError(error.message); }
  }
  useEffect(()=>{
    const controller=new AbortController();
    loadCatalog(controller.signal);
    const events=new EventSource('/api/catalog/events');
    events.onmessage=event=>{setCatalog(JSON.parse(event.data));setCatalogError('');};
    const fallback=setInterval(()=>{if(events.readyState!==EventSource.OPEN) loadCatalog(controller.signal);},5000);
    return ()=>{clearInterval(fallback);events.close();controller.abort();};
  },[]);
  useEffect(()=>{
    if (qrCinema) setLocation(previous=>({...previous,cinema:qrCinema.id,auditorium:qrScreen?.id || '',seat:qr.get('seat')?.toUpperCase() || previous.seat}));
  },[qrCinema?.id,qrScreen?.id]);
  useEffect(()=>storage.write('velvet-cart',cart),[cart]);
  useEffect(()=>{
    if (firstRender.current) { firstRender.current=false; return; }
    window.scrollTo(0,0);
    document.querySelector('main h1')?.focus({preventScroll:true});
  },[screen]);
  useEffect(()=>{
    if (!['cart','payment'].includes(screen) || !cart.length) return;
    const controller=new AbortController();
    setQuote(null);
    api('/quote',{body:{items:cart},signal:controller.signal}).then(setQuote).catch(error=>{
      if (error.name!=='AbortError') setError(error.message);
    });
    return ()=>controller.abort();
  },[cart,screen]);
  useEffect(()=>{
    if (screen!=='tracking' || !receipt) return;
    const controller=new AbortController();
    async function refresh() {
      try {setOrder(await api('/orders/'+receipt.id,{key:receipt.key,signal:controller.signal}));setError('');}
      catch(error){if(error.name!=='AbortError')setError(error.message);}
    }
    let interval;
    async function connect() {
      try {
        const response=await fetch('/api/orders/'+receipt.id+'/events',{
          signal:controller.signal,headers:{'X-Order-Key':receipt.key}
        });
        if (!response.ok || !response.body) throw new Error('Tracking stream unavailable');
        const reader=response.body.pipeThrough(new TextDecoderStream()).getReader();
        let pending='';
        while (true) {
          const {value,done}=await reader.read();
          if (done) break;
          pending+=value;
          let boundary;
          while ((boundary=pending.indexOf('\n\n'))>=0) {
            const event=pending.slice(0,boundary);
            pending=pending.slice(boundary+2);
            if (event.startsWith('data: ')) {
              setOrder(JSON.parse(event.slice(6)));
              setError('');
            }
          }
        }
      } catch {
        // Polling supports browsers and proxies that cannot stream responses.
      }
      if (!controller.signal.aborted) {
        refresh();
        interval=setInterval(refresh,3000);
      }
    }
    connect();
    return ()=>{clearInterval(interval);controller.abort();};
  },[screen,receipt]);
  useEffect(()=>{
    if (variantItem) document.querySelector('#variant-dialog')?.showModal();
  },[variantItem]);

  function go(next) {setError('');setScreen(next);}
  function goMenu() { go(confirmedSeat?'menu':'welcome'); if (!confirmedSeat) requestAnimationFrame(()=>form.current?.scrollIntoView({block:'center',behavior:'smooth'})); }
  function chooseCategory(id) {setSelection(id);setDiet('All');setQuery('');goMenu();}
  function updateCustomer(event) {
    const {name,value}=event.target;
    setCustomer(previous=>({...previous,[name]:name==='mobile'?value.replace(/\D/g,'').slice(0,10):value}));
  }
  function submitCustomer(event) {
    event.preventDefault();
    if (customer.name.trim().length<2) return setError('Enter your full name.');
    if (!/^\d{10}$/.test(customer.mobile)) return setError('Enter a 10-digit mobile number.');
    go('seat');
  }
  async function submitSeat(event) {
    event.preventDefault();
    setBusy(true);setError('');
    try {
      const checked=await api('/seat',{body:location});
      setLocation(previous=>({...previous,seat:checked.seat}));
      setConfirmedSeat(checked);go('menu');
    } catch(error){setError(error.message);}
    finally{setBusy(false);}
  }
  function quantity(id,variant,value) {
    setError('');
    setCart(previous=>{
      const match=previous.find(line=>line.id===id && line.variant===variant);
      if (value<=0) return previous.filter(line=>line!==match);
      if (match) return previous.map(line=>line===match?{...line,quantity:value}:line);
      return [...previous,{id,variant,quantity:value}];
    });
  }
  function addVariant(event) {
    event.preventDefault();
    const existing=cart.find(line=>line.id===variantItem.id && line.variant===chosenVariant);
    if (existing?.quantity>=20) return;
    quantity(variantItem.id,chosenVariant,(existing?.quantity || 0)+1);
    setVariantItem(null);
  }
  function localItem(line) {
    const item=catalog?.items.find(item=>item.id===line.id);
    const variant=catalog?.variants.find(variant=>variant.id===line.variant);
    return {...line,name:item?.name || 'Unavailable item',variantName:variant?.name,image:item?.image,price:(item?.price || 0)+(variant?.price_delta || 0)};
  }
  const localTotal=cart.map(localItem).reduce((sum,line)=>sum+line.price*line.quantity,0);
  function completeOrder(result,key) {
    const saved={id:result.id,key};
    storage.write('velvet-order',saved);setReceipt(saved);setOrder(result);
    if(result.status==='payment_pending') {setFailed(true);go('payment');return;}
    if(['cancelled','rejected'].includes(result.status)) {checkout.current=null;go('tracking');return;}
    setCart([]);setNote('');checkout.current=null;setFailed(false);go('confirmation');
  }
  async function submitOrder() {
    if (submitting.current || !quote) return;
    if (order?.status==='payment_pending' && receipt && checkout.current?.key!==receipt.key) {
      return go('tracking');
    }
    if (method==='demo' && simulateFailure) {
      setSimulateFailure(false);
      setError('Demo payment declined. You can retry the checkout.');
      setFailed(true);
      return;
    }
    submitting.current=true;setBusy(true);setError('');setFailed(false);
    const payload={...customer,...location,items:cart,instructions:note,method,expectedTotal:quote.total};
    const fingerprint=JSON.stringify(payload);
    if (!checkout.current || checkout.current.fingerprint!==fingerprint) checkout.current={key:makeKey(),fingerprint};
    const key=checkout.current.key;
    try {
      if (order?.status==='payment_pending' && receipt?.key!==key) return go('tracking');
      const result=await api('/orders',{body:payload,key});
      if (!result.payment) return completeOrder(result.order,key);
      const saved={id:result.order.id,key};
      storage.write('velvet-order',saved);setReceipt(saved);setOrder(result.order);
      const proof=await startCheckout(result.payment,customer);
      const verified=await api('/orders/'+result.order.id+'/payment',{body:proof,key});
      completeOrder(verified,key);
      if (verified.status==='payment_pending') setError('Your payment is awaiting confirmation. Check its status before retrying.');
    } catch(error) {setError(error.message);setFailed(true);}
    finally{submitting.current=false;setBusy(false);}
  }
  async function checkPayment() {
    if (!receipt || busy) return;
    setBusy(true);
    try {
      const result=await api('/orders/'+receipt.id,{key:receipt.key});
      if (result.status==='payment_pending') {setError('Payment is still pending. If you were charged, wait for bank confirmation before trying again.');return;}
      completeOrder(result,receipt.key);
    } catch(error) {setError(error.message);}
    finally {setBusy(false);}
  }
  async function resumePayment() {
    if (!receipt || submitting.current) return;
    submitting.current=true;
    setBusy(true);
    setError('');
    const {id,key}=receipt;
    try {
      const result=await api('/orders/'+id+'/resume',{body:{},key});
      if (!result.payment) return completeOrder(result.order,key);
      const proof=await startCheckout(result.payment,{...customer,name:result.order.name});
      const verified=await api('/orders/'+id+'/payment',{body:proof,key});
      if (verified.status==='payment_pending') setError('Awaiting payment verification. Tracking will update when payment is confirmed.');
      else completeOrder(verified,key);
    } catch(error) {setError(error.message);}
    finally {setBusy(false);submitting.current=false;}
  }
  function startOver() {setConfirmedSeat(null);setSelection('all');setQuery('');setDiet('All');go('welcome');}

  const visible=catalog?.items.filter(item=>(selection==='all' || item.category_id===selection) &&
    (diet==='All' || (diet==='Veg')===Boolean(item.vegetarian)) &&
    (item.name+' '+item.description).toLowerCase().includes(query.toLowerCase().trim())) || [];
  const back=(label,to)=><button className="text-button back" onClick={()=>go(to)}><ArrowLeft size={17}/>{label}</button>;
  const featuredTiles=<section className="featured shell" id="featured">
    <div className="feature-heading"><div><Deco>THE CONCESSIONS</Deco><h2>A taste of what awaits</h2></div>
      <button className="text-button feature-link" onClick={goMenu}>Explore the menu <ArrowRight size={16}/></button>
    </div>
    <div className="feature-grid">{featured.map(([id,label])=><button className="feature-tile" key={id} onClick={()=>chooseCategory(id)}>
      <img src={'/images/'+id+'.webp'} alt="" width="320" height="190"/><span>{label}<ChevronRight size={15}/></span>
    </button>)}</div>
  </section>;

  return <>
    <header className="topbar"><div className="shell topbar-inner">
      <button className="brand-button" aria-label="Velvet Cinema home" onClick={()=>go('welcome')}><Brand/></button>
      <div className="header-actions">{catalog?.demo && <span className="demo-tag"><i/> Demo mode</span>}
        {receipt && <button className="text-button order-link" onClick={()=>go('tracking')}><Ticket size={17}/><span>My order</span></button>}
        {confirmedSeat && <button className="icon-button header-cart" aria-label={'Cart, '+itemCount+' items'} onClick={()=>go('cart')}><ShoppingBag size={19}/>{itemCount>0 && <b>{itemCount}</b>}</button>}
      </div>
    </div></header>

    <main>
      {screen==='welcome' && <>
        <section className="hero"><div className="hero-shade"/><div className="shell hero-inner">
          <div className="hero-copy"><Deco>THE IN-SEAT DINING EXPERIENCE</Deco>
            <h1 tabIndex="-1">Elevate Your<br/>Cinema <em>Experience</em></h1>
            <p>Your favourite flavours, delivered directly to your seat.</p>
            <div className="hero-perks"><span><Armchair size={17}/> In-seat delivery</span><span><Clapperboard size={17}/> Cinema favourites</span></div>
          </div>
          <div className="panel welcome-panel" ref={form}><StepProgress active={0}/>
            <div className="form-heading"><h2>Let’s get you started</h2><p>Enter your details to begin your order.</p></div>
            <form onSubmit={submitCustomer}>
              <Field label="Full name" icon={UserRound}><input name="name" value={customer.name} onChange={updateCustomer} placeholder="Enter your full name" autoComplete="name" required minLength={2} maxLength={80}/></Field>
              <Field label="Mobile number" icon={Phone}><span className="dial-code">+91</span><input name="mobile" type="tel" inputMode="numeric" value={customer.mobile} onChange={updateCustomer} placeholder="10-digit mobile number" autoComplete="tel-national" required pattern="[0-9]{10}"/></Field>
              <Field label="Email address" icon={Mail} optional><input name="email" type="email" value={customer.email} onChange={updateCustomer} placeholder="Enter your email address" autoComplete="email" maxLength={160}/></Field>
              <Feedback>{error}</Feedback>
              <button className="gold-button full">Continue <ArrowRight size={18}/></button>
              <p className="privacy"><LockKeyhole size={13}/> {catalog?.demo?'Use sample details in this demo. No food is dispatched.':'Your details are used for order processing and delivery.'}</p>
            </form>
          </div>
        </div></section>
        {featuredTiles}
      </>}

      {screen==='seat' && <section className="shell focused">
        {back('Back to your details','welcome')}
        <div className="panel step-panel"><StepProgress active={1}/>
          <Deco>YOUR DELIVERY DETAILS</Deco><h1 tabIndex="-1">Where Are You Seated?</h1>
          <p className="muted">Use the cinema, screen and seat printed on your ticket.</p>
          {catalogError && <><Feedback>{catalogError}</Feedback><button className="text-button" onClick={()=>loadCatalog()}>Retry loading locations <ArrowRight size={15}/></button></>}
          <form onSubmit={submitSeat}>
            <Field label="Cinema location" icon={MapPin}><select required value={location.cinema} disabled={Boolean(qrCinema)} onChange={e=>setLocation({...location,cinema:e.target.value,auditorium:''})}>
              <option value="">{catalog?'Select your cinema':'Loading cinemas…'}</option>{catalog?.cinemas.map(c=><option value={c.id} key={c.id}>{c.name}</option>)}</select></Field>
            <Field label="Screen number" icon={Film}><select required value={location.auditorium} disabled={!location.cinema || Boolean(qrScreen)} onChange={e=>setLocation({...location,auditorium:e.target.value})}>
              <option value="">Select your screen</option>{catalog?.screens.filter(a=>a.cinema_id===location.cinema).map(a=><option value={a.id} key={a.id}>Screen {a.number}</option>)}</select></Field>
            <Field label="Seat number" icon={Armchair}><input value={location.seat} required placeholder="e.g. F12" maxLength={6} onChange={e=>setLocation({...location,seat:e.target.value.toUpperCase()})}/></Field>
            <Seats {...displaySeat}/><Feedback>{error}</Feedback>
            <button className="gold-button full" disabled={busy || !catalog}>{busy?'Checking your seat…':'Explore Menu'} <ArrowRight size={18}/></button>
          </form>
        </div>
      </section>}

      {screen==='menu' && <section className="shell menu-page">
        <div className="menu-intro"><Deco>THE CONCESSIONS</Deco><h1 tabIndex="-1">Welcome, {customer.name.trim()}</h1>
          <p><Armchair size={17}/> Delivering to Screen {confirmedSeat?.screen} • Seat {confirmedSeat?.seat}<button className="text-button" onClick={()=>go('seat')}>Edit seat</button></p>
        </div>
        <div className="menu-tools"><label className="search"><Search size={19}/><input type="search" aria-label="Search menu" placeholder="Search the menu" value={query} onChange={e=>setQuery(e.target.value)}/></label>
          <div className="diet" aria-label="Diet filters">{['All','Veg','Non-Veg'].map(option=><button key={option} aria-pressed={diet===option} onClick={()=>setDiet(option)}>{option!=='All' && <i className={option==='Veg'?'veg':'nonveg'}/ >}{option}</button>)}</div></div>
        <nav className="categories" aria-label="Menu categories">{[{id:'all',name:'All items'},...(catalog?.categories || [])].map(category=>
          <button key={category.id} className={selection===category.id?'selected':''} aria-pressed={selection===category.id} onClick={()=>setSelection(category.id)}>{category.name}</button>)}</nav>
        <div className="menu-heading"><h2>{catalog?.categories.find(category=>category.id===selection)?.name || 'All favourites'}</h2>{catalog?.demo && <span>Sample prices in INR</span>}</div>
        <div className="product-grid">{visible.map(item=>{
          const options=catalog.variants.filter(variant=>variant.item_id===item.id);
          const available=item.available && (!options.length || options.some(variant=>variant.available));
          const count=cart.find(line=>line.id===item.id && !line.variant)?.quantity || 0;
          const selected=cart.filter(line=>line.id===item.id && line.variant);
          return <article className="product" key={item.id}>
            <div className="product-image"><img src={item.image} alt="" loading="lazy" width="420" height="250"/>
              <span className={'food-tag '+(item.vegetarian?'veg':'nonveg')}><i/>{item.vegetarian?'Veg':'Non-Veg'}</span>
              {!available && <span className="sold-out">Sold Out</span>}
            </div>
            <div className="product-content"><h3>{item.name}</h3><p>{item.description}</p>
              {selected.map(line=><div key={line.variant} className="variant-line"><small>{options.find(option=>option.id===line.variant)?.name}</small><Quantity name={item.name+' '+options.find(option=>option.id===line.variant)?.name} value={line.quantity} onChange={value=>quantity(item.id,line.variant,value)} disabled={!available}/></div>)}
              <div className="product-bottom"><strong>{options.length?'From ':''}{currency(item.price+(options.length && options.some(option=>option.available) ? Math.min(...options.filter(option=>option.available).map(option=>option.price_delta)) : 0))}</strong>
                {available && (count?<Quantity value={count} name={item.name} onChange={value=>quantity(item.id,null,value)}/>:<button className="gold-button add" aria-label={'Add '+item.name} onClick={()=>{
                  if (options.length){setVariantItem(item);setChosenVariant(options.find(option=>option.available)?.id || '');}
                  else quantity(item.id,null,1);
                }}>ADD <Plus size={15}/></button>)}
              </div>
            </div>
          </article>;
        })}</div>
        {!visible.length && <div className="panel empty"><Search size={30}/><h2>No items found</h2><p>Try a different search or clear your filters.</p><button className="outline-button" onClick={()=>{setQuery('');setDiet('All');setSelection('all');}}>Clear filters</button></div>}
        {itemCount>0 && <div className="sticky-cart"><div><ShoppingBag size={22}/><span><strong>{itemCount} {itemCount===1?'item':'items'}</strong><small>{currency(localTotal)} subtotal</small></span></div><button className="gold-button" onClick={()=>go('cart')}>View Cart <ArrowRight size={17}/></button></div>}
      </section>}

      {screen==='cart' && <section className="shell page">
        {back('Back to menu','menu')}<Deco>YOUR SELECTION</Deco><h1 tabIndex="-1">Your Cart</h1>
        {cart.length?<div className="checkout-grid">
          <section className="panel basket"><h2>Order items</h2>
            {cart.map(raw=>{
              const line=localItem(raw);
              return <article className="basket-row" key={line.id+(line.variant || '')}>
                {line.image && <img src={line.image} alt=""/>}<div className="basket-item"><h3>{line.name}</h3>
                  {line.variantName && <p>{line.variantName}</p>}<strong>{currency(line.price)} each</strong></div>
                <div className="basket-actions"><Quantity name={line.name} value={line.quantity} onChange={value=>quantity(line.id,line.variant,value)}/>
                  <button className="text-button remove" aria-label={'Remove '+line.name} onClick={()=>quantity(line.id,line.variant,0)}><Trash2 size={15}/> Remove</button></div>
              </article>;
            })}
            <Field label="Special food instructions" optional><textarea rows={3} placeholder="Add a note for the kitchen" value={note} maxLength={300} onChange={e=>setNote(e.target.value)}/></Field>
          </section>
          <aside className="panel summary"><h2>Order summary</h2><Seats {...displaySeat}/><Totals quote={quote}/>
            <Feedback>{error}</Feedback>{!quote && !error && <p role="status" className="muted">Calculating total…</p>}
            <button className="gold-button full" disabled={!quote} onClick={()=>{setFailed(false);go('payment');}}>Proceed to Payment <ArrowRight size={18}/></button>
          </aside>
        </div>:<div className="panel empty"><ShoppingBag size={36}/><h2>Your cart is empty</h2><p>Pick something from the menu to get started.</p><button className="gold-button" onClick={goMenu}>Explore Menu <ArrowRight size={18}/></button></div>}
      </section>}

      {screen==='payment' && <section className="shell page">
        {back('Back to cart','cart')}<Deco>CHECKOUT</Deco><h1 tabIndex="-1">Payment</h1>
        <div className="checkout-grid"><section className="panel basket"><h2>Choose how to pay</h2>
          <label className={'pay-option '+(method==='cash'?'chosen':'')}><Banknote size={24}/><span><strong>Cash on Delivery</strong><small>Pay in cash when your order arrives at your seat.</small></span><input type="radio" name="payment" checked={method==='cash'} disabled={busy || order?.status==='payment_pending'} onChange={()=>{setMethod('cash');setFailed(false);setError('');}}/></label>
          <label className={'pay-option '+(method!=='cash'?'chosen':'')}><Smartphone size={24}/><span><strong>Pay Online via UPI {catalog?.demo && <em>Demo</em>}</strong>
            <small>{catalog?.demo?'Simulated checkout. No money will be charged.':'Google Pay, PhonePe, Paytm, BHIM and supported UPI apps.'}{!catalog?.demo && !catalog?.online?' Online payment is unavailable.':''}</small></span>
            <input type="radio" name="payment" checked={method!=='cash'} disabled={busy || (!catalog?.demo && !catalog?.online)} onChange={()=>{setMethod(catalog.demo?'demo':'upi');setFailed(false);setError('');}}/></label>
          {method==='demo' && <label className="demo-failure"><input type="checkbox" checked={simulateFailure} onChange={e=>setSimulateFailure(e.target.checked)}/> Simulate a declined payment</label>}
          <Feedback>{error}</Feedback>
          {failed && receipt && order?.status==='payment_pending' && <button className="outline-button" onClick={checkPayment} disabled={busy}>Check payment status</button>}
        </section><aside className="panel summary"><h2>Amount due</h2><Seats {...displaySeat}/><Totals quote={quote}/>
          {!quote && !error && <p className="muted" role="status">Calculating total…</p>}
          <button className="gold-button full" onClick={submitOrder} disabled={busy || !quote}>{busy?'Processing…':failed?'Retry checkout':method==='upi'?'Pay via UPI':'Place Order'} <ArrowRight size={18}/></button>
          <p className="privacy"><LockKeyhole size={13}/> Prices are verified at checkout.</p>
        </aside></div>
      </section>}

      {screen==='confirmation' && order && <section className="shell focused receipt-page">
        <div className="panel step-panel confirmation"><div className="success-mark"><Check size={36}/></div>
          <Deco>ORDER {order.id}</Deco><h1 tabIndex="-1">Your Order Is Confirmed!</h1>
          <p className="muted">Sit back, relax and enjoy your movie. We'll bring your favourites directly to your seat.</p>
          <Seats {...order}/><div className="receipt-items">{order.items.map((line,i)=><div key={i}><span>{line.quantity} × {line.name}{line.variant_name?' · '+line.variant_name:''}</span><strong>{currency(line.price*line.quantity)}</strong></div>)}</div>
          <Totals quote={order}/><p className="receipt-payment"><CreditCard size={17}/>{order.method==='cash'?'Cash on Delivery':order.method==='demo'?'Demo UPI':'Online UPI'} · {order.paymentStatus==='paid'?'Paid':order.paymentStatus==='demo'?'Simulated':'Payment due'}</p>
          {order.eta && <p className="receipt-payment"><Clock3 size={17}/>{order.eta}</p>}
          <button className="gold-button full" onClick={()=>go('tracking')}>Track My Order <ArrowRight size={18}/></button>
        </div>
      </section>}

      {screen==='tracking' && <section className="shell focused receipt-page">
        <button className="text-button back" onClick={startOver}><ArrowLeft size={17}/>Back to welcome</button>
        <div className="panel step-panel tracking"><Deco>IN-SEAT DELIVERY</Deco><h1 tabIndex="-1">Track Your Order</h1>
          <Feedback>{error}</Feedback>
          {!order && !error && <p className="muted" role="status">Loading your order…</p>}
          {order && <>
            <p className="muted">Order {order.id}{catalog?.demo?' · Demo tracking':''}</p><Seats {...order}/>
            {order.eta && <p className="receipt-payment"><Clock3 size={17}/>{order.eta}</p>}
            {['cancelled','rejected'].includes(order.status)?<Feedback>{'Order '+order.status+'. '+(order.reason || 'Please contact the cinema for help.')}</Feedback>:
            order.status==='payment_pending'?<div><Feedback>{order.paymentStatus==='failed'?'Payment failed. Return to checkout to retry.':'Awaiting payment verification.'}</Feedback>
            <button className="outline-button" onClick={resumePayment} disabled={busy}>{busy?'Checking payment…':'Resume UPI checkout'}</button></div>:
            <ol className="tracking-list" aria-label="Order status" aria-live="polite">{progress.map(([id,label,Icon],index)=>{
              const stage=progress.findIndex(([id])=>id===order.status);
              const time=order.history.find(entry=>entry.status===id)?.created_at;
              return <li key={id} className={index<=stage?'reached':''} aria-current={index===stage?'step':undefined}><span className="track-icon"><Icon size={20}/></span><div><strong>{label}</strong>{time && <small>{new Date(time).toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit'})}</small>}</div>{index===stage && <span className="current">Current</span>}</li>;
            })}</ol>}
            <p className="receipt-payment"><CreditCard size={17}/>{currency(order.total)} · {order.paymentStatus==='paid'?'Paid':order.paymentStatus==='demo'?'Demo payment':order.method==='cash'?'Cash on Delivery':'UPI'}</p>
          </>}
        </div>
      </section>}
    </main>

    <footer className="footer"><div className="shell footer-inner"><span className="footer-brand"><Film size={17}/> Velvet Cinema</span><span>Your Seat. Your Feast. Your Cinema.</span><span>In-seat dining</span></div></footer>
    {variantItem && <dialog id="variant-dialog" onCancel={()=>setVariantItem(null)} className="panel variant-dialog"><form onSubmit={addVariant}>
      <div className="dialog-heading"><div><Deco>CHOOSE YOUR FLAVOUR</Deco><h2>{variantItem.name}</h2></div><button type="button" className="icon-button" aria-label="Close flavour options" onClick={()=>setVariantItem(null)}><X size={20}/></button></div>
      {catalog.variants.filter(variant=>variant.item_id===variantItem.id).map(variant=><label className="pay-option" key={variant.id}><input type="radio" name="flavour" value={variant.id} checked={chosenVariant===variant.id} disabled={!variant.available} onChange={()=>setChosenVariant(variant.id)}/><span><strong>{variant.name}</strong><small>{variant.available?currency(variantItem.price+variant.price_delta):'Sold Out'}</small></span></label>)}
      <button className="gold-button full" disabled={!chosenVariant || (cart.find(line=>line.id===variantItem.id && line.variant===chosenVariant)?.quantity || 0)>=20}>Add to cart <Plus size={18}/></button>
    </form></dialog>}
  </>;
}

createRoot(document.getElementById('root')).render(<App/>);
