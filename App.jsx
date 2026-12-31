import React, { useEffect, useMemo, useState } from "react";
import { supabase, supabaseReady } from "./lib/supabase";
import { passkeyRequest } from "./lib/api";
import { startRegistration } from "@simplewebauthn/browser";
import { ShoppingBag, Search, ShieldCheck, Utensils, LogOut, Plus, ImageUp, Settings, PackageCheck, MessageCircle, X, Menu, LockKeyhole } from "lucide-react";

const money = n => `₦${Number(n || 0).toLocaleString("en-NG")}`;
const blankProduct = { name:"", description:"", category:"Meals", price:"", image_url:"", available:true };
const initialBank = { bank_name:"", account_name:"", account_number:"", instructions:"" };

export default function App() {
  const [session,setSession] = useState(null);
  const [profile,setProfile] = useState(null);
  const [products,setProducts] = useState([]);
  const [bank,setBank] = useState(initialBank);
  const [settings,setSettings] = useState({ business_name:"Restaurant", whatsapp_number:"", delivery_fee:0 });
  const [loading,setLoading] = useState(true);
  const [authMode,setAuthMode] = useState("login");
  const [auth,setAuth] = useState({ email:"", password:"", full_name:"" });
  const [search,setSearch] = useState("");
  const [category,setCategory] = useState("All");
  const [cart,setCart] = useState([]);
  const [page,setPage] = useState("shop");
  const [notice,setNotice] = useState("");
  const [busy,setBusy] = useState(false);
  const [product,setProduct] = useState(blankProduct);
  const [editing,setEditing] = useState(null);
  const [orders,setOrders] = useState([]);
  const [checkout,setCheckout] = useState({ customer_name:"", phone:"", address:"", notes:"" });
  const isAdmin = profile?.role === "admin";

  useEffect(() => {
    if (!supabaseReady) { setLoading(false); return; }
    supabase.auth.getSession().then(({data}) => setSession(data.session));
    const {data:{subscription}} = supabase.auth.onAuthStateChange((_event,next) => setSession(next));
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => { if (session?.user) loadAccount(); else { setProfile(null); setLoading(false); } }, [session]);

  async function loadAccount() {
    setLoading(true);
    const [{data:p},{data:items},{data:b},{data:s}] = await Promise.all([
      supabase.from("profiles").select("*").eq("id",session.user.id).maybeSingle(),
      supabase.from("products").select("*").order("created_at",{ascending:false}),
      supabase.from("store_settings").select("*").eq("id",1).maybeSingle(),
      supabase.from("store_settings").select("*").eq("id",1).maybeSingle()
    ]);
    setProfile(p);
    setProducts(items || []);
    if (b) setBank({bank_name:b.bank_name||"",account_name:b.account_name||"",account_number:b.account_number||"",instructions:b.payment_instructions||""});
    if (s) setSettings({business_name:s.business_name||"Restaurant",whatsapp_number:s.whatsapp_number||"",delivery_fee:s.delivery_fee||0});
    setLoading(false);
  }

  async function refreshProducts() {
    const {data,error} = await supabase.from("products").select("*").order("created_at",{ascending:false});
    if (!error) setProducts(data || []);
  }
  async function signIn(e) {
    e.preventDefault(); setBusy(true); setNotice("");
    try {
      if (authMode === "signup") {
        const {error} = await supabase.auth.signUp({email:auth.email,password:auth.password,options:{data:{full_name:auth.full_name}}});
        if (error) throw error;
        setNotice("Account created. Check your email if confirmation is enabled, then log in.");
        setAuthMode("login");
      } else {
        const {error} = await supabase.auth.signInWithPassword({email:auth.email,password:auth.password});
        if (error) throw error;
      }
    } catch(err) { setNotice(err.message); } finally { setBusy(false); }
  }
  async function googleLogin() {
    const {error} = await supabase.auth.signInWithOAuth({provider:"google",options:{redirectTo:window.location.origin}});
    if (error) setNotice(error.message);
  }
  async function logout() { await supabase.auth.signOut(); setCart([]); setPage("shop"); }
  async function registerPasskey() {
    try {
      setBusy(true);
      const token = session?.access_token;
      const options = await passkeyRequest("register-options",token);
      const credential = await startRegistration({optionsJSON:options});
      await passkeyRequest("register-verify",token,{response:credential});
      setNotice("Passkey registered. You can use your device screen lock or biometrics where supported.");
    } catch(e) { setNotice(e.message || "Passkey registration failed"); } finally { setBusy(false); }
  }
  async function saveProduct(e) {
    e.preventDefault();
    if (!product.name.trim() || Number(product.price) < 0) return setNotice("Enter a product name and a valid price.");
    setBusy(true);
    try {
      const payload = {...product,price:Number(product.price),available:Boolean(product.available)};
      const query = editing ? supabase.from("products").update(payload).eq("id",editing) : supabase.from("products").insert(payload);
      const {error} = await query;
      if (error) throw error;
      setProduct(blankProduct); setEditing(null); await refreshProducts(); setNotice("Product saved.");
    } catch(e) { setNotice(e.message); } finally { setBusy(false); }
  }
  async function uploadImage(file) {
    if (!file) return;
    if (!file.type.startsWith("image/")) return setNotice("Choose an image file.");
    if (file.size > 5*1024*1024) return setNotice("Image must be 5 MB or smaller.");
    const ext = file.name.split(".").pop().toLowerCase();
    const path = `${session.user.id}/${crypto.randomUUID()}.${ext}`;
    const {error} = await supabase.storage.from("product-images").upload(path,file,{upsert:false});
    if (error) return setNotice(error.message);
    const {data} = supabase.storage.from("product-images").getPublicUrl(path);
    setProduct(v=>({...v,image_url:data.publicUrl}));
  }
  function addToCart(item) {
    setCart(old => {
      const found=old.find(x=>x.id===item.id);
      return found ? old.map(x=>x.id===item.id?{...x,quantity:x.quantity+1}:x) : [...old,{...item,quantity:1}];
    });
    setNotice(`${item.name} added to cart.`);
  }
  const total = cart.reduce((sum,x)=>sum+x.price*x.quantity,0);
  async function placeOrder(e) {
    e.preventDefault(); if (!cart.length) return;
    setBusy(true);
    try {
      const {error} = await supabase.from("orders").insert({
        customer_id:session.user.id, customer_name:checkout.customer_name, phone:checkout.phone,
        delivery_address:checkout.address, notes:checkout.notes,
        items:cart.map(x=>({product_id:x.id,name:x.name,price:x.price,quantity:x.quantity})),
        subtotal:total, delivery_fee:Number(settings.delivery_fee||0), total:total+Number(settings.delivery_fee||0),
        status:"pending", payment_method:"bank_transfer", payment_status:"awaiting_confirmation"
      });
      if (error) throw error;
      setCart([]); setPage("orders"); setNotice("Order submitted. Transfer to the bank account shown and wait for admin confirmation.");
      await loadOrders();
    } catch(e) { setNotice(e.message); } finally { setBusy(false); }
  }
  async function loadOrders() {
    const q = supabase.from("orders").select("*").order("created_at",{ascending:false});
    const {data,error} = isAdmin ? await q : await q.eq("customer_id",session.user.id);
    if (!error) setOrders(data||[]);
  }
  async function saveSettings(e) {
    e.preventDefault(); setBusy(true);
    try {
      const {error} = await supabase.from("store_settings").update({
        business_name:settings.business_name,whatsapp_number:settings.whatsapp_number,
        delivery_fee:Number(settings.delivery_fee),bank_name:bank.bank_name,account_name:bank.account_name,
        account_number:bank.account_number,payment_instructions:bank.instructions
      }).eq("id",1);
      if (error) throw error; setNotice("Store settings saved.");
    } catch(e) { setNotice(e.message); } finally { setBusy(false); }
  }
  async function updateOrder(id,status) {
    const {error}=await supabase.from("orders").update({status}).eq("id",id);
    if(error) setNotice(error.message); else { setNotice("Order updated."); loadOrders(); }
  }
  async function deleteProduct(id) {
    if (!confirm("Delete this product?")) return;
    const {error}=await supabase.from("products").delete().eq("id",id);
    if(error) setNotice(error.message); else { await refreshProducts(); setNotice("Product deleted."); }
  }
  const categories = ["All",...new Set(products.map(p=>p.category).filter(Boolean))];
  const visible = products.filter(p=>p.available && (category==="All"||p.category===category) && `${p.name} ${p.description}`.toLowerCase().includes(search.toLowerCase()));

  if (!supabaseReady) return <SetupScreen />;
  if (loading) return <div className="center"><div className="spinner"/>Loading Restaurant…</div>;
  if (!session) return <AuthScreen mode={authMode} setMode={setAuthMode} auth={auth} setAuth={setAuth} onSubmit={signIn} googleLogin={googleLogin} busy={busy} notice={notice}/>;

  return <div className="app-shell">
    <header className="topbar">
      <a className="brand" onClick={()=>setPage("shop")}><span className="brand-mark"><Utensils size={20}/></span><span>{settings.business_name || "Restaurant"}<small>FOOD MARKETPLACE</small></span></a>
      <nav className="desktop-nav">
        <button className={page==="shop"?"active":""} onClick={()=>setPage("shop")}>Explore</button>
        <button className={page==="orders"?"active":""} onClick={()=>{setPage("orders");loadOrders();}}>My orders</button>
        {isAdmin && <button className={page==="admin"?"active":""} onClick={()=>setPage("admin")}>Admin</button>}
      </nav>
      <div className="header-actions"><button className="icon-btn" onClick={registerPasskey} title="Register passkey" disabled={busy}><LockKeyhole size={18}/></button><button className="icon-btn cart-btn" onClick={()=>setPage("cart")}><ShoppingBag size={19}/><b>{cart.reduce((n,x)=>n+x.quantity,0)}</b></button><button className="icon-btn" onClick={logout} title="Sign out"><LogOut size={18}/></button></div>
    </header>
    <main className="main">
      {notice && <div className="notice"><span>{notice}</span><button onClick={()=>setNotice("")}><X size={16}/></button></div>}
      {page==="shop" && <><section className="hero"><div><span className="eyebrow">GOOD FOOD. EASY ORDERING.</span><h1>Fresh flavours,<br/><em>delivered to you.</em></h1><p>Discover meals, snacks and drinks selected by Restaurant.</p><button className="gold-btn" onClick={()=>document.getElementById("menu")?.scrollIntoView({behavior:"smooth"})}>Explore menu <span>↗</span></button></div><div className="hero-art"><div className="hero-orbit">R</div><div className="hero-caption">MADE TO<br/>ENJOY</div></div></section>
        <section id="menu" className="menu-section"><div className="section-heading"><div><span className="eyebrow">OUR SELECTION</span><h2>Explore the menu</h2></div><div className="search"><Search size={17}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search food or drinks"/></div></div>
          <div className="chips">{categories.map(c=><button key={c} className={category===c?"chip selected":"chip"} onClick={()=>setCategory(c)}>{c}</button>)}</div>
          <div className="product-grid">{visible.map(item=><article className="product-card" key={item.id}><div className="product-photo">{item.image_url?<img src={item.image_url} alt={item.name}/>:<div className="food-placeholder"><Utensils size={34}/></div>}<span>{item.category}</span></div><div className="product-info"><h3>{item.name}</h3><p>{item.description}</p><div className="product-bottom"><strong>{money(item.price)}</strong><button className="add-btn" onClick={()=>addToCart(item)}><Plus size={17}/> Add</button></div></div></article>)}</div>
          {!visible.length && <div className="empty"><Utensils size={28}/><h3>No menu items yet</h3><p>The administrator will add food and drinks here.</p></div>}
        </section></>}
      {page==="cart" && <section className="content-page"><span className="eyebrow">YOUR SELECTION</span><h2>Shopping cart</h2>{!cart.length?<div className="empty">Your cart is empty.</div>:<><div className="cart-list">{cart.map(x=><div className="cart-row" key={x.id}><div><b>{x.name}</b><small>{money(x.price)} each</small></div><div className="quantity"><button onClick={()=>setCart(c=>c.map(y=>y.id===x.id?{...y,quantity:Math.max(1,y.quantity-1)}:y))}>−</button>{x.quantity}<button onClick={()=>setCart(c=>c.map(y=>y.id===x.id?{...y,quantity:y.quantity+1}:y))}>+</button><b>{money(x.price*x.quantity)}</b></div></div>)}</div><div className="total-line"><span>Subtotal</span><b>{money(total)}</b></div><form className="checkout-form" onSubmit={placeOrder}><h3>Delivery details</h3><input required placeholder="Full name" value={checkout.customer_name} onChange={e=>setCheckout({...checkout,customer_name:e.target.value})}/><input required placeholder="Phone number" value={checkout.phone} onChange={e=>setCheckout({...checkout,phone:e.target.value})}/><textarea required placeholder="Delivery address" value={checkout.address} onChange={e=>setCheckout({...checkout,address:e.target.value})}/><textarea placeholder="Order notes (optional)" value={checkout.notes} onChange={e=>setCheckout({...checkout,notes:e.target.value})}/><div className="bank-box"><b>Bank transfer payment</b><p>Bank: {bank.bank_name||"Admin has not configured a bank yet"}</p><p>Account name: {bank.account_name||"—"}</p><p>Account number: {bank.account_number||"—"}</p><small>{bank.instructions}</small><p className="total-amount">Total: {money(total+Number(settings.delivery_fee||0))}</p></div><button className="gold-btn full" disabled={busy}>{busy?"Submitting…":"Place order"}</button></form></>}</section>}
      {page==="orders" && <section className="content-page"><span className="eyebrow">ORDER HISTORY</span><h2>{isAdmin?"All customer orders":"My orders"}</h2><button className="outline-btn" onClick={loadOrders}>Refresh orders</button><div className="orders">{orders.map(o=><article className="order-card" key={o.id}><div className="order-head"><b>Order #{o.id.slice(0,8)}</b><span className={`status ${o.status}`}>{o.status}</span></div><p>{o.customer_name} · {o.phone}</p><p>{o.delivery_address}</p><div className="order-items">{(o.items||[]).map((x,i)=><span key={i}>{x.quantity} × {x.name}</span>)}</div><strong>{money(o.total)}</strong>{isAdmin&&<div className="admin-actions"><button onClick={()=>updateOrder(o.id,"accepted")}>Accept</button><button onClick={()=>updateOrder(o.id,"preparing")}>Preparing</button><button onClick={()=>updateOrder(o.id,"completed")}>Complete</button><button onClick={()=>updateOrder(o.id,"cancelled")}>Cancel</button></div>}</article>)}{!orders.length&&<div className="empty">No orders found.</div>}</div></section>}
      {page==="admin" && isAdmin && <section className="content-page"><span className="eyebrow">STORE CONTROL CENTRE</span><h2>Administrator dashboard</h2><div className="admin-tabs"><button onClick={()=>setPage("admin")}>Products</button><button onClick={()=>{setPage("orders");loadOrders();}}>Orders</button><button onClick={()=>setPage("settings")}>Settings & bank</button></div><div className="admin-layout"><form className="admin-form" onSubmit={saveProduct}><h3>{editing?"Edit product":"Upload a product"}</h3><label>Product name<input required value={product.name} onChange={e=>setProduct({...product,name:e.target.value})}/></label><label>Description<textarea value={product.description} onChange={e=>setProduct({...product,description:e.target.value})}/></label><label>Category<input value={product.category} onChange={e=>setProduct({...product,category:e.target.value})}/></label><label>Price (₦)<input required type="number" min="0" value={product.price} onChange={e=>setProduct({...product,price:e.target.value})}/></label><label>Product image<input type="file" accept="image/*" onChange={e=>uploadImage(e.target.files?.[0])}/></label>{product.image_url&&<img className="preview" src={product.image_url} alt="Product preview"/>}<label className="check"><input type="checkbox" checked={product.available} onChange={e=>setProduct({...product,available:e.target.checked})}/> Available for sale</label><button className="gold-btn full" disabled={busy}>{editing?"Save changes":"Publish product"}</button>{editing&&<button type="button" className="outline-btn" onClick={()=>{setEditing(null);setProduct(blankProduct)}}>Cancel edit</button>}</form><div className="admin-products"><h3>Published products ({products.length})</h3>{products.map(p=><div className="manage-row" key={p.id}><div className="manage-thumb">{p.image_url?<img src={p.image_url} alt=""/>:<Utensils/>}</div><div className="manage-info"><b>{p.name}</b><small>{p.category} · {money(p.price)}</small></div><button onClick={()=>{setEditing(p.id);setProduct({...p,price:String(p.price)})}}>Edit</button><button className="danger" onClick={()=>deleteProduct(p.id)}>Delete</button></div>)}</div></div></section>}
      {page==="settings" && isAdmin && <section className="content-page"><span className="eyebrow">ADMINISTRATOR ONLY</span><h2>Store settings</h2><form className="settings-form" onSubmit={saveSettings}><h3>Business information</h3><label>Platform / business name<input value={settings.business_name} onChange={e=>setSettings({...settings,business_name:e.target.value})}/></label><label>WhatsApp number (international format)<input placeholder="2348012345678" value={settings.whatsapp_number} onChange={e=>setSettings({...settings,whatsapp_number:e.target.value})}/></label><label>Delivery fee (₦)<input type="number" min="0" value={settings.delivery_fee} onChange={e=>setSettings({...settings,delivery_fee:e.target.value})}/></label><h3>Bank transfer details</h3><label>Bank name<input value={bank.bank_name} onChange={e=>setBank({...bank,bank_name:e.target.value})}/></label><label>Account name<input value={bank.account_name} onChange={e=>setBank({...bank,account_name:e.target.value})}/></label><label>Account number<input inputMode="numeric" maxLength="10" value={bank.account_number} onChange={e=>setBank({...bank,account_number:e.target.value})}/></label><label>Payment instructions<textarea value={bank.instructions} onChange={e=>setBank({...bank,instructions:e.target.value})}/></label><button className="gold-btn">Save settings</button></form><div className="passkey-panel"><LockKeyhole/><div><b>Secure sign-in</b><p>Register a device passkey using fingerprint, face unlock or screen lock where supported.</p></div><button className="outline-btn" onClick={registerPasskey} disabled={busy}>Register passkey</button></div></section>}
    </main>
    {settings.whatsapp_number && <a className="whatsapp-float" href={`https://wa.me/${settings.whatsapp_number.replace(/\\D/g,"")}`} target="_blank" rel="noreferrer" aria-label="Contact on WhatsApp"><MessageCircle/></a>}
    <footer>© {new Date().getFullYear()} {settings.business_name}. Good food, made simple.</footer>
  </div>;
}

function AuthScreen({mode,setMode,auth,setAuth,onSubmit,googleLogin,busy,notice}) {
  return <div className="auth-wrap"><div className="auth-visual"><div className="auth-logo"><Utensils size={24}/></div><span className="eyebrow">WELCOME TO RESTAURANT</span><h1>Good food.<br/><em>Great moments.</em></h1><p>Your favourite food and drinks, just a few taps away.</p></div><form className="auth-card" onSubmit={onSubmit}><span className="eyebrow">YOUR ACCOUNT</span><h2>{mode==="signup"?"Create account":"Welcome back"}</h2><p>{mode==="signup"?"Join Restaurant to start ordering.":"Sign in to continue to your menu."}</p>{mode==="signup"&&<input required placeholder="Full name" value={auth.full_name} onChange={e=>setAuth({...auth,full_name:e.target.value})}/>}<input required type="email" placeholder="Email address" value={auth.email} onChange={e=>setAuth({...auth,email:e.target.value})}/><input required type="password" minLength="8" placeholder="Password (at least 8 characters)" value={auth.password} onChange={e=>setAuth({...auth,password:e.target.value})}/><button className="gold-btn full" disabled={busy}>{busy?"Please wait…":mode==="signup"?"Create account":"Log in"}</button><button type="button" className="google-btn" onClick={googleLogin}>G&nbsp; Continue with Google</button><p className="switch-auth">{mode==="signup"?"Already registered?":"New to Restaurant?"} <button type="button" onClick={()=>setMode(mode==="signup"?"login":"signup")}>{mode==="signup"?"Log in":"Sign up"}</button></p>{notice&&<div className="notice">{notice}</div>}<small className="auth-security"><ShieldCheck size={14}/> Protected account access</small></form></div>;
}
function SetupScreen() { return <div className="setup"><div className="brand-mark"><Utensils/></div><span className="eyebrow">PROJECT SETUP REQUIRED</span><h1>Connect your<br/><em>Restaurant backend.</em></h1><p>Copy <b>.env.example</b> to <b>.env</b>, then add your Supabase project URL and anon key. Follow README.md for the full setup and security SQL.</p></div>; }