(async () => {
  "use strict";
  const isSlv = document.body.dataset.brand==="slv";
  const brand = isSlv ? "slv" : "steel";
  // Match the requested branch and catalogue. Ordering still requires a verified active branch.
  const requestedBranch = new URLSearchParams(location.search).get("branch");
  const catalogKey = isSlv ? "slv" : requestedBranch==="sohar" ? "steel-sohar" : "steel";
  const [activeBranch,remoteMenu] = await Promise.all([window.CAFE_BRANCHES?.ready || Promise.resolve(null),window.STEEL_BACKEND_PUBLIC ? window.STEEL_BACKEND_PUBLIC.load(catalogKey) : Promise.resolve(null)]);
  const localCatalog = catalogKey==="steel-sohar" ? window.STEEL_SOHAR_MENU : isSlv ? window.SLV_MENU : window.STEEL_MENU;
  // Never use the shared Steel products as a fallback for a Sohar URL.
  const sourceMenu = remoteMenu || localCatalog || [];
  const menu = sourceMenu.map(c=>({...c,items:c.items.filter(i=>i.available!==false)})).filter(c=>c.items.length);
  const cartKey = activeBranch ? brand+"-menu-cart-v3-"+activeBranch.id : null;
  const $ = id => document.getElementById(id);
  const grid = $("menu-grid"), categories = $("categories"), input = $("search-input");
  const dialog = $("photo-dialog");
  let selected = "all", lang = new URLSearchParams(location.search).get("lang")==="ar"?"ar":"en";
  let lastPhotoButton = null;
  const mobile = matchMedia("(max-width:640px)");
  const copy = {
    en:{heading:"The Menu", second:"قائمة الطعام", search:"Search menu", currency:"Prices in OMR", all:"All items", emptyTitle:"Nothing found", empty:"Try another item or category.", reset:"Show full menu", results:n=>n+" item"+(n===1?"":"s")+" found", back:"Back to top ↑", clear:"Clear search", photo:"View photo", close:"Close photo"},
    ar:{heading:"قائمة الطعام", second:"The Menu", search:"ابحث في القائمة", currency:"الأسعار بالريال العماني", all:"جميع الأصناف", emptyTitle:"لا توجد نتائج", empty:"جرّب البحث عن صنف أو قسم آخر.", reset:"عرض القائمة كاملة", results:n=>n+" من الأصناف", back:"العودة إلى الأعلى ↑", clear:"مسح البحث", photo:"عرض الصورة", close:"إغلاق الصورة"}
  };
  const other = () => lang==="en"?"ar":"en";
  const normalize = value => String(value||"").normalize("NFKD").toLowerCase().replace(/[\u0300-\u036f\u064b-\u065f\u0670]/g,"").replace(/[أإآٱ]/g,"ا").replace(/ى/g,"ي").replace(/ة/g,"ه").trim();
  const money = amount => Number(amount).toFixed(3);
  const node = (tag,cls,txt) => {const el=document.createElement(tag);if(cls)el.className=cls;if(txt!==undefined)el.textContent=txt;return el;};
  function setLangText(el,code){el.lang=code;el.dir=code==="ar"?"rtl":"ltr";}
  // Ordering. Amounts are calculated in integer baisa, then formatted as OMR.
  const orderDialog=$("order-dialog");
  const catalog = new Map(menu.flatMap(cat=>cat.items.map(item=>[item.id,{...item,category:cat}])));
  const cart = new Map();
  let lastOrderButton=null, activePhotoItem=null, toastTimer=null;
  const phone=window.CAFE_BRANCHES?.phone(brand)||"";
  const validPhone=/^[1-9]\d{7,14}$/.test(phone);
  // Use a native, user-activated link instead of assigning window.location. This
  // preserves the cart and lets browsers handle the WhatsApp app handoff directly.
  let whatsappLink,whatsappAlternatives,alternateLink,copyOrder,copyStatus,manualCopy,manualText;
  if(!isSlv){
  const previousSubmit=$("whatsapp-submit");
  whatsappLink=node("a",previousSubmit.className);
  whatsappLink.id=previousSubmit.id;whatsappLink.href="#";whatsappLink.target="_blank";whatsappLink.rel="noopener noreferrer";
  whatsappLink.append(...previousSubmit.childNodes);previousSubmit.replaceWith(whatsappLink);
  whatsappAlternatives=node("div");whatsappAlternatives.hidden=true;whatsappAlternatives.style.cssText="margin-top:12px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;font-size:12px";
  alternateLink=node("a");alternateLink.href="#";alternateLink.style.cssText="color:#b8dfc9;text-decoration:underline;";
  copyOrder=node("button");copyOrder.type="button";copyOrder.style.cssText="color:#b8dfc9;background:none;border:0;text-decoration:underline;cursor:pointer;font:inherit;padding:0";
  copyStatus=node("p","order-disclaimer");copyStatus.hidden=true;copyStatus.setAttribute("role","status");
  manualCopy=node("div");manualCopy.hidden=true;manualText=node("textarea","order-input");manualText.readOnly=true;manualText.rows=5;manualCopy.append(manualText);
  whatsappAlternatives.append(alternateLink,copyOrder);whatsappLink.after(whatsappAlternatives,copyStatus,manualCopy);
  }
  const orderCopy={
    en:{order:"Order",title:"Your order",subtitle:"Review items and select your service.",empty:"Your order is empty.",service:"Choose your service",table:"Table order",car:"Car order",name:"Customer name (optional)",namePh:"Your name",tableNumber:"Table number",tablePh:"Enter table number",carNumber:"Car plate / number",carPh:"Enter car plate or number",note:"Additional notes (optional)",notePh:"Any special requests",total:"Total",submit:"Submit order via WhatsApp",disclaimer:"WhatsApp opens with your order. Send the message to confirm with the café.",add:"+ Add",addOrder:"+ Add to order",view:"View order →",items:n=>n+" item"+(n===1?"":"s"),added:i=>i.en+" added to your order",close:"Close order",inc:"Increase quantity",dec:"Decrease quantity",missing:"Enter the table or car number.",noNumber:"Ordering number is not configured.",cartEmpty:"Add at least one item before submitting.",photo:"View photo"},
    ar:{order:"الطلب",title:"طلبك",subtitle:"راجع الأصناف واختر نوع الخدمة.",empty:"طلبك فارغ.",service:"اختر نوع الخدمة",table:"طلب للطاولة",car:"طلب للسيارة",name:"اسم العميل (اختياري)",namePh:"اسمك",tableNumber:"رقم الطاولة",tablePh:"أدخل رقم الطاولة",carNumber:"رقم السيارة / اللوحة",carPh:"أدخل رقم السيارة أو اللوحة",note:"ملاحظات إضافية (اختياري)",notePh:"أي طلبات خاصة",total:"الإجمالي",submit:"أرسل الطلب عبر واتساب",disclaimer:"سيفتح واتساب مع تفاصيل الطلب. أرسل الرسالة لتأكيد الطلب مع المقهى.",add:"+ إضافة",addOrder:"+ أضف للطلب",view:"عرض الطلب ←",items:n=>n+" صنف",added:i=>"تمت إضافة "+i.ar+" إلى طلبك",close:"إغلاق الطلب",inc:"زيادة الكمية",dec:"تقليل الكمية",missing:"أدخل رقم الطاولة أو السيارة.",noNumber:"رقم الطلبات غير مُعد.",cartEmpty:"أضف صنفًا واحدًا على الأقل قبل الإرسال.",photo:"عرض الصورة"}
  };
  const amount = baisa => (baisa/1000).toFixed(3);
  const units = price => Math.round(Number(price)*1000);
  const totalBaisa = () => [...cart].reduce((sum,[id,q])=>sum+units(catalog.get(id).price)*q,0);
  const totalCount = () => [...cart.values()].reduce((sum,q)=>sum+q,0);
  const orderMoney = baisa => amount(baisa)+(lang==="ar"?" ر.ع.":" OMR");
  function saveCart(){if(!cartKey)return;try{localStorage.setItem(cartKey,JSON.stringify([...cart]));}catch{}}
  function loadCart(){
    if(!cartKey)return;
    try{
      const stored=JSON.parse(localStorage.getItem(cartKey)||"[]");
      if(Array.isArray(stored))for(const row of stored)if(Array.isArray(row)&&catalog.has(row[0])&&Number.isInteger(row[1])&&row[1]>0&&row[1]<=99)cart.set(row[0],row[1]);
    }catch{}
  }
  function updateQuantity(id,delta){
    if(!catalog.has(id))return;
    const q=Math.min(99,Math.max(0,(cart.get(id)||0)+delta));
    if(q)cart.set(id,q);else cart.delete(id);
    saveCart();renderOrder();
    document.querySelectorAll(".item-add").forEach(b=>syncAddButton(b,b.dataset.productId));
  }
  function notifyAdded(item){
    const toast=$("order-toast");toast.textContent=orderCopy[lang].added(item);toast.hidden=false;
    clearTimeout(toastTimer);toastTimer=setTimeout(()=>{toast.hidden=true;},1800);
  }
  function addItem(item){if(!activeBranch){if(dialog.open)dialog.close();window.CAFE_BRANCHES?.focus();return;}updateQuantity(item.id,1);notifyAdded(item);}
  function syncAddButton(button,id){
    const q=cart.get(id)||0;button.textContent=orderCopy[lang].add+(q?" ("+q+")":"");button.classList.toggle("in-cart",q>0);button.setAttribute("aria-label",orderCopy[lang].addOrder+": "+catalog.get(id)[lang]);
  }
  function selectedService(){return $("order-form").querySelector('input[name="service"]:checked')?.value==="car"?"car":"table";}
  function refreshService(){
    const car=selectedService()==="car",t=orderCopy[lang];
    $("location-label").textContent=car?t.carNumber:t.tableNumber;
    $("order-location").placeholder=car?t.carPh:t.tablePh;
    $("front-location-label").textContent=car?t.carNumber:t.tableNumber;
    $("front-location").placeholder=car?t.carNumber:t.tableNumber;
    $("front-car").checked=car;$("front-table").checked=!car;
    if(!isSlv)refreshWhatsAppLinks();
  }
  function orderError(text){$("order-error").textContent=text;$("order-error").hidden=!text;}
  function renderOrder(){
    const t=orderCopy[lang],count=totalCount(),total=totalBaisa();
    $("header-count").textContent=count;
    $("dock-count").textContent=t.items(count);$("dock-total").textContent=orderMoney(total);
    $("order-total").textContent=orderMoney(total);
    $("front-count").textContent=t.items(count);$("front-total").textContent=orderMoney(total);
    $("cart-empty").hidden=count!==0;$("cart-items").replaceChildren();
    for(const [id,q] of cart){
      const item=catalog.get(id),line=node("div","cart-line"),name=node("div","cart-name",item[lang]);
      name.append(node("small",null,item.category[lang]+" · "+orderMoney(units(item.price))));
      const controls=node("div","qty-control");
      const minus=node("button",null,"−");minus.type="button";minus.setAttribute("aria-label",t.dec+": "+item[lang]);minus.onclick=()=>updateQuantity(id,-1);
      const qty=node("span",null,String(q));qty.setAttribute("aria-label","Quantity "+q);
      const plus=node("button",null,"+");plus.type="button";plus.setAttribute("aria-label",t.inc+": "+item[lang]);plus.onclick=()=>updateQuantity(id,1);plus.disabled=q>=99;
      controls.append(minus,qty,plus);
      line.append(name,controls,node("strong","cart-price",amount(units(item.price)*q)));
      $("cart-items").append(line);
    }
    if(isSlv)$("whatsapp-submit").disabled=!count||!validPhone;else refreshWhatsAppLinks();
    if(!activeBranch)orderError(lang==="ar"?"اختر الفرع أولاً.":"Choose a branch first.");else if(!validPhone)orderError(t.noNumber);else orderError("");
  }
  function updateOrderLanguage(){
    const t=orderCopy[lang];
    $("header-cart").firstChild.textContent=t.order+" ";
    $("order-title").textContent=t.title;$("order-subtitle").textContent=(activeBranch?window.CAFE_BRANCHES.branchName(activeBranch,lang)+" · ":"")+t.subtitle;$("cart-empty").textContent=t.empty;
    $("service-label").textContent=t.service;$("service-table").textContent=t.table;$("service-car").textContent=t.car;
    $("name-label").textContent=t.name;$("order-name").placeholder=t.namePh;
    $("note-label").textContent=t.note;$("order-note").placeholder=t.notePh;
    $("total-label").textContent=t.total;$("whatsapp-label").textContent=t.submit;
    $("order-disclaimer").textContent=t.disclaimer;$("dock-action").textContent=t.view;
    if(!isSlv){alternateLink.textContent=lang==="ar"?"رابط واتساب بديل":"Alternate WhatsApp link";
    copyOrder.textContent=lang==="ar"?"نسخ الطلب":"Copy order text";}
    $("order-close").setAttribute("aria-label",t.close);$("photo-add").textContent=t.addOrder;
    $("front-order-title").textContent=lang==="ar"?"اطلب الآن":"Place your order";
    $("front-order-subtitle").textContent=lang==="ar"?"اختر الطلب للطاولة أو السيارة":"Choose table or car service";
    $("front-service-label").textContent=t.service;$("front-table-label").textContent=t.table;$("front-car-label").textContent=t.car;
    $("front-view").textContent=t.view;
    $("sample-photo-notice").textContent=lang==="ar"?"صور المنتجات توضيحية.":"Product images are illustrative.";
    $("menu-backup-notice").hidden=!(window.STEEL_BACKEND_CONFIG?.url&&window.STEEL_BACKEND_CONFIG?.publishableKey&&!remoteMenu);
    $("menu-backup-notice").textContent=lang==="ar"?"القائمة المباشرة غير متاحة — تأكد من الأسعار والتوفر قبل الطلب.":"Live menu unavailable — showing backup prices. Confirm availability and pricing before ordering.";
    $("sample-photo-notice").hidden=!menu.some(c=>c.items.some(i=>i.sampleImage));
    refreshService();renderOrder();
  }
  function openOrder(button){
    if(!activeBranch){window.CAFE_BRANCHES?.focus();return;}
    lastOrderButton=button;
    $("order-location").value=$("front-location").value;
    renderOrder();
    orderDialog.showModal();
  }
  function makeOrderMessage(){
    const service=selectedService(),location=$("order-location").value.trim(),name=$("order-name").value.trim(),note=$("order-note").value.trim();
    const lines=[(isSlv?"SLV PIZZERIA":"STEEL SPECIALTY COFFEE")+" — NEW ORDER","","Branch: "+activeBranch.name_en, "Service: "+(service==="car"?"Car order":"Table order"),(service==="car"?"Car number / plate: ":"Table number: ")+location];
    if(name)lines.push("Customer: "+name);
    lines.push("","ITEMS");
    for(const [id,q] of cart){const i=catalog.get(id);lines.push(q+" × "+i.en+" ("+i.category.en+") — "+amount(units(i.price)*q)+" OMR");}
    lines.push("","Total: "+amount(totalBaisa())+" OMR");
    if(note)lines.push("Note: "+note);
    return lines.join("\n");
  }
  function refreshWhatsAppLinks(){
    const ready=!!(activeBranch&&validPhone&&totalCount()&&$("order-location").value.trim());
    const enabled=!!(activeBranch&&validPhone&&totalCount());
    whatsappLink.setAttribute("aria-disabled",String(!enabled));
    whatsappLink.style.opacity=enabled?"1":".5";
    whatsappLink.style.cursor=enabled?"pointer":"not-allowed";
    whatsappAlternatives.hidden=!ready;
    manualCopy.hidden=true;copyStatus.hidden=true;
    if(!ready){whatsappLink.href="#";alternateLink.href="#";return;}
    const encoded=encodeURIComponent(makeOrderMessage());
    whatsappLink.href="https://api.whatsapp.com/send?phone="+phone+"&text="+encoded;
    alternateLink.href="https://wa.me/"+phone+"?text="+encoded;
  }
  function validateOrder(){
    const t=orderCopy[lang];
    if(!activeBranch){orderError(lang==="ar"?"اختر الفرع أولاً.":"Choose a branch first.");return false;}
    if(!totalCount()){orderError(t.cartEmpty);return false;}
    if(!validPhone){orderError(t.noNumber);return false;}
    if(!$("order-location").value.trim()){orderError(t.missing);$("order-location").focus();return false;}
    orderError("");return true;
  }
  function followWhatsApp(e){
    if(!validateOrder()){e.preventDefault();return;}
    refreshWhatsAppLinks();
    saveCart(); // Keep items available if the customer returns without sending.
    // Do not call window.open(), await a request or clear the cart here.
    // Let the link's native browser action open WhatsApp.
  }
  if(!isSlv){
  whatsappLink.addEventListener("click",followWhatsApp);
  alternateLink.addEventListener("click",followWhatsApp);
  copyOrder.addEventListener("click",async()=>{
    if(!validateOrder())return;
    const message=makeOrderMessage();
    try{
      await navigator.clipboard.writeText(message);
      copyStatus.textContent=lang==="ar"?"تم نسخ الطلب. الصقه في واتساب.":"Order copied. Paste it into WhatsApp.";
    }catch{
      manualText.value=message;manualCopy.hidden=false;manualText.focus();manualText.select();
      copyStatus.textContent=lang==="ar"?"انسخ نص الطلب المحدد.":"Copy the selected order text.";
    }
    copyStatus.hidden=false;
  });
  }
  function submitOrder(e){
    e.preventDefault();
    if(!validateOrder())return;
    if(isSlv){window.location.href="https://wa.me/"+phone+"?text="+encodeURIComponent(makeOrderMessage());return;}
    whatsappLink.click();
  }
  loadCart();
  $("header-cart").onclick=()=>openOrder($("header-cart"));
  $("dock-open").onclick=()=>openOrder($("dock-open"));
  $("order-close").onclick=()=>orderDialog.close();
  orderDialog.addEventListener("click",e=>{if(e.target===orderDialog)orderDialog.close();});
  orderDialog.addEventListener("close",()=>lastOrderButton?.focus());
  $("order-form").addEventListener("change",e=>{if(e.target.name==="service"){$("order-location").value="";$("front-location").value="";refreshService();}});
  function setFrontService(value){
    const radio=$("order-form").querySelector('input[name="service"][value="'+value+'"]');
    if(radio)radio.checked=true;
    $("front-location").value="";$("order-location").value="";refreshService();
  }
  $("front-table").addEventListener("change",()=>setFrontService("table"));
  $("front-car").addEventListener("change",()=>setFrontService("car"));
  $("front-location").addEventListener("input",()=>{$("order-location").value=$("front-location").value;if(!isSlv)refreshWhatsAppLinks();});
  $("order-location").addEventListener("input",()=>{$("front-location").value=$("order-location").value;});
  if(!isSlv)$("order-form").addEventListener("input",refreshWhatsAppLinks);
  $("front-view").onclick=()=>openOrder($("front-view"));
  $("order-form").addEventListener("submit",submitOrder);
  $("photo-add").onclick=()=>{if(activePhotoItem)addItem(activePhotoItem);};

  function renderCategories(){
    categories.replaceChildren();
    [{id:"all",en:copy.en.all,ar:copy.ar.all},...menu].forEach(cat=>{
      const button=node("button","category",cat[lang]);button.type="button";button.dataset.category=cat.id;
      button.classList.toggle("active",selected===cat.id);button.setAttribute("aria-pressed",String(selected===cat.id));
      button.addEventListener("click",()=>{selected=cat.id;renderCategories();renderMenu();const active=categories.querySelector(".active");if(active){active.scrollIntoView({block:"nearest",inline:"nearest",behavior:"instant"});active.focus({preventScroll:true});}});
      categories.append(button);
    });
  }
  function openPhoto(item,button){
    lastPhotoButton=button;activePhotoItem=item;
    $("photo-image").src=item.image;$("photo-image").alt=item[lang];
    $("photo-title").textContent=item[lang];setLangText($("photo-title"),lang);
    $("photo-ar").textContent=item[other()];setLangText($("photo-ar"),other());
    const description=item.description?.[lang]||"";
    const sample=item.sampleImage?(lang==="ar"?"صورة توضيحية":"Illustrative product photo"):"";
    $("photo-description").textContent=[description,sample].filter(Boolean).join(" · ");$("photo-description").hidden=!(description||sample);
    $("photo-price").textContent=money(item.price)+(lang==="ar"?" ر.ع.":" OMR");
    dialog.showModal();
  }
  function renderItem(item){
    const li=node("li","item");
    const visual=node("div","item-visual");
    visual.setAttribute("aria-label",item[lang]);
    if(item.image){
      const b=node("button","photo-button");b.type="button";b.disabled=true;b.style.opacity="0";b.setAttribute("aria-label",copy[lang].photo+": "+item[lang]);
      const img=node("img","item-photo");img.alt=item[lang];img.loading="lazy";
      img.onload=()=>{b.disabled=false;b.style.opacity="1";visual.classList.add("has-image");};
      img.onerror=()=>{b.disabled=true;b.style.opacity="0";visual.classList.remove("has-image");};
      b.append(img);img.src=item.image;b.onclick=()=>openPhoto(item,b);visual.append(b);
    }
    li.append(visual);
    const contents=node("div","item-copy");
    const primary=node("p","item-en",item[lang]);setLangText(primary,lang);
    const secondary=node("p","item-ar",item[other()]);setLangText(secondary,other());
    contents.append(primary,secondary);
    if(item.description?.[lang]){const desc=node("p","item-desc",item.description[lang]);setLangText(desc,lang);contents.append(desc);}
    const price=node("span","item-price",money(item.price));price.dir="ltr";price.setAttribute("aria-label",money(item.price)+(lang==="ar"?" ريال عماني":" Omani rial"));
    const actions=node("div","item-action");
    const add=node("button","item-add");add.type="button";add.dataset.productId=item.id;syncAddButton(add,item.id);
    add.onclick=()=>addItem(item);
    actions.append(price,add);li.append(contents,actions);return li;
  }
  function renderCategory(cat){
    const section=node("section","category-card");section.id="section-"+cat.id;section.setAttribute("aria-labelledby","title-"+cat.id);
    const titleBox=node("div","category-heading");const title=node("h2",null,cat[lang]);title.id="title-"+cat.id;setLangText(title,lang);
    const alt=node("span",null,cat[other()]);setLangText(alt,other());
    titleBox.append(title,alt);const items=node("ul","items");cat.items.forEach(item=>items.append(renderItem(item)));section.append(titleBox,items);return section;
  }
  function renderMenu(){
    const query=normalize(input.value);
    const filtered=menu.filter(c=>selected==="all"||c.id===selected).map(cat=>{
      const matchCat=!query||normalize(cat.en+" "+cat.ar).includes(query);
      return {...cat,items:cat.items.filter(i=>matchCat||normalize(i.en+" "+i.ar+" "+(i.description?.en||"")+" "+(i.description?.ar||"")).includes(query))};
    }).filter(c=>c.items.length);
    const count=filtered.reduce((total,c)=>total+c.items.length,0);
    $("results").hidden=!query;
    $("results").textContent=copy[lang].results(count);
    $("empty").hidden=count!==0;
    $("clear-search").hidden=!input.value;
    grid.replaceChildren();grid.classList.toggle("is-single",filtered.length===1);
    if(!count)return;
    if(mobile.matches||filtered.length===1){
      const lane=node("div","menu-lane");filtered.forEach(cat=>lane.append(renderCategory(cat)));grid.append(lane);
    } else {
      const lanes=[node("div","menu-lane"),node("div","menu-lane")],weights=[0,0];
      filtered.forEach(cat=>{const idx=weights[0]<=weights[1]?0:1;lanes[idx].append(renderCategory(cat));weights[idx]+=cat.items.length+2.3;});
      lanes.forEach(lane=>grid.append(lane));
    }
  }
  function applyLanguage(){
    const t=copy[lang];document.documentElement.lang=lang;document.documentElement.dir=lang==="ar"?"rtl":"ltr";
    $("heading").textContent=isSlv?(lang==="ar"?"قائمة SLV":"SLV Menu"):t.heading;setLangText($("heading"),lang);
    const link=$("brand-menu-switch");
    if(link) {
      link.firstChild.textContent=isSlv?(lang==="ar"?"العودة إلى قائمة ستيل ":"Back to Steel Menu "):(lang==="ar"?"عرض قائمة SLV ":"View SLV Menu ");
      link.hidden=!!activeBranch&&!window.CAFE_BRANCHES.serves(activeBranch,isSlv?"steel":"slv");
      link.style.display=link.hidden?"none":"";
      updateBrandLinks();
    }
    $("heading-ar").textContent=t.second;setLangText($("heading-ar"),other());
    input.placeholder=t.search;input.setAttribute("aria-label",t.search);$("currency").textContent=t.currency;
    $("empty-title").textContent=t.emptyTitle;$("empty-message").textContent=t.empty;$("reset").textContent=t.reset;
    $("back-top").textContent=t.back;$("clear-search").setAttribute("aria-label",t.clear);$("clear-search").title=t.clear;
    dialog.querySelector(".close-photo").setAttribute("aria-label",t.close);
    document.querySelectorAll(".lang-btn").forEach(b=>{b.classList.toggle("is-selected",b.dataset.language===lang);b.setAttribute("aria-pressed",String(b.dataset.language===lang));});
    renderCategories();renderMenu();updateOrderLanguage();
  }
  function reset(){selected="all";input.value="";renderCategories();renderMenu();}
  document.querySelectorAll(".lang-btn").forEach(b=>b.onclick=()=>{lang=b.dataset.language;applyLanguage();});
  input.addEventListener("input",renderMenu);
  $("clear-search").onclick=()=>{input.value="";renderMenu();input.focus();};
  $("reset").onclick=reset;
  $("back-top").onclick=()=>window.scrollTo({top:0,behavior:matchMedia("(prefers-reduced-motion:reduce)").matches?"instant":"smooth"});
  dialog.querySelector(".close-photo").onclick=()=>dialog.close();
  dialog.addEventListener("click",e=>{if(e.target===dialog)dialog.close();});
  dialog.addEventListener("close",()=>{if(lastPhotoButton)lastPhotoButton.focus();$("photo-image").removeAttribute("src");});
  mobile.addEventListener("change",renderMenu);
  const qrTable=activeBranch?new URLSearchParams(location.search).get("table"):null;
  if(qrTable && /^[0-9]{1,3}$/.test(qrTable) && Number(qrTable)>=1 && Number(qrTable)<=100){
    $("front-location").value=String(Number(qrTable));$("order-location").value=String(Number(qrTable));
  }
  function updateBrandLinks(){
    const params=new URLSearchParams();
    const requested=new URLSearchParams(location.search).get("branch");
    // If a branch is valid but doesn't serve SLV, allow returning to its Steel menu.
    const destination=activeBranch||(isSlv?window.CAFE_BRANCHES?.state.branches.find(b=>b.id===requested):null);
    if(destination)params.set("branch",destination.id);
    if(lang==="ar")params.set("lang","ar");
    const table=activeBranch?$("front-location").value.trim():new URLSearchParams(location.search).get("table")||"";
    if($("front-table").checked && /^[0-9]{1,3}$/.test(table) && Number(table)>=1 && Number(table)<=100)params.set("table",String(Number(table)));
    const href=(isSlv?"index.html":"slv.html")+(params.size?"?"+params.toString():"");
    document.querySelectorAll("#brand-menu-switch,#footer-steel-menu").forEach(link=>link.href=href);
  }
  document.querySelectorAll("#brand-menu-switch,#footer-steel-menu").forEach(link=>link.addEventListener("click",updateBrandLinks));
  applyLanguage();
})();
