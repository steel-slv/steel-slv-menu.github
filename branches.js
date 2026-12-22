// Public branch directory. Never guess a branch or substitute a different branch's number.
(() => {
  "use strict";
  const config=window.STEEL_BACKEND_CONFIG||{};
  const idOK=s=>typeof s==="string"&&/^[a-z0-9][a-z0-9-]{0,49}$/.test(s);
  const phoneOK=s=>typeof s==="string"&&/^[1-9]\d{7,14}$/.test(s);
  const valid=b=>b&&idOK(b.id)&&typeof b.name_en==="string"&&b.name_en.trim()&&typeof b.name_ar==="string"&&b.name_ar.trim()&&phoneOK(b.steel_whatsapp)&&(b.slv_whatsapp===null||phoneOK(b.slv_whatsapp));
  const params=new URLSearchParams(location.search),requested=params.get("branch")||"";
  const isSlv=document.body.dataset.brand==="slv",page=isSlv?"slv.html":"index.html";
  const lang=()=>document.documentElement.lang==="ar"?"ar":"en";
  const state={branches:[],selected:null,error:false};
  const serves=(b,brand)=>!!b&&phoneOK(b[brand==="slv"?"slv_whatsapp":"steel_whatsapp"]);
  const strings={en:{title:"Choose your branch",selected:"Your branch",choose:"Select your location before ordering or calling a waiter.",change:"Change branch",loading:"Loading branches…",error:"Branch connections are unavailable. Please refresh or ask staff.",invalid:"This branch does not offer this menu. Choose an available branch or switch back to Steel."},ar:{title:"اختر الفرع",selected:"الفرع الحالي",choose:"اختر موقعك قبل الطلب أو استدعاء النادل.",change:"تغيير الفرع",loading:"جارٍ تحميل الفروع…",error:"الاتصال بالفروع غير متاح. يرجى تحديث الصفحة أو سؤال الموظفين.",invalid:"هذه القائمة غير متوفرة في هذا الفرع. اختر فرعًا آخر أو ارجع إلى قائمة ستيل."}};
  function branchName(b,code=lang()){return code==="ar"?b.name_ar:b.name_en;}
  function urlFor(branch){
    const q=new URLSearchParams();
    q.set("branch",branch);
    if(lang()==="ar")q.set("lang","ar");
    // A generic table QR can retain its number when the customer first chooses a branch.
    // Changing an already specified branch always clears the previous table/car context.
    const table=params.get("table");
    if(!requested&&table&&/^\d{1,3}$/.test(table)&&Number(table)>=1&&Number(table)<=100)q.set("table",String(Number(table)));
    return page+"?"+q.toString();
  }
  function render(){
    const root=document.getElementById("branch-choices"),title=document.getElementById("branch-title"),hint=document.getElementById("branch-hint");
    if(!root||!title||!hint)return;
    const t=strings[lang()];
    title.textContent=state.selected?t.selected:t.title;
    hint.textContent=state.error?t.error:state.selected?branchName(state.selected):requested?t.invalid:t.choose;
    root.replaceChildren();
    for(const b of state.branches.filter(b=>serves(b,isSlv?"slv":"steel"))){
      const a=document.createElement("a");a.className="branch-choice"+(state.selected?.id===b.id?" is-active":"");
      a.textContent=branchName(b);a.href=urlFor(b.id);
      if(state.selected?.id===b.id){a.setAttribute("aria-current","true");a.href=location.href;a.addEventListener("click",e=>e.preventDefault());}
      root.append(a);
    }
  }
  function focus(){
    const root=document.getElementById("branch-selector");
    if(root){root.scrollIntoView({behavior:"smooth",block:"center"});root.querySelector("a")?.focus();}
  }
  async function init(){
    try{
      if(!config.url||!config.publishableKey)throw Error("Missing backend");
      const endpoint=new URL("/rest/v1/cafe_branches",config.url);
      if(endpoint.protocol!=="https:")throw Error("Invalid backend");
      endpoint.search="select=id,name_en,name_ar,steel_whatsapp,slv_whatsapp,sort_order&enabled=eq.true&order=sort_order.asc,id.asc";
      const headers={apikey:config.publishableKey,Accept:"application/json"};
      if(config.publishableKey.startsWith("eyJ"))headers.Authorization="Bearer "+config.publishableKey;
      const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),6000);
      try{
        const res=await fetch(endpoint,{headers,cache:"no-store",signal:controller.signal});
        if(!res.ok)throw Error("Branch lookup failed");
        const rows=await res.json();
        if(!Array.isArray(rows))throw Error("Invalid directory");
        state.branches=rows.filter(valid);
        if(!state.branches.length)throw Error("No active branches");
        state.selected=state.branches.find(b=>b.id===requested&&serves(b,isSlv?"slv":"steel"))||null;
      }finally{clearTimeout(timer);}
    }catch(e){state.error=true;state.branches=[];state.selected=null;}
    render();
    new MutationObserver(render).observe(document.documentElement,{attributes:true,attributeFilter:["lang"]});
    return state.selected;
  }
  const api={state,focus,branchName,serves,phone:brand=>state.selected?.[brand==="slv"?"slv_whatsapp":"steel_whatsapp"]||"",ready:null};
  window.CAFE_BRANCHES=api;api.ready=init();
})();
