const app=document.querySelector('#app');
const dialog=document.querySelector('#dialog');
const modal=document.querySelector('#modal');
const toast=document.querySelector('#toast');
const safe=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=value=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:value%100?2:0}).format(value/100);
const logo='<img class="brand-mark" src="/blush-theory.svg" alt=""><span class="wordmark">The Blush Theory</span>';
const plus='<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M10 4v12M4 10h12" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
const minus='<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M4 10h12" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
const unitPrice=p=>p.effectivePrice ?? p.price;
const priceDisplay=p=>p.salePrice!=null?`<span class="sale-price">${money(unitPrice(p))}</span> <s>${money(p.price)}</s>`:money(p.price);
const isWishlist=location.pathname==='/wishlist';
const isTracking=location.pathname==='/track';
let trackingOrder=isTracking?new URLSearchParams(location.search).get('order') || '':'';
const heart=`<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 20.2 4.4 13a4.4 4.4 0 0 1 6.2-6.2L12 8.2l1.4-1.4a4.4 4.4 0 0 1 6.2 6.2L12 20.2Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>`;
const bagIcon=`<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 8h14l1 12H4L5 8ZM9 9V6a3 3 0 0 1 6 0v3" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>`;
let favorites=new Set();
try{favorites=new Set(JSON.parse(localStorage.getItem('velmira-favorites')) || []);}catch{}

const close='<button type="button" class="plain" data-act="close" aria-label="Close">✕</button>';
let store, admin, activeCategory='', query='', selectedProduct, otpId, verified='';
let toastTimer, checkTimer, checkoutId, checkoutSubmitting=false;
let bag={};
try{bag=JSON.parse(localStorage.getItem('velmira-bag')) || {};}catch{}
function message(text){
  toast.textContent=text;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>toast.classList.remove('show'),4500);
}
async function api(path,body){
  const raw=body instanceof File;
  const response=await fetch('/api'+path,body===undefined?{}:{method:'POST',headers:{'Content-Type':raw?'application/octet-stream':'application/json'},body:raw?body:JSON.stringify(body)});
  const result=await response.json();
  if(!response.ok) throw Object.assign(new Error(result.error),{status:response.status});
  return result;
}
function show(title,content){
  clearInterval(checkTimer);
  modal.innerHTML='<div class="modal-head"><h2>'+safe(title)+'</h2>'+close+'</div><div class="modal-body">'+content+'</div>';
  dialog.scrollTop=0;
  if(!dialog.open) dialog.showModal();
}
dialog.addEventListener('close',()=>clearInterval(checkTimer));
const product=id=>store.products.find(p=>p.id===id);
function gallery(p){
  if(!p.images.length) return '<div class="photo photo-placeholder"><span>Photo coming soon</span></div>';
  return `<div class="photo" data-gallery="${safe(p.id)}" data-index="0">
    <img src="${safe(p.images[0])}" alt="${safe(p.name)}, photo 1" loading="lazy">
    ${p.images.length>1?`<button class="switch prev" data-act="slide" data-step="-1" aria-label="Previous photo">‹</button>
    <button class="switch next" data-act="slide" data-step="1" aria-label="Next photo">›</button>
    <div class="dots">${p.images.map((_,i)=>`<button data-act="dot" data-index="${i}" aria-current="${i===0}" aria-label="Photo ${i+1}">●</button>`).join('')}</div>`:''}</div>`;
}
function slide(el,index){
  const p=product(el.dataset.gallery);
  const next=(index+p.images.length)%p.images.length;
  el.dataset.index=next;
  const image=el.querySelector('img');
  image.src=p.images[next];
  image.alt=p.name+', photo '+(next+1);
  el.querySelectorAll('.dots button').forEach((node,i)=>node.setAttribute('aria-current',i===next));
}
let touch;
document.addEventListener('pointerdown',e=>{
  const gallery=e.target.closest('.photo');
  if(e.pointerType==='touch' && gallery?.dataset.gallery && !e.target.closest('button')) touch={gallery,x:e.clientX,y:e.clientY};
});
document.addEventListener('pointerup',e=>{
  if(!touch) return;
  const {gallery,x,y}=touch;
  touch=null;
  const dx=e.clientX-x,dy=e.clientY-y;
  if(Math.abs(dx)>35 && Math.abs(dx)>Math.abs(dy)) slide(gallery,Number(gallery.dataset.index)+(dx<0?1:-1));
});
document.addEventListener('pointercancel',()=>{touch=null});
function quantityControls(p, always=false){
  const qty=bag[p.id] || 0;
  const limit=Math.min(p.stock,10);
  if(!qty && !always) return `<button class="piece-add" data-act="add" data-id="${p.id}" ${limit<=0?'disabled':''}>${limit>0?plus+' Add to bag':'Sold out'}</button>`;
  return `<div class="quantity-controls" role="group" aria-label="Quantity for ${safe(p.name)}">
    <button data-act="qty" data-id="${p.id}" data-step="-1" aria-label="Remove one ${safe(p.name)}" ${qty===0?'disabled':''}>${minus}</button>
    <span aria-live="polite">${qty}</span>
    <button data-act="qty" data-id="${p.id}" data-step="1" aria-label="Add one ${safe(p.name)}" ${qty>=limit?'disabled':''}>${plus}</button></div>`;
}
function cards(){
  const found=store.products.filter(p=>(!isWishlist || favorites.has(p.id)) && (!activeCategory || p.category===activeCategory) && (p.name+' '+p.description).toLowerCase().includes(query.toLowerCase()));
  document.querySelector('#products').innerHTML=found.map(p=>{
    const category=store.categories.find(c=>c.id===p.category)?.name || '';
    const liked=favorites.has(p.id);
    return `<article class="jewel-card"><div class="card-art">${gallery(p)}
      <button class="save-piece icon-button" type="button" data-act="favorite" data-id="${p.id}" aria-pressed="${liked}" aria-label="${liked?'Remove from saved pieces':'Save piece'}">${heart}</button>
      </div>
      <div class="product-copy"><div><span class="product-category">${safe(category)}</span><h3><button class="plain" data-act="details" data-id="${p.id}">${safe(p.name)}</button></h3><p>${priceDisplay(p)}</p></div>
      <div class="card-actions"><div data-quantity-for="${p.id}">${quantityControls(p)}</div><button class="piece-add card-3d" data-act="card-3d" data-id="${p.id}" ${p.model?'':'disabled title="3D model coming soon"'}>3D View</button></div></div>
      </article>`;
  }).join('') || (isWishlist?`<div class="wishlist-empty">${heart}<h2>Your wishlist is empty</h2><p>Tap the heart on a piece you love to save it here.</p><a class="btn primary" href="/#collection">Continue shopping</a></div>`:'<p class="empty">No jewellery matches your selection.</p>');
  document.querySelector('#results-count').textContent=found.length+' '+(found.length===1?'piece':'pieces');
  document.querySelector('#saved-count').textContent=store.products.filter(p=>favorites.has(p.id)).length || '';
  document.querySelectorAll('[data-act=category]').forEach(b=>{
    const active=b.dataset.id===activeCategory;
    b.classList.toggle('active',active);b.setAttribute('aria-pressed',active);
  });
}
function updateBag(){
  localStorage.setItem('velmira-bag',JSON.stringify(bag));
  const count=Object.values(bag).reduce((sum,n)=>sum+n,0);
  const badge=document.querySelector('#count');
  if(badge.textContent!==String(count)){
    badge.textContent=count;
    badge.classList.remove('bag-pop');
    requestAnimationFrame(()=>badge.classList.add('bag-pop'));
  }
  document.querySelector('[data-act=bag]').setAttribute('aria-label',`Shopping bag, ${count} ${count===1?'item':'items'}`);
  document.querySelectorAll('[data-quantity-for]').forEach(el=>{
    const p=product(el.dataset.quantityFor);
    if(!p) return;
    const focus=el.contains(document.activeElement)?document.activeElement:null;
    el.innerHTML=quantityControls(p);
    if(focus) (el.querySelector(`[data-act="${focus.dataset.act}"][data-step="${focus.dataset.step}"]:enabled`) || el.querySelector('button:enabled'))?.focus();
  });
}
const returnSummary='Final sale for change-of-mind purchases.';
const returnPolicy='Items are non-returnable for change of mind. If an item arrives damaged, is defective, is incorrect, or differs from its description, contact us with your order number so we can arrange the applicable remedy. Your statutory rights apply, including where applicable for late delivery.';
const founderStory='Give the good jewellery an ordinary day.\n\nThe Blush Theory began with a question: why save the pieces we love for days that come around twice a year? A pair of hoops can make an old white shirt feel like an outfit again. A necklace can catch the light on the way to work and make an ordinary morning feel a little more yours.\n\nThat’s what we had in mind when we put together this collection of Pinterest-inspired, anti-tarnish jewellery. Start with the piece you can already picture wearing tomorrow. Then wear it for all the little things you used to think weren’t an occasion.';
function contactLinks(){
  const phone=store.content.phone || '+91 88492 83859';
  const email=store.content.email || 'vptl1885@gmail.com';
  return `<div class="contact-links">
  <div><strong>Phone</strong><a href="tel:${safe(phone.replace(/[^+0-9]/g,''))}">${safe(phone)}</a></div>
  <div><strong>Email</strong><a href="mailto:${safe(email)}">${safe(email)}</a></div>
  ${/^\d{10,15}$/.test(store.support)?`<a class="btn" href="https://wa.me/${store.support}">Chat on WhatsApp</a>`:''}</div>`;
}
function shopHeader(){
  return `<header class="shop-header"><a class="logo" href="/" aria-label="The Blush Theory home">${logo}</a>
  <nav aria-label="Main navigation"><a href="/#collection">Shop</a><a href="/#story">Our story</a><a href="/#contact">Contact us</a></nav>
  <div class="header-tools"><button class="plain orders-button" data-act="orders">My orders</button>
  <a class="icon-button wishlist-link" href="/wishlist" aria-label="Wishlist" ${isWishlist?'aria-current="page"':''}>${heart}<span id="saved-count"></span></a>
  <button class="icon-button" data-act="bag" type="button" aria-label="Shopping bag">${bagIcon}<span id="count">0</span></button></div></header>`;
}
function wishlist(){
  document.title='Wishlist | The Blush Theory';
  app.innerHTML=`${shopHeader()}<main class="wrap wishlist-page"><a class="back-link" href="/#collection">Back to shop</a><div class="title-row wishlist-heading"><h1>${heart} Wishlist</h1><span id="results-count" aria-live="polite"></span></div><div class="grid" id="products"></div></main>`;
  updateBag();cards();
}
function jewelleryMascot(){
  return `<div class="pearl-mascot" aria-hidden="true"><div class="pearl-orbit"></div><div class="pearl-body"><i class="pearl-eyes"></i><i class="pearl-smile"></i></div><span class="pearl-star">✦</span></div>`;
}
function storefront(){
  app.innerHTML=`${shopHeader()}
  <main><section class="welcome-card" aria-labelledby="welcome-title">
    <div class="welcome-jewels" aria-hidden="true"><i></i><i></i><i></i><span>✧</span><span>✦</span></div>
    <div class="welcome-content">
      <h1 id="welcome-title"><span class="visually-hidden">Welcome to The Blush Theory</span>
        <span class="welcome-intro" aria-hidden="true">Welcome to</span>
        <em class="welcome-letters" aria-hidden="true">${['The','Blush','Theory'].map((word,i)=>`<span class="welcome-word">${[...word].map((letter,j)=>`<span style="--letter:${[0,3,8][i]+j}">${letter}</span>`).join('')}</span>`).join(' ')}</em>
      </h1>
      ${jewelleryMascot()}
    </div>
  </section><section class="hero rose-hero"><div class="hero-copy"><span class="eyebrow hero-lines"><span>Pinterest Inspired</span><span>Anti-Tarnish Jewellery</span></span>
    <h2>Jewellery for<br>every day</h2>
    <p>Little pieces for big plans, quiet mornings and whatever you wear on repeat.</p>
    <a class="btn primary hero-cta" href="#collection">Shop jewellery</a></div>
    <div class="hero-image">${store.content.hero?`<img fetchpriority="high" src="${safe(store.content.hero)}" alt="The Blush Theory jewellery collection">`:'<div class="hero-brand"><img src="/blush-theory.svg" alt="The Blush Theory jewellery emblem"><span>The Blush Theory</span></div>'}</div></section>
  <section id="collection" class="collection"><div class="wrap"><div class="title-row"><div><h2>Shop the collection</h2></div>
  <label class="search-wrap"><span class="visually-hidden">Search jewellery</span><input class="search" id="search" type="search" placeholder="Search jewellery"></label></div>
  <div class="catalog-bar"><div class="row filters" aria-label="Jewellery categories"><button data-act="category" data-id="">All jewellery</button>${store.categories.map(c=>`<button data-act="category" data-id="${c.id}">${safe(c.name)}</button>`).join('')}</div><span id="results-count" aria-live="polite"></span></div>
  <div id="products" class="grid"></div></div>
    <div class="collection-parade" aria-hidden="true"><div class="parade-traveller">
      <div class="runway-model"><div class="runway-turn"><span class="runway-frames"></span></div></div>
    </div></div>
  </section>
  <section id="story" class="story"><div class="story-copy"><h2>Our story</h2>
  <div class="brand-story">${(store.content.story || founderStory).split(/\n\s*\n/).map((paragraph,i)=>`<p class="${i===0?'story-lead':''}">${safe(paragraph)}</p>`).join('')}</div><div class="signature">Venisha Patel <span>Founder, The Blush Theory</span></div></div></section>
  <section class="wrap concierge" id="contact"><div class="contact-card"><h2>Contact us</h2><p>Questions about jewellery or an order? Include your order number if you have one.</p>${contactLinks()}</div>
  <div class="shop-faq"><h2>Before you order</h2>
  <details name="before-you-order"><summary>Can I return a piece?</summary><p>${safe(returnPolicy)}</p>${store.content.returns?`<p>${safe(store.content.returns)}</p>`:''}</details>
  <details name="before-you-order"><summary>How do I care for my jewellery?</summary><p>Put it on after perfume or lotion has dried. Wipe it with a soft dry cloth after wearing and store it separately in a pouch.</p></details>
  <details name="before-you-order"><summary>Where can I find my order status?</summary><p>Open My orders and verify the mobile number used at checkout.</p><button class="btn" data-act="orders">Open my orders</button></details>
  ${store.content.shipping?`<details name="before-you-order"><summary>Shipping information</summary><p>${safe(store.content.shipping)}</p></details>`:''}</div></section></main>
  <footer class="store-footer">
    <div class="wrap footer-layout">
      <div class="footer-brand-block"><a class="logo footer-brand" href="/" aria-label="The Blush Theory home">${logo}</a><div class="footer-mascot"><img class="footer-figure" src="/catalog/footer-charm.png" alt="" loading="lazy"></div></div>
      <nav class="footer-links" aria-labelledby="footer-explore"><h2 id="footer-explore">Explore</h2><ul>
        <li><a href="#collection">Shop</a></li><li><a href="#story">Our story</a></li><li><a href="#contact">Contact us</a></li>
      </ul></nav>
      <nav class="footer-links" aria-labelledby="footer-policies"><h2 id="footer-policies">Policies</h2><ul>
        <li><button class="plain" data-act="policy" data-id="returns">Returns policy</button></li>
        ${Object.entries({shipping:'Shipping',privacy:'Privacy'}).filter(([key])=>store.content[key]).map(([key,label])=>`<li><button class="plain" data-act="policy" data-id="${key}">${label}</button></li>`).join('')}
      </ul></nav>
    </div>
    <div class="wrap footer-bottom"><small>© ${new Date().getFullYear()} The Blush Theory</small><a href="/admin">Owner access</a></div>
  </footer>`;
  for(const id of Object.keys(bag)) if(!product(id)) delete bag[id];
  document.querySelector('#search').value=query;
  document.querySelector('#search').addEventListener('input',e=>{query=e.target.value;cards()});
  updateBag();cards();
  const faqItems=[...document.querySelectorAll('.shop-faq details')];
  for(const item of faqItems){
    item.addEventListener('toggle',()=>{
      if(item.open) for(const other of faqItems) if(other!==item) other.open=false;
    });
  }
  if(location.hash) requestAnimationFrame(()=>document.getElementById(location.hash.slice(1))?.scrollIntoView());
}
function detail(p){
  selectedProduct=p;
  show(p.name,`<div class="stack">${gallery(p)}<div class="row spread"><b>${priceDisplay(p)}</b><span>${p.stock>0?'In stock':'Sold out'}</span></div>
    <p>${safe(p.description)}</p><p class="notice">${returnSummary} <button class="plain policy-link" data-act="policy" data-id="returns">View returns policy</button></p><div class="row"><button class="primary" data-act="add" data-id="${p.id}" ${p.stock<=0?'disabled':''}>Add to bag</button>
    ${p.model?'<button data-act="3d">View in 3D</button>':''}</div><div id="viewer"></div></div>`);
}
function add(id,change){
  const qty=(bag[id] || 0)+change;
  if(change>0 && qty>Math.min(10,product(id).stock)) return message('Available quantity reached.');
  if(qty<=0) delete bag[id];else bag[id]=qty;
  checkoutId=undefined;
  updateBag();
  if(change>0 && qty===1) message('Added to your bag.');
}
function showBag(){
  const lines=Object.entries(bag).filter(([id])=>product(id));
  const count=lines.reduce((sum,[,qty])=>sum+qty,0);
  const subtotal=lines.reduce((sum,[id,qty])=>sum+unitPrice(product(id))*qty,0);
  const content=lines.length?`<div class="stack bag-content"><p class="muted">${count} ${count===1?'item':'items'} in your bag</p>${lines.map(([id,qty])=>{
    const p=product(id);
    return `<div class="bag-item">
      ${p.images[0]?`<img class="bag-image" src="${safe(p.images[0])}" alt="">`:`<span class="bag-image bag-image-empty" aria-hidden="true">${bagIcon}</span>`}
      <div><b>${safe(p.name)}</b><p class="muted">${priceDisplay(p)} each</p>${quantityControls(p,true)}</div>
      <b class="bag-line-total">${money(unitPrice(p)*qty)}</b></div>`;
  }).join('')}<div class="bag-total"><b>Subtotal</b><b>${money(subtotal)}</b></div><button class="primary" data-act="checkout">Continue to checkout</button><a class="back-link" href="/#collection" data-act="continue-shopping">Continue shopping</a></div>`
  :`<div class="bag-empty">${bagIcon}<h3>Your bag is empty</h3><a class="btn primary" href="/#collection" data-act="continue-shopping">Continue shopping</a></div>`;
  if(modal.querySelector('.bag-content') && dialog.open){
    const active=document.activeElement;
    modal.querySelector('.modal-body').innerHTML=content;
    if(active?.dataset.id){
      const buttons=[...modal.querySelectorAll('[data-act=qty]:enabled')].filter(b=>b.dataset.id===active.dataset.id);
      (buttons.find(b=>b.dataset.step===active.dataset.step) || buttons[0] || modal.querySelector('[data-act=checkout], [data-act=continue-shopping]'))?.focus();
    }
    return;
  }
  show('Your bag',content);
}
function verifyFor(action){
  if(store.clientPreview && !store.presentationCheckout) return show('My orders','<p>Ordering opens when the store launches.</p>');
  otpId=undefined;
  const channel=store.otpChannel==='sms'?'SMS':'WhatsApp';
  show('Verify your mobile',`<div class="stack">${store.demoOtp?'<p>Enter your Indian mobile number. The demo code appears on this page.</p>':' <p>Enter your Indian mobile number to receive a verification code by '+channel+'.</p>'}
  <form id="otp-send" class="stack"><label>Mobile number<input name="phone" type="tel" autocomplete="tel" required></label>
  <button class="primary">${store.demoOtp?'Get demo code':'Send '+channel+' code'}</button></form><div id="otp-next"></div><p role="status"></p></div>`);
  modal.dataset.after=action;
}
function checkout(){
  if(store.clientPreview && !store.presentationCheckout) return show('Checkout','<p>Ordering opens when the store launches.</p>');
  if(!verified) return verifyFor('checkout');
  if(!store.presentationCheckout&&!store.cod&&!store.qr) return show('Checkout','<p>Payment is awaiting store setup.</p>');
  if(!Object.keys(bag).length) return showBag();
  const subtotal=Object.entries(bag).reduce((sum,[id,qty])=>sum+unitPrice(product(id))*qty,0);
  show('Checkout',`<form class="stack" id="checkout"><p>Verified mobile: +${safe(verified)}</p><p>Items ${money(subtotal)} · Shipping ${money(store.shipping)}</p>
    <label>Full name<input name="name" maxlength="100" autocomplete="name" required></label>
    <label>Email for receipt and order updates<input name="email" type="email" maxlength="254" autocomplete="email" required></label>
    <label>Shipping address<textarea name="address" minlength="8" maxlength="400" autocomplete="street-address" required></textarea></label>
    <label>City<input name="city" maxlength="100" autocomplete="address-level2" required></label>
    <label>PIN code<input name="pin" inputmode="numeric" autocomplete="postal-code" pattern="[1-9][0-9]{5}" required></label>
    ${store.presentationCheckout?`<div class="stack line"><b>Demo QR payment</b><p>Use the button below to simulate payment and place your order.</p><img class="qr" src="/presentation-qr.svg" alt="Demo QR code that contains a test message" width="160" height="160"><p>No money is charged.</p><input type="hidden" name="method" value="demo-qr"></div>`:`<label>Payment method<select name="method">${store.qr?'<option value="qr">Scan UPI QR</option>':''}${store.cod?`<option value="cod">${store.demo?'Cash on delivery (demo)':'Cash on delivery'}</option>`:''}</select></label>`}
    ${(store.demo || store.whatsappOrders || store.smsOrders)?`<label class="check"><input name="optIn" type="checkbox" ${store.demo?'checked':''}> ${store.demo&&!store.whatsappOrders?'Simulate':'Send'} my order confirmation and tracking updates by ${store.whatsappOrders||store.presentationCheckout?'WhatsApp':store.otpChannel==='sms'?'SMS':'WhatsApp'}</label>`:''}
    ${store.presentationCheckout?(store.emailOrders?'<p class="muted">The receipt will be emailed to the address above.</p>':'<p class="muted">Notification previews are saved in Owner Studio.</p>'):store.demo?'<p class="muted">Demo mode shows the OTP here and saves sample messages in Owner Studio. No message is sent to your phone or inbox.</p>':(!store.emailOrders?'<p class="muted">Email delivery is awaiting store setup. Your receipt is available under My orders.</p>':'')}
    <p class="notice">${returnSummary} <button class="plain policy-link" type="button" data-act="checkout-policy" aria-expanded="false" aria-controls="checkout-policy">View returns policy</button><span id="checkout-policy" hidden>${safe(returnPolicy)}</span></p><button class="primary" type="submit">${store.presentationCheckout?'Simulate payment &amp; place order':store.demo?'Place demo order':'Place order'} · ${money(subtotal+store.shipping)}</button><p role="status"></p></form>`);
}
function orderLink(id){return '/track?order='+encodeURIComponent(id);}
function summary(o){
  const history=o.history?.length?o.history:[{status:o.status,at:o.created}];
  const date=value=>value?new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'}).format(new Date(value)):'';
  return `<div class="stack receipt">
    <div class="receipt-brand"><img class="receipt-logo" src="/blush-theory.svg" alt=""><img class="receipt-charm" src="/catalog/footer-charm.png" alt=""><b>The Blush Theory</b></div>
    <div class="row spread"><b>${safe(o.id)}</b><span>${safe(o.status)}</span></div>
    <p class="muted">Order placed ${safe(date(o.created))} ${o.paymentStatus?'· '+safe(o.paymentStatus):''}</p>
    <div class="receipt-addresses"><div><b>Ships from</b><p>${safe(o.shipFrom || 'Contact The Blush Theory for dispatch details')}</p></div>
    <div><b>Ship to</b><p>${safe(o.name)}<br>${safe(o.address)}${o.city?'<br>'+safe(o.city):''} · ${safe(o.pin)}${o.email?'<br>'+safe(o.email):''}</p></div></div>
    ${o.lines.map(l=>{
      const image=l.image ?? store.products.find(p=>p.id===l.id)?.images?.[0];
      return `<div class="row spread line"><div class="receipt-item">${image?`<img src="${safe(image)}" alt="">`:''}<span><b>${safe(l.name)}</b><br><small>${l.qty} × ${money(l.price)}</small>${l.description?`<br><small>${safe(l.description)}</small>`:''}</span></div><span>${money(l.price*l.qty)}</span></div>`;
    }).join('')}
    <div class="row spread"><span>Items subtotal</span><span>${money(o.subtotal)}</span></div>
    <div class="row spread"><span>Shipping</span><span>${money(o.shipping)}</span></div><div class="row spread"><b>Total</b><b>${money(o.total)}</b></div>
    <div class="line"><b>Tracking</b>
    ${o.tracking?.number?`<p>${safe(o.tracking.carrier)} · ${safe(o.tracking.number)}</p>${/^https:\/\//.test(o.tracking.url)?`<a href="${safe(o.tracking.url)}" target="_blank" rel="noopener noreferrer">Track with courier</a>`:''}`:'<p class="muted">Courier details appear here after dispatch.</p>'}
    <ol class="order-timeline">${history.map(step=>`<li><b>${safe(step.status)}</b> <small>${safe(date(step.at))}</small></li>`).join('')}</ol></div></div>`;
}
function showOrder(o){
  const checking=o.status==='Awaiting payment' && /^https:\/\//.test(o.qrImage || '');
  show(isTracking?'Track order':'The Blush Theory order receipt',summary(o)+`<div class="stack line receipt-actions">${checking?`<p>Scan this QR in your UPI app before it expires.</p><img class="qr" alt="Scan to pay ${money(o.total)}" src="${safe(o.qrImage)}"><button data-act="payment" data-id="${o.id}">Check payment</button>`:''}
    ${o.status==='Awaiting customer confirmation'?`<p class="notice">The Blush Theory reviewed your order. Confirm so we can start preparing it.</p><button class="primary" data-act="confirm-order" data-id="${o.id}">Confirm my order</button>`:''}
    <button class="primary" data-act="print">Print receipt / Save as PDF</button>${isTracking?`<button data-act="refresh-order" data-id="${o.id}">Refresh tracking</button>`:`<a class="btn" href="${orderLink(o.id)}">Track this order</a>`}<p role="status"></p></div>`);
  if(checking) checkTimer=setInterval(()=>checkPayment(o.id,false).catch(()=>{}),5000);
}
async function tracking(){
  document.title='Track order | The Blush Theory';
  app.innerHTML=`${shopHeader()}<main class="wrap tracking-page"><h1>Track your order</h1><form id="track-order" class="stack"><label>Order number<input name="order" value="${safe(trackingOrder)}" placeholder="VLM-…" maxlength="18" required></label><button class="primary">View order</button><p role="status"></p></form></main>`;
  updateBag();
  if(/^VLM-[A-F0-9]{14}$/.test(trackingOrder)) await viewTracking(trackingOrder);
}
async function viewTracking(id){
  try{showOrder(await api('/orders/'+encodeURIComponent(id)));}
  catch(error){
    if(error.status===401) verifyFor('track');
    else if(error.status===404){
      verified='';
      show('Order unavailable','<div class="stack"><p>This order is unavailable for the verified number. You can verify the mobile number used at checkout.</p><button class="primary" data-act="verify-tracking">Verify another mobile number</button></div>');
    }else throw error;
  }
}
async function checkPayment(id,manual){
  const updated=await api('/orders/'+id+'/payment',{});
  if(updated.status!=='Awaiting payment' && dialog.open && modal.querySelector('[data-act=payment]')?.dataset.id===id) showOrder(updated);
  else if(manual) message('Payment is still pending.');
}
async function orders(){
  try{
    const list=await api('/orders');
    show('My orders',list.length?'<div class="stack">'+list.map(o=>`<button data-act="order" data-id="${o.id}">${o.id} · ${safe(o.status)} · ${money(o.total)}</button>`).join('')+'</div>':'<p>No orders yet.</p>');
  }catch(e){if(e.status===401) verifyFor('orders');else throw e;}
}
async function viewOrder(id){
  const order=(await api('/orders')).find(o=>o.id===id);
  if(order) showOrder(order);
}
function adminLogin(){
  app.innerHTML=`<header><a class="logo" href="/">${logo}</a></header><main class="wrap admin"><form class="panel stack" id="login"><h1 style="font-size:3.5rem">Owner access</h1><p>Venisha Patel · The Blush Theory</p><label>Password<input name="password" type="password" autocomplete="current-password" required></label><button class="primary">Sign in</button><p role="status"></p></form></main>`;
}
let salesPeriod='week';
function renderSales(){
  const period=admin.sales[salesPeriod];
  const results=document.querySelector('#sales-results');
  results.innerHTML=`<div><span>Sales total</span><b>${money(period.total)}</b></div><div><span>Orders</span><b>${period.orders}</b></div><div><span>Items sold</span><b>${period.items}</b></div><div><span>Shipping included</span><b>${money(period.shipping)}</b></div>`;
}
async function owner(edit){
  try{admin=await api('/admin/data')}catch(e){if(e.status===401) return adminLogin();throw e;}
  const p=admin.products.find(row=>row.id===edit);
  app.innerHTML=`<header><a class="logo" href="/">${logo}</a><button data-act="logout">Sign out</button></header>
  <main class="wrap admin stack"><h1 style="font-size:4rem">Store studio</h1><p>Venisha Patel · The Blush Theory</p><div class="admin-layout"><div class="stack">
    <section class="panel stack"><h3>Categories</h3><form id="category" class="stack"><label>Name<input required name="name" maxlength="60"></label><input type="hidden" name="id"><button>Add category</button><p role="status"></p></form>
    <div class="row">${admin.categories.map(c=>`<button data-act="edit-category" data-id="${c.id}">${safe(c.name)}</button>`).join('')}</div></section>
    <section class="panel stack"><div class="row spread"><h3>Products</h3><button data-act="new-product">New product</button></div>
    ${admin.products.map(item=>`<div class="row spread line"><img class="thumb" src="${safe(item.images[0])}" alt=""><span>${safe(item.name)}<br><small>${priceDisplay(item)} · ${item.soldOut?'Out of stock':item.stock+' in stock'}${item.active?'':' · Hidden'}</small></span><button data-act="edit-product" data-id="${item.id}">Edit</button></div>`).join('') || '<p>No products yet.</p>'}</section></div>
    <section class="panel stack" id="product-panel"><h3>${p?'Edit product':'New product'}</h3><form id="product" class="stack" data-id="${p?.id || ''}">
    <label>Name<input name="name" required maxlength="100" value="${safe(p?.name)}"></label>
    <label>Category<select name="category" required>${admin.categories.map(c=>`<option value="${c.id}" ${c.id===p?.category?'selected':''}>${safe(c.name)}</option>`).join('')}</select></label>
    <div class="row"><label>Price (₹)<input name="price" type="number" min="0.01" max="1000000" step="0.01" required value="${p?p.price/100:''}"></label>
    <label>Stock<input name="stock" type="number" min="0" max="100000" step="1" required value="${p?.stock ?? 0}"></label></div>
    <label class="check"><input name="onSale" type="checkbox" ${p?.salePrice!=null?'checked':''}> Put this product on sale</label>
    <label>Sale price (₹)<input name="salePrice" type="number" min="0.01" max="1000000" step="0.01" ${p?.salePrice!=null?'required':'disabled'} value="${p?.salePrice!=null?p.salePrice/100:''}"></label>
    <label>Description<textarea name="description" maxlength="2000">${safe(p?.description)}</textarea></label>
    <div><b>Product photos</b><p class="muted">Up to five. The first photo is the card cover.</p><div class="stack" id="saved-photos">${(p?.images || []).map(url=>`<label class="check"><input type="checkbox" name="kept" value="${safe(url)}" checked><img class="thumb" src="${safe(url)}" alt=""> Keep this photo</label>`).join('')}</div></div>
    <label>Upload photos<input name="photos" type="file" multiple accept="image/jpeg,image/png,image/webp"></label>
    <label>Upload 3D model (.glb)<input type="file" name="model" accept=".glb"></label>
    ${p?.model?'<label class="check"><input name="removeModel" type="checkbox"> Remove current 3D model</label>':''}
    <label class="check"><input name="soldOut" type="checkbox" ${p?.soldOut?'checked':''}> Mark as out of stock</label>
    <label class="check"><input name="active" type="checkbox" ${p?.active!==false?'checked':''}> Show on storefront</label><button class="primary">Save product</button><p role="status"></p></form></section></div>
    <section class="panel stack"><h3>Storefront content</h3><form id="content" class="stack">
    <label>Ship-from address (shown on order receipts)<textarea name="shipFrom" maxlength="400">${safe(admin.content.shipFrom)}</textarea></label>
    <label>Public support phone<input name="phone" type="tel" maxlength="24" placeholder="+91 00000 00000" value="${safe(admin.content.phone)}"></label>
    <label>Public support email<input name="email" type="email" maxlength="120" placeholder="hello@theblusttheory.example" value="${safe(admin.content.email)}"></label>
    <label>Homepage cover<input name="hero" type="file" accept="image/jpeg,image/png,image/webp"></label>
    ${['story','shipping','returns','privacy'].map(key=>`<label>${({story:'Our story',shipping:'Shipping policy',returns:'Returns policy',privacy:'Privacy policy'})[key]}<textarea name="${key}" maxlength="3000">${safe(admin.content[key])}</textarea></label>`).join('')}
    <button class="primary">Save storefront content</button><p role="status"></p></form></section>
    <section class="panel stack"><div class="row spread"><h3>Sales summary</h3><button data-act="refresh-sales">Refresh sales</button></div>
      <label>Sales period<select id="sales-period">${Object.entries({today:'Today',week:'This week',month:'This month',all:'All time'}).map(([key,label])=>`<option value="${key}" ${key===salesPeriod?'selected':''}>${label}</option>`).join('')}</select></label>
      <div class="sales-results" id="sales-results" aria-live="polite"></div><p class="muted">Includes paid online orders and delivered cash-on-delivery orders. Week starts Monday. Dates use India time.</p></section>
    <section class="panel stack" id="owner-orders"><h3>Orders</h3>
    <p id="order-inbox" class="notice" role="status"></p><button data-act="refresh-owner">Refresh orders</button>
    <div class="row order-stages">${[['Order received',['Order received','Awaiting customer confirmation']],['In process',['In process','Confirmed','Paid','Shipped','Out for delivery']],['Delivered',['Delivered']]].map(([label,statuses])=>`<span><b>${admin.orders.filter(o=>statuses.includes(o.status)).length}</b> ${label}</span>`).join('')}</div>
    ${admin.demoDelivery?`<section class="demo-inbox stack"><h3>Demo message inbox</h3>
      <p>Email · Simulated / Order notifications · Simulated / OTP · On-screen</p>
      <p class="muted">${admin.demoDelivery.otpCount} demo OTP requests. Codes appear only on the customer’s verification screen.</p>
      ${admin.demoDelivery.messages.map(job=>`<details><summary>${job.channel==='sms'?'SMS preview':job.channel==='whatsapp'?'WhatsApp preview':job.channel==='owner-email'?'Owner email preview':'Customer email preview'} · ${safe(job.orderId)} · ${safe(job.status)}</summary><pre>${safe(job.preview)}</pre></details>`).join('') || '<p class="muted">Place a demo order and refresh orders to see previews here.</p>'}
    </section>`:''}
    ${admin.orders.map(o=>{
      return `<details class="line"><summary>${o.id} · ${safe(o.status)} · ${money(o.total)}</summary>${summary(o)}<p>Contact +${safe(o.phone)}</p>
      <div class="row"><button type="button" data-act="owner-receipt" data-id="${safe(o.id)}">View illustrated bill</button></div>
      ${admin.delivery.filter(job=>job.orderId===o.id).map(job=>`<p class="muted">${safe(job.channel)} · ${safe(job.status)} · ${safe(job.state)}</p>`).join('')}
      ${['In process','Confirmed','Paid'].includes(o.status)?`<form class="stack dispatch-form" id="dispatch-${o.id}" data-id="${o.id}">
        <label>Courier<input name="carrier" maxlength="80" required></label><label>Tracking number<input name="trackingNumber" maxlength="100" required></label>
        <label>Courier tracking URL<input name="trackingUrl" type="url" maxlength="500" placeholder="https://"></label><button class="primary">Mark shipped and notify customer</button><p role="status"></p></form>`:''}
      <div class="row">${(o.status==='Order received'?(o.method==='cod'?['Awaiting customer confirmation','Cancelled']:['Awaiting customer confirmation']):({Confirmed:['Cancelled'],Shipped:['Out for delivery'],'Out for delivery':['Delivered']}[o.status] || [])).map(s=>`<button data-act="status" data-id="${o.id}" data-status="${s}">${s==='Awaiting customer confirmation'?'Approve and request customer confirmation':'Mark '+s.toLowerCase()}</button>`).join('')}</div></details>`;}).join('') || '<p>No orders yet.</p>'}</section></main>`;
  renderSales();
  showInbox(admin.orders.filter(o=>o.status==='Order received').length);
}
function showInbox(count){
  const inbox=document.querySelector('#order-inbox');
  if(inbox) inbox.textContent=count?`${count} new ${count===1?'order needs':'orders need'} review.`:'No new orders awaiting review.';
}
if(location.pathname==='/admin') setInterval(async()=>{
  if(!document.querySelector('#order-inbox')) return;
  try{showInbox((await api('/admin/inbox')).received);}catch{}
},15000);
const actions={
  close:()=>dialog.close(),
  slide:b=>{const el=b.closest('.photo');slide(el,Number(el.dataset.index)+Number(b.dataset.step));},
  dot:b=>slide(b.closest('.photo'),Number(b.dataset.index)),
  category:b=>{activeCategory=b.dataset.id;cards()},
  favorite:b=>{
    const id=b.dataset.id;
    if(favorites.has(id)) favorites.delete(id);else favorites.add(id);
    localStorage.setItem('velmira-favorites',JSON.stringify([...favorites]));
    if(isWishlist){cards();return;}
    const liked=favorites.has(id);
    b.setAttribute('aria-pressed',liked);
    b.setAttribute('aria-label',liked?'Remove from saved pieces':'Save piece');
    document.querySelector('#saved-count').textContent=store.products.filter(p=>favorites.has(p.id)).length || '';
    message(liked?'Saved to your favourites.':'Removed from your favourites.');
  },
  details:b=>detail(product(b.dataset.id)),
  add:b=>add(b.dataset.id,1),
  qty:b=>{const inBag=Boolean(b.closest('.bag-content'));add(b.dataset.id,Number(b.dataset.step));if(inBag) showBag();},
  bag:showBag,checkout,orders,
  'continue-shopping':()=>dialog.close(),
  policy:b=>{
    const key=b.dataset.id;
    const text=key==='returns'?[returnPolicy,store.content.returns].filter(Boolean).join('\n\n'):store.content[key];
    show(key==='returns'?'Returns policy':b.textContent,`<p style="white-space:pre-wrap">${safe(text)}</p>`);
  },
  'checkout-policy':b=>{
    const policy=document.querySelector('#checkout-policy');
    policy.hidden=!policy.hidden;b.setAttribute('aria-expanded',!policy.hidden);
  },
  'browse-category':b=>{
    query='';document.querySelector('#search').value='';
    actions.category(b);document.querySelector('#collection').scrollIntoView();
  },
  order:b=>viewOrder(b.dataset.id),
  payment:b=>checkPayment(b.dataset.id,true),
  'refresh-order':b=>viewTracking(b.dataset.id),
  'refresh-sales':async()=>{admin.sales=await api('/admin/sales');renderSales();},
  'refresh-owner':async()=>{await owner();document.querySelector('#owner-orders').scrollIntoView();},
  'confirm-order':async b=>{
    b.disabled=true;
    try{showOrder(await api('/orders/'+b.dataset.id+'/confirm',{}));}
    finally{b.disabled=false;}
  },
  'verify-tracking':()=>verifyFor('track'),
  print:async()=>{
    await Promise.all([...modal.querySelectorAll('.receipt img')].map(img=>img.decode().catch(()=>{})));
    window.print();
  },
  'owner-receipt':b=>{
    const order=admin.orders.find(order=>order.id===b.dataset.id);
    if(order) showOrder(order);
  },
  'card-3d':async b=>{detail(product(b.dataset.id));await actions['3d']();},
  '3d':async()=>{
    const viewer=document.querySelector('#viewer');
    viewer.textContent='Loading 3D viewer…';
    try{
      await import('https://cdn.jsdelivr.net/npm/@google/model-viewer@4.1.0/dist/model-viewer.min.js');
      if(!viewer.isConnected) return;
      const model=document.createElement('model-viewer');
      model.setAttribute('src',selectedProduct.model);
      model.setAttribute('loading','eager');
      model.setAttribute('alt',selectedProduct.name+' 3D model');
      model.setAttribute('camera-controls','');
      model.setAttribute('auto-rotate','');
      model.setAttribute('touch-action','pan-y');
      model.addEventListener('error',()=>{viewer.textContent='This model could not be loaded.';});
      viewer.replaceChildren(model);
    }catch{viewer.textContent='3D viewer could not load. Check your internet connection.';}
  },
  logout:async()=>{await api('/admin/logout',{});adminLogin();},
  'new-product':async()=>{await owner();document.querySelector('#product-panel').scrollIntoView();},
  'edit-product':async b=>{await owner(b.dataset.id);document.querySelector('#product-panel').scrollIntoView();},
  'edit-category':b=>{
    const c=admin.categories.find(c=>c.id===b.dataset.id);
    const f=document.querySelector('#category');f.elements.id.value=c.id;f.elements.name.value=c.name;
    f.querySelector('button').textContent='Save category';f.elements.name.focus();
  },
  status:async b=>{await api('/admin/order',{id:b.dataset.id,status:b.dataset.status});await owner();}
};
document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-act]');
  if(!b || !actions[b.dataset.act]) return;
  try{await actions[b.dataset.act](b);}catch(error){message(error.message);}
});
document.addEventListener('change',e=>{
  if(e.target.id==='sales-period'){salesPeriod=e.target.value;renderSales();return;}
  if(e.target.name!=='onSale' || e.target.form?.id!=='product') return;
  const price=e.target.form.elements.salePrice;
  price.disabled=!e.target.checked;
  price.required=e.target.checked;
  if(e.target.checked) price.focus();
});
document.addEventListener('submit',async e=>{
  const form=e.target;
  if(!form.id) return;
  e.preventDefault();
  const fields=new FormData(form);
  const data=Object.fromEntries(fields);
  const button=form.querySelector('button[type=submit]') || form.querySelector('button');
  const status=form.querySelector('[role=status]') || modal.querySelector('[role=status]');
  if(button.disabled) return;
  button.disabled=true;
  if(status) status.textContent='';
  try{
    if(form.id==='track-order'){
      trackingOrder=String(data.order).trim().toUpperCase();
      if(!/^VLM-[A-F0-9]{14}$/.test(trackingOrder)) throw new Error('Enter a valid order number.');
      history.replaceState(null,'',orderLink(trackingOrder));
      await viewTracking(trackingOrder);
    }
    if(form.id.startsWith('dispatch-')){
      await api('/admin/order',{id:form.dataset.id,status:'Shipped',carrier:data.carrier,trackingNumber:data.trackingNumber,trackingUrl:data.trackingUrl});
      await owner();
    }
    if(form.id==='login'){await api('/admin/login',{password:data.password});await owner();}
    if(form.id==='category'){await api('/admin/category',{id:data.id,name:data.name});await owner();}
    if(form.id==='content'){
      let hero=admin.content.hero || '';
      if(data.hero.size) hero=(await api('/admin/upload',data.hero)).url;
      await api('/admin/content',{hero,story:data.story,shipping:data.shipping,returns:data.returns,privacy:data.privacy,phone:data.phone,email:data.email,shipFrom:data.shipFrom});
      await owner();message('Storefront updated.');
    }
    if(form.id==='product'){
      const existing=admin.products.find(p=>p.id===form.dataset.id);
      const files=fields.getAll('photos').filter(f=>f.size);
      const images=fields.getAll('kept');
      if(files.length+images.length>5) throw new Error('Select up to five photos.');
      for(const file of files){
        if(!['image/jpeg','image/png','image/webp'].includes(file.type)) throw new Error('Use JPG, PNG or WebP photos.');
        images.push((await api('/admin/upload',file)).url);
      }
      let model=data.removeModel?'':existing?.model || '';
      if(data.model.size){
        if(!data.model.name.toLowerCase().endsWith('.glb')) throw new Error('Use a GLB model.');
        model=(await api('/admin/upload',data.model)).url;
      }
      const saved=await api('/admin/product',{id:form.dataset.id,name:data.name,description:data.description,category:data.category,price:Math.round(Number(data.price)*100),salePrice:data.onSale?Math.round(Number(data.salePrice)*100):null,stock:Number(data.stock),soldOut:Boolean(data.soldOut),active:Boolean(data.active),images,model});
      await owner(saved.id);message('Product saved.');
    }
    if(form.id==='otp-send'){
      otpId=undefined;
      document.querySelector('#otp-next').replaceChildren();
      const result=await api('/otp/send',{phone:data.phone});
      otpId=result.id;
      document.querySelector('#otp-next').innerHTML=`<form id="otp-verify" class="stack">${result.demoCode?`<p class="notice">Demo code: ${safe(result.demoCode)}</p>`:''}
        <label>Verification code<input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" required></label><button class="primary">Verify</button></form>`;
      document.querySelector('#otp-verify input').focus();
    }
    if(form.id==='otp-verify'){
      verified=(await api('/otp/verify',{id:otpId,code:data.code})).phone;
      if(modal.dataset.after==='orders') await orders();else if(modal.dataset.after==='track') await viewTracking(trackingOrder);else checkout();
    }
    if(form.id==='checkout' && !checkoutSubmitting){
      checkoutSubmitting=true;
      checkoutId ||= crypto.randomUUID();
      const order=await api('/orders',{requestId:checkoutId,name:data.name,email:data.email,address:data.address,city:data.city,pin:data.pin,method:data.method,optIn:Boolean(data.optIn),items:Object.entries(bag).map(([id,qty])=>({id,qty}))});
      bag={};checkoutId=undefined;
      updateBag();
      showOrder(order);
      api('/store').then(result=>{store=result;cards()}).catch(()=>{});
    }
  }catch(error){
    if(form.id==='checkout' && error.status===401){verified='';verifyFor('checkout');}
    else if(status) status.textContent=error.message;else message(error.message);
  }
  finally{button.disabled=false;if(form.id==='checkout') checkoutSubmitting=false;}
});
window.addEventListener('pageshow',event=>{
  if(!event.persisted || !store || isTracking) return;
  try{
    favorites=new Set(JSON.parse(localStorage.getItem('velmira-favorites')) || []);
    bag=JSON.parse(localStorage.getItem('velmira-bag')) || {};
    updateBag();cards();
  }catch{}
});
try{
  if(location.pathname==='/admin') await owner();
  else{store=await api('/store');if(isWishlist) wishlist();else if(isTracking) await tracking();else storefront();}
}catch(error){app.textContent=error.message;}
