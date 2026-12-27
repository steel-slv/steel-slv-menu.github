(async () => {
  "use strict";
  const isSlv = document.body.dataset.brand==="slv";
  const brand = isSlv ? "slv" : "steel";
  // Match the requested branch and catalogue.
  const requestedBranch = new URLSearchParams(location.search).get("branch");
  const catalogKey = isSlv ? "slv" : requestedBranch==="sohar" ? "steel-sohar" : "steel";
  const [activeBranch,remoteMenu] = await Promise.all([window.CAFE_BRANCHES?.ready || Promise.resolve(null),window.STEEL_BACKEND_PUBLIC ? window.STEEL_BACKEND_PUBLIC.load(catalogKey) : Promise.resolve(null)]);
  const localCatalog = catalogKey==="steel-sohar" ? window.STEEL_SOHAR_MENU : isSlv ? window.SLV_MENU : window.STEEL_MENU;
  // Never use the shared Steel products as a fallback for a Sohar URL.
  const sourceMenu = remoteMenu || localCatalog || [];
  const menu = sourceMenu.map(c=>({...c,items:c.items.filter(i=>i.available!==false)})).filter(c=>c.items.length);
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
  function updateServiceLanguage(){
    const ar=lang==="ar";
    $("front-order-title").textContent=ar?"خدمة الطاولة":"Table service";
    $("front-order-subtitle").textContent=ar?"هل تحتاج إلى مساعدة؟ استدعِ النادل.":"Need assistance? Call a waiter.";
    $("front-location-label").textContent=ar?"رقم الطاولة":"Table number";
    $("front-location").placeholder=ar?"رقم الطاولة (١–١٠٠)":"Table number (1–100)";
    $("sample-photo-notice").textContent=ar?"صور المنتجات توضيحية.":"Product images are illustrative.";
    $("menu-backup-notice").hidden=!(window.STEEL_BACKEND_CONFIG?.url&&window.STEEL_BACKEND_CONFIG?.publishableKey&&!remoteMenu);
    $("menu-backup-notice").textContent=ar?"القائمة المباشرة غير متاحة — تأكد من الأسعار والتوفر مع الموظفين.":"Live menu unavailable — showing backup prices. Confirm availability and pricing with staff.";
    $("sample-photo-notice").hidden=!menu.some(c=>c.items.some(i=>i.sampleImage));
  }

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
    lastPhotoButton=button;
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
    li.append(contents,price);return li;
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
    renderCategories();renderMenu();updateServiceLanguage();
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
    $("front-location").value=String(Number(qrTable));
  }
  function updateBrandLinks(){
    const params=new URLSearchParams();
    const requested=new URLSearchParams(location.search).get("branch");
    // If a branch is valid but doesn't serve SLV, allow returning to its Steel menu.
    const destination=activeBranch||(isSlv?window.CAFE_BRANCHES?.state.branches.find(b=>b.id===requested):null);
    if(destination)params.set("branch",destination.id);
    if(lang==="ar")params.set("lang","ar");
    const table=activeBranch?$("front-location").value.trim():new URLSearchParams(location.search).get("table")||"";
    if(/^[0-9]{1,3}$/.test(table) && Number(table)>=1 && Number(table)<=100)params.set("table",String(Number(table)));
    const href=(isSlv?"index.html":"slv.html")+(params.size?"?"+params.toString():"");
    document.querySelectorAll("#brand-menu-switch,#footer-steel-menu").forEach(link=>link.href=href);
  }
  document.querySelectorAll("#brand-menu-switch,#footer-steel-menu").forEach(link=>link.addEventListener("click",updateBrandLinks));
  applyLanguage();
})();
