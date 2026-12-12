import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase, isSupabaseConfigured } from "./lib/supabase";
import { apiRequest } from "./lib/api";

const whatsappUrl = (message) => `https://wa.me/2348037727586?text=${encodeURIComponent(message)}`;
const money = (value) => value == null ? "Ask for a quote" : new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 }).format(Number(value));

function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [wishlist, setWishlist] = useState([]);
  const [inquiries, setInquiries] = useState([]);
  const [conversations, setConversations] = useState([]);
  const [activeConversation, setActiveConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [page, setPage] = useState("home");
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState("signin");
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [authForm, setAuthForm] = useState({ name:"", phone:"", country:"Nigeria", email:"", password:"" });
  const [inquiryForm, setInquiryForm] = useState({ quantity:"1", country:"Nigeria", message:"" });
  const [productForm, setProductForm] = useState({ name:"", category_id:"", description:"", price:"", unit:"kg", images:"", countries:"NG", active:true });
  const [messageDraft, setMessageDraft] = useState("");
  const [currency, setCurrency] = useState("NGN");

  const isAdmin = profile?.role === "admin";

  const loadPublicData = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    try {
      const [productResult, categoryResult] = await Promise.all([
        apiRequest("/api/products"),
        apiRequest("/api/categories")
      ]);
      setProducts(productResult.products || []);
      setCategories(categoryResult.categories || []);
    } catch (error) {
      setNotice(error.message);
    }
  }, []);

  const loadPrivateData = useCallback(async (userId) => {
    if (!userId) {
      setProfile(null); setWishlist([]); setInquiries([]); setConversations([]);
      return;
    }
    const [profileResult, wishlistResult, inquiryResult, conversationResult] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", userId).maybeSingle(),
      supabase.from("wishlist").select("product_id").eq("customer_id", userId),
      supabase.from("product_inquiries").select("*, products(name)").eq("customer_id", userId).order("created_at", { ascending:false }),
      supabase.from("conversations").select("*").eq("customer_id", userId).order("created_at", { ascending:false })
    ]);
    if (profileResult.data) setProfile(profileResult.data);
    if (!wishlistResult.error) setWishlist((wishlistResult.data || []).map(x => x.product_id));
    if (profileResult.data?.role === "admin") {
      const [allInquiries, allConversations] = await Promise.all([
        supabase.from("product_inquiries").select("*, products(name)").order("created_at", { ascending:false }),
        supabase.from("conversations").select("*").order("created_at", { ascending:false })
      ]);
      if (!allInquiries.error) setInquiries(allInquiries.data || []);
      if (!allConversations.error) setConversations(allConversations.data || []);
    } else {
      if (!inquiryResult.error) setInquiries(inquiryResult.data || []);
      if (!conversationResult.error) setConversations(conversationResult.data || []);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    async function boot() {
      if (!isSupabaseConfigured) { setLoading(false); return; }
      const { data } = await supabase.auth.getSession();
      if (!alive) return;
      setSession(data.session);
      await loadPublicData();
      if (data.session?.user) await loadPrivateData(data.session.user.id);
      if (alive) setLoading(false);
    }
    boot();
    const { data: listener } = supabase.auth.onAuthStateChange(async (_event, nextSession) => {
      setSession(nextSession);
      if (nextSession?.user) await loadPrivateData(nextSession.user.id);
      else { setProfile(null); setWishlist([]); setInquiries([]); setConversations([]); }
    });
    return () => { alive = false; listener.subscription.unsubscribe(); };
  }, [loadPublicData, loadPrivateData]);

  useEffect(() => {
    if (!activeConversation || !session?.user) return;
    let alive = true;
    async function loadMessages() {
      const { data } = await supabase.from("messages").select("*").eq("conversation_id", activeConversation).order("created_at");
      if (alive) setMessages(data || []);
    }
    loadMessages();
    const channel = supabase.channel(`messages-${activeConversation}`)
      .on("postgres_changes", { event:"*", schema:"public", table:"messages", filter:`conversation_id=eq.${activeConversation}` }, loadMessages)
      .subscribe();
    return () => { alive = false; supabase.removeChannel(channel); };
  }, [activeConversation, session?.user]);

  const visibleProducts = useMemo(() => products.filter(product => {
    const matchesSearch = `${product.name} ${product.description || ""}`.toLowerCase().includes(search.toLowerCase());
    const matchesCategory = categoryFilter === "all" || product.category_id === categoryFilter;
    return matchesSearch && matchesCategory && (product.is_active || isAdmin);
  }), [products, search, categoryFilter, isAdmin]);

  async function submitAuth(event) {
    event.preventDefault();
    setNotice("");
    if (authMode === "signup") {
      const { error } = await supabase.auth.signUp({
        email: authForm.email,
        password: authForm.password,
        options: { data: { full_name: authForm.name, phone: authForm.phone.trim(), country: authForm.country.trim() }, emailRedirectTo: window.location.origin }
      });
      if (error) setNotice(error.message);
      else setNotice("Account created. Check your email for a confirmation link, then sign in.");
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email:authForm.email, password:authForm.password });
      if (error) setNotice(error.message);
      else { setAuthOpen(false); setNotice("You're signed in."); }
    }
  }

  async function signOut() {
    await supabase.auth.signOut();
    setPage("home"); setNotice("You have signed out.");
  }

  async function toggleWishlist(productId) {
    if (!session) { setAuthOpen(true); return; }
    if (wishlist.includes(productId)) {
      const { error } = await supabase.from("wishlist").delete().eq("customer_id", session.user.id).eq("product_id", productId);
      if (!error) setWishlist(old => old.filter(id => id !== productId));
    } else {
      const { error } = await supabase.from("wishlist").insert({ customer_id:session.user.id, product_id:productId });
      if (!error) setWishlist(old => [...old, productId]);
      else setNotice(error.message);
    }
  }

  async function submitInquiry(event) {
    event.preventDefault();
    if (!session) { setAuthOpen(true); setNotice("Please sign in before sending an enquiry."); return; }
    try {
      await apiRequest("/api/inquiries", {
        method:"POST",
        token:session.access_token,
        body:{
          product_id:selectedProduct.id,
          quantity:Number(inquiryForm.quantity),
          destination_country:inquiryForm.country.trim().toUpperCase(),
          message:inquiryForm.message
        }
      });
      setNotice("Your enquiry has been sent. Our team will review it.");
      setSelectedProduct(null); setInquiryForm({ quantity:"1", country:"Nigeria", message:"" });
      await loadPrivateData(session.user.id);
    } catch (error) {
      setNotice(error.message);
    }
  }

  async function createProduct(event) {
    event.preventDefault();
    const slug = productForm.name.toLowerCase().trim().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"") + "-" + Date.now().toString().slice(-5);
    const { error } = await supabase.from("products").insert({
      name:productForm.name, slug, category_id:productForm.category_id || null,
      description:productForm.description, base_price_ngn:productForm.price === "" ? null : Number(productForm.price),
      unit:productForm.unit, image_urls:productForm.images.split("\n").map(x=>x.trim()).filter(Boolean),
      allowed_countries:productForm.countries.split(",").map(x=>x.trim().toUpperCase()).filter(Boolean),
      is_active:productForm.active
    });
    if (error) setNotice(error.message);
    else { setNotice("Product added to the catalogue."); setProductForm({ name:"", category_id:"", description:"", price:"", unit:"kg", images:"", countries:"NG", active:true }); await loadPublicData(); }
  }

  async function updateInquiryStatus(id, status) {
    const { error } = await supabase.from("product_inquiries").update({ status }).eq("id", id);
    if (error) setNotice(error.message);
    else {
      const { data } = await supabase.from("product_inquiries").select("*, profiles:customer_id(full_name)").order("created_at",{ascending:false});
      if (data) setInquiries(data);
      setNotice("Enquiry status updated.");
    }
  }

  async function openInbox() {
    if (!session) { setAuthOpen(true); return; }
    if (isAdmin) {
      const { data, error } = await supabase.from("conversations").select("*, profiles:customer_id(full_name)").order("created_at",{ascending:false});
      if (error) setNotice(error.message); else setConversations(data || []);
    }
    setPage("inbox");
  }

  async function startConversation() {
    if (!session) { setAuthOpen(true); return; }
    try {
      const result = await apiRequest("/api/conversations", {
        method:"POST", token:session.access_token, body:{ subject:"General enquiry" }
      });
      const data = result.conversation;
      setConversations(old => [data,...old]); setActiveConversation(data.id); setPage("inbox");
    } catch (error) {
      setNotice(error.message);
    }
  }

  async function sendMessage(event) {
    event.preventDefault();
    if (!messageDraft.trim() || !activeConversation || !session) return;
    try {
      await apiRequest("/api/messages", {
        method:"POST", token:session.access_token,
        body:{ conversation_id:activeConversation, body:messageDraft.trim(), original_language:"en" }
      });
      setMessageDraft("");
    } catch (error) {
      setNotice(error.message);
    }
  }

  if (!isSupabaseConfigured) return <div className="setup-screen"><h1>Orla's Kitchen</h1><p>Website connection needs to be configured.</p></div>;

  return (
    <div className="app-shell">
      <div className="announcement"><span>Quality Nigerian foodstuffs, thoughtfully sourced.</span><span>Enquiries welcome from Nigeria and beyond</span></div>
      <header className="site-header">
        <a className="brand" href="#" onClick={()=>setPage("home")}><span className="brand-seal">OK</span><span><b>Orla's Kitchen</b><small>FROM NATURE'S BOUNTY TO YOUR KITCHEN</small></span></a>
        <nav className="main-nav">
          <button className={page==="home"?"nav-active":""} onClick={()=>setPage("home")}>Home</button>
          <button onClick={()=>{setPage("home");document.getElementById("catalogue")?.scrollIntoView({behavior:"smooth"});}}>Products</button>
          <button onClick={()=>setPage("how")}>How it works</button>
          {session && <button onClick={openInbox}>Messages</button>}
          {isAdmin && <button onClick={()=>setPage("admin")}>Admin</button>}
        </nav>
        <div className="header-actions">
          <button className="icon-button" title="Wishlist" onClick={()=>setPage("wishlist")}>♡<span className="count">{wishlist.length}</span></button>
          {session ? <button className="account-button" onClick={()=>setPage("account")}>{profile?.full_name?.split(" ")[0] || "My account"}⌄</button> : <button className="account-button" onClick={()=>{setAuthMode("signin");setAuthOpen(true);}}>Sign in</button>}
        </div>
      </header>

      {notice && <div className="notice" role="status"><span>{notice}</span><button onClick={()=>setNotice("")}>×</button></div>}
      {loading && <div className="loading-line">Loading Orla's Kitchen…</div>}

      {page==="home" && <>
        <section className="hero-main">
          <div className="hero-content">
            <span className="eyebrow">A taste of home, wherever you are</span>
            <h1>Good food brings<br/><em>everyone</em> together.</h1>
            <p>Discover quality Nigerian foodstuffs from Orla's Kitchen. Browse our catalogue, tell us what you need, and let our team prepare a quotation for you.</p>
            <div className="hero-ctas"><button className="btn-primary" onClick={()=>document.getElementById("catalogue")?.scrollIntoView({behavior:"smooth"})}>Explore products <span>↗</span></button><button className="btn-text" onClick={()=>setPage("how")}>How ordering works →</button></div>
            <div className="hero-footnote">✦ Carefully sourced. Enquiry-led ordering.</div>
          </div>
          <div className="hero-visual"><div className="hero-sun"/><div className="food-plate"><div className="food-leaf leaf-a"/><div className="food-leaf leaf-b"/><i className="food-seed seed-a"/><i className="food-seed seed-b"/><i className="food-seed seed-c"/></div><div className="visual-note">A little taste of home<br/><b>from Nigeria</b></div></div>
        </section>

        <section className="promise-row"><div><i>01</i><b>Browse</b><span>Explore our changing catalogue.</span></div><div><i>02</i><b>Enquire</b><span>Tell us what you need and where.</span></div><div><i>03</i><b>Get a quote</b><span>Discuss your order with our team.</span></div><div><i>04</i><b>Pay by transfer</b><span>Manual bank-transfer confirmation.</span></div></section>

        <section className="catalogue-section" id="catalogue">
          <div className="section-top"><div><span className="eyebrow">Our catalogue</span><h2>Explore our products</h2></div><p>Find what you need and send us an enquiry. Our team will confirm availability and delivery options.</p></div>
          <div className="catalogue-tools"><div className="search-box"><span>⌕</span><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search products…" /></div><select value={categoryFilter} onChange={e=>setCategoryFilter(e.target.value)}><option value="all">All categories</option>{categories.map(c=><option value={c.id} key={c.id}>{c.name}</option>)}</select></div>
          {visibleProducts.length ? <div className="product-grid">{visibleProducts.map(product=><article className="product-card" key={product.id}>
            <div className="product-image">{product.image_urls?.[0] ? <img src={product.image_urls[0]} alt={product.name}/> : <div className="product-placeholder"><span>✳</span><small>ORLA'S KITCHEN</small></div>}<button className={"save-product "+(wishlist.includes(product.id)?"saved":"")} onClick={()=>toggleWishlist(product.id)} aria-label="Save product">{wishlist.includes(product.id)?"♥":"♡"}</button>{!product.is_active&&<span className="draft-tag">Hidden</span>}</div>
            <div className="product-info"><span className="product-category">{product.categories?.name || "Nigerian foodstuff"}</span><h3>{product.name}</h3><p>{product.description || "Contact us for product details and availability."}</p><div className="product-bottom"><strong>{money(product.base_price_ngn)}{product.base_price_ngn!=null&&<small> / {product.unit}</small>}</strong><button onClick={()=>{setSelectedProduct(product);setNotice("");}}>Enquire ↗</button></div></div>
          </article>)}</div> : <div className="empty-catalogue"><span>✳</span><h3>{products.length ? "No matching products" : "Our catalogue is being prepared"}</h3><p>{products.length ? "Try another search or category." : "Products added by our team will appear here. Contact us if you need help finding something."}</p><a className="btn-primary" href={whatsappUrl("Hello Orla's Kitchen, I would like to make a product enquiry.")} target="_blank" rel="noreferrer">Enquire on WhatsApp ↗</a></div>}
        </section>
        <section className="dark-cta"><span className="eyebrow">From our kitchen to yours</span><h2>Looking for something special?</h2><p>Send us a message. We'll discuss availability, quantities and delivery options with you.</p><a href={whatsappUrl("Hello Orla's Kitchen, I would like to make an enquiry.")} target="_blank" rel="noreferrer" className="btn-light">Chat with us ↗</a></section>
      </>}

      {page==="how" && <section className="content-page"><span className="eyebrow">A simple process</span><h1>How ordering works</h1><p className="page-lead">Orla's Kitchen uses an enquiry and quotation process, so your order can be discussed before you pay.</p><div className="steps-list">{["Browse the catalogue and choose a product.","Send an enquiry with the quantity you need and your delivery country.","Our team checks availability, shipping options and prepares a quotation.","Review and accept the quotation. The agreed amount and currency are shown clearly.","Follow the bank-transfer instructions and submit your transfer receipt for manual checking.","Once payment is confirmed, we prepare your order and share delivery updates."].map((s,i)=><div key={s}><i>{String(i+1).padStart(2,"0")}</i><p>{s}</p></div>)}</div><p className="muted">Shipping availability depends on the destination rules configured for each product. An enquiry does not confirm an order or guarantee delivery.</p></section>}

      {page==="wishlist" && <section className="content-page"><span className="eyebrow">Saved for later</span><h1>Your wishlist</h1>{!session?<p>Please sign in to see your saved products.</p>:<div className="product-grid">{products.filter(p=>wishlist.includes(p.id)).map(p=><article className="product-card" key={p.id}><div className="product-image">{p.image_urls?.[0]?<img src={p.image_urls[0]} alt={p.name}/>:<div className="product-placeholder">✳</div>}</div><div className="product-info"><h3>{p.name}</h3><div className="product-bottom"><strong>{money(p.base_price_ngn)}</strong><button onClick={()=>setSelectedProduct(p)}>Enquire ↗</button></div></div></article>)}</div>}</section>}

      {page==="account" && <section className="content-page"><span className="eyebrow">Your space</span><h1>Welcome{profile?.full_name ? `, ${profile.full_name.split(" ")[0]}` : ""}</h1><div className="account-grid"><div className="account-panel"><h3>Account details</h3><p>{session?.user?.email}</p><p>{profile?.phone || "Phone number not added"}</p><p>{profile?.country || "Country not added"}</p><button className="btn-outline" onClick={signOut}>Sign out</button></div><div className="account-panel"><h3>Your enquiries</h3>{inquiries.length?inquiries.map(i=><div className="mini-record" key={i.id}><b>{i.products?.name || "Product enquiry"}</b><span>{i.status.replace("_"," ")} · {new Date(i.created_at).toLocaleDateString()}</span></div>):<p className="muted">Your product enquiries will appear here.</p>}</div><div className="account-panel"><h3>Your quotations</h3><p className="muted">Quotations from our team will appear here when prepared.</p></div><div className="account-panel"><h3>Your orders</h3><p className="muted">Confirmed orders and delivery updates will appear here.</p></div></div></section>}

      {page==="inbox" && <section className="content-page"><span className="eyebrow">Stay in touch</span><h1>Messages</h1><div className="inbox-layout"><aside className="conversation-list">{!isAdmin&&<button className="btn-primary new-chat" onClick={startConversation}>+ New message</button>}{conversations.map(c=><button className={activeConversation===c.id?"conversation-active":""} key={c.id} onClick={()=>setActiveConversation(c.id)}><b>{c.subject}</b><small>{new Date(c.created_at).toLocaleDateString()}</small></button>)}{!conversations.length&&<p className="muted">No conversations yet.</p>}</aside><div className="chat-panel">{activeConversation?<><div className="chat-messages">{messages.map(m=><div className={m.sender_id===session?.user?.id?"message mine":"message"} key={m.id}><p>{m.body}</p><small>{new Date(m.created_at).toLocaleString()}</small></div>)}</div><form className="chat-compose" onSubmit={sendMessage}><input value={messageDraft} onChange={e=>setMessageDraft(e.target.value)} placeholder="Write a message…" required/><button className="btn-primary">Send</button></form></>:<div className="chat-empty">Choose a conversation or start a new message.</div>}</div></div></section>}

      {page==="admin" && isAdmin && <section className="content-page admin-page"><span className="eyebrow">Store management</span><h1>Admin dashboard</h1><div className="admin-summary"><div><span>Products</span><b>{products.length}</b></div><div><span>Enquiries</span><b>{inquiries.length}</b></div><div><span>Customers</span><b>—</b></div></div><div className="admin-columns"><div className="account-panel"><h3>Add a product</h3><form className="stack-form" onSubmit={createProduct}><label>Product name<input value={productForm.name} onChange={e=>setProductForm({...productForm,name:e.target.value})} required/></label><label>Category<select value={productForm.category_id} onChange={e=>setProductForm({...productForm,category_id:e.target.value})}><option value="">Choose category</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label>Description<textarea value={productForm.description} onChange={e=>setProductForm({...productForm,description:e.target.value})}/></label><div className="form-two"><label>Price in NGN<input type="number" min="0" step="0.01" value={productForm.price} onChange={e=>setProductForm({...productForm,price:e.target.value})} placeholder="Leave blank for quote"/></label><label>Unit<input value={productForm.unit} onChange={e=>setProductForm({...productForm,unit:e.target.value})}/></label></div><label>Image URLs (one per line)<textarea value={productForm.images} onChange={e=>setProductForm({...productForm,images:e.target.value})} placeholder="https://…"/></label><label>Allowed destination country codes<input value={productForm.countries} onChange={e=>setProductForm({...productForm,countries:e.target.value})}/><small>Use NG for Nigeria, or comma-separated country codes.</small></label><label className="check-label"><input type="checkbox" checked={productForm.active} onChange={e=>setProductForm({...productForm,active:e.target.checked})}/> Publish product immediately</label><button className="btn-primary">Add product</button></form></div><div className="account-panel"><h3>Recent product enquiries</h3>{inquiries.length?inquiries.map(i=><div className="admin-inquiry" key={i.id}><b>{i.products?.name || "Product enquiry"}</b><p>{i.quantity} · {i.destination_country}</p><small>{i.message}</small><select value={i.status} onChange={e=>updateInquiryStatus(i.id,e.target.value)}><option value="new">New</option><option value="in_review">In review</option><option value="quoted">Quoted</option><option value="accepted">Accepted</option><option value="declined">Declined</option><option value="closed">Closed</option></select></div>):<p className="muted">New customer enquiries will appear here.</p>}</div></div></section>}

      <footer className="site-footer"><div><b>Orla's Kitchen</b><p>From Nature's Bounty To Your Kitchen</p></div><div><b>Contact</b><a href="mailto:orlaskitchen5@gmail.com">orlaskitchen5@gmail.com</a><a href="https://wa.me/2348037727586" target="_blank" rel="noreferrer">WhatsApp: 08037727586</a></div><div><b>Visit us</b><p>12 Dhamijah Avenue, Trans-Ekulu, Enugu, Nigeria</p></div><small>© {new Date().getFullYear()} Orla's Kitchen. All rights reserved.</small></footer>

      {authOpen && <div className="modal-backdrop" onClick={()=>setAuthOpen(false)}><div className="modal-card" onClick={e=>e.stopPropagation()}><button className="modal-close" onClick={()=>setAuthOpen(false)}>×</button><span className="eyebrow">{authMode==="signin"?"Welcome back":"Join Orla's Kitchen"}</span><h2>{authMode==="signin"?"Sign in to your account":"Create your account"}</h2><form className="stack-form" onSubmit={submitAuth}>{authMode==="signup"&&<><label>Full name<input value={authForm.name} onChange={e=>setAuthForm({...authForm,name:e.target.value})} autoComplete="name" required/></label><label>Phone number<input type="tel" value={authForm.phone} onChange={e=>setAuthForm({...authForm,phone:e.target.value})} placeholder="+234 803 000 0000" autoComplete="tel" required/></label><label>Country<input value={authForm.country} onChange={e=>setAuthForm({...authForm,country:e.target.value})} placeholder="e.g. Nigeria" autoComplete="country-name" required/></label></>}<label>Email address<input type="email" value={authForm.email} onChange={e=>setAuthForm({...authForm,email:e.target.value})} required/></label><label>Password<input type="password" minLength="8" value={authForm.password} onChange={e=>setAuthForm({...authForm,password:e.target.value})} required/></label><button className="btn-primary">{authMode==="signin"?"Sign in":"Create account"}</button></form><p className="auth-switch">{authMode==="signin"?"New to Orla's Kitchen?":"Already have an account?"} <button onClick={()=>setAuthMode(authMode==="signin"?"signup":"signin")}>{authMode==="signin"?"Create account":"Sign in"}</button></p></div></div>}

      {selectedProduct && <div className="modal-backdrop" onClick={()=>setSelectedProduct(null)}><div className="modal-card" onClick={e=>e.stopPropagation()}><button className="modal-close" onClick={()=>setSelectedProduct(null)}>×</button><span className="eyebrow">Product enquiry</span><h2>{selectedProduct.name}</h2><p className="muted">{selectedProduct.description || "Tell us what you need and our team will get back to you."}</p><form className="stack-form" onSubmit={submitInquiry}><label>Quantity ({selectedProduct.unit})<input type="number" min="0.01" step="0.01" value={inquiryForm.quantity} onChange={e=>setInquiryForm({...inquiryForm,quantity:e.target.value})} required/></label><label>Delivery country<input value={inquiryForm.country} onChange={e=>setInquiryForm({...inquiryForm,country:e.target.value})} required/></label><label>Additional details<textarea value={inquiryForm.message} onChange={e=>setInquiryForm({...inquiryForm,message:e.target.value})} placeholder="Tell us any details about your request…"/></label><button className="btn-primary">Send enquiry</button></form></div></div>}
    </div>
  );
}

export default App;
