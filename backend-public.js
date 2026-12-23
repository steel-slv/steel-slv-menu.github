// Public read-only menu loader, with branch-specific catalogue tables and local backups.
(() => {
 "use strict";
 const config=window.STEEL_BACKEND_CONFIG||{};
 function safePath(value){
   if(!value)return true;
   if(typeof value!=="string")return false;
   if(/^https:\/\//i.test(value)){try{return new URL(value).protocol==="https:";}catch{return false;}}
   if(!/^(?:assets|Pictures|Pictures1)\//.test(value)||/[\\?#\u0000-\u001f]/.test(value))return false;
   try{
     const parts=decodeURIComponent(value).split("/");
     return parts.every(p=>p&&p!=="."&&p!=="..") && /[^/]+\.(webp|png|jpe?g|avif)$/i.test(parts.at(-1)) && !parts.at(-1).startsWith(".");
   }catch{return false;}
 }
 function normalize(menu){return Array.isArray(menu)?menu.map(c=>({...c,items:Array.isArray(c.items)?c.items.map(i=>({...i,image:/^(?:assets|Pictures|Pictures1)\/(?:.*\/)?(?:\.[a-z0-9]+)?$/i.test(i.image||"")?"":(i.image||"")})):c.items})):menu;}
 function valid(menu){
   if(!Array.isArray(menu))return false;
   const ids=new Set(),cats=new Set();
   for(const c of menu){
     if(!c||typeof c.id!=="string"||!/^[a-z0-9-]+$/.test(c.id)||cats.has(c.id)||typeof c.en!=="string"||typeof c.ar!=="string"||!c.en.trim()||!c.ar.trim()||!Array.isArray(c.items))return false;
     cats.add(c.id);
     for(const i of c.items){
       if(!i||typeof i.id!=="string"||!/^[a-z0-9-]+$/.test(i.id)||ids.has(i.id)||typeof i.en!=="string"||typeof i.ar!=="string"||!i.en.trim()||!i.ar.trim()||typeof i.price!=="number"||!Number.isFinite(i.price)||i.price<0||!safePath(i.image))return false;
       ids.add(i.id);
     }
   }
   return true;
 }
 // Revision 1 is the original seed. Use the current repository menu until staff publish.
 const legacyMissing=new Set(["assets/Steel_Frappe.jpeg","assets/Affogato.jpeg","assets/cream espresso.jpeg","assets/Spanish_Latte.jpeg","assets/americano.jpeg","assets/coffee latte.jpeg","assets/Flat White.jpg","assets/piccolo+ cotado.jpeg","assets/cappiccino.jpeg","assets/Espresso.jpeg","assets/ice latte.jpeg","assets/caramel latte.jpeg","assets/white mocha latte.jpeg","assets/matcha.jpeg","assets/dream matcha.jpeg","assets/matcha cloud.jpeg","assets/coconut espresso.jpeg","assets/v60.jpeg","assets/chemex.jpeg","assets/hot choclate.jpeg","assets/hibiscus.jpeg","assets/peach ice tea.jpeg","assets/passion ice tea.jpeg","assets/ferry berry ice tea.jpeg","assets/Passion flower.jpeg","assets/mango pineapple lemonde.png","assets/brazillian lemon mint.jpeg","assets/orange juice.jpeg","assets/caramelt.jpeg","assets/pista crunch.jpeg","assets/tripple choclate cheese cake.jpeg","assets/San_Sebastian.jpeg","assets/3products/opera-tiramisu.webp","assets/MALVA PUDDING.png","assets/CHOCLATE MOUSSE.jpeg","assets/acai.jpeg","assets/acai smoothie.jpeg"]);
 // Correct known outdated repository image paths without changing product details.
 const photoPathRepairs=new Map([["Pictures1/Spanish Latte.jpg","Pictures1/spanish latte.jpg"],["Pictures1/CHOCLATE MOUSSE.jpeg","Pictures1/choclate mousse.jpeg"],["Pictures/acai.jpeg","Pictures1/acai.jpeg"],["Pictures1/products/banana-peanut-butter-cake.webp","assets/products/banana-peanut-butter-cake.webp"],["Pictures1/products/coconut-cake.webp","assets/products/coconut-cake.webp"],["Pictures1/products/nutella-sea-salt.webp","assets/products/nutella-sea-salt.webp"],["Pictures1/products/chocolate-truffle.webp","assets/products/chocolate-truffle.webp"],["Pictures1/products/sparkling-water.webp","assets/products/sparkling-water.webp"],["Pictures1/products/steel-water.webp","assets/products/steel-water.webp"]]);
 function catalogKey(brand,branchId){return brand==="slv"?"slv":branchId==="sohar"?"steel-sohar":"steel";}
 function menuTable(key){return key==="steel-sohar"?"steel_sohar_menu":key==="slv"?"slv_menu":"steel_menu";}
 function localMenu(key){return normalize(key==="steel-sohar"?window.STEEL_SOHAR_MENU:key==="slv"?window.SLV_MENU:window.STEEL_MENU);}
 function chooseMenu(row,brand){
   const local=localMenu(brand);
   if(brand!=="steel-sohar"&&Number(row?.revision)===1&&valid(local))return local;
   const remote=normalize(row?.data);
   if(!valid(remote))return null;
   if(!valid(local))return remote;
   const localItems=new Map(local.flatMap(c=>c.items.map(i=>[i.id,i])));
   return remote.map(c=>({...c,items:c.items.map(i=>{
     const current=localItems.get(i.id);
     const correctedPath=photoPathRepairs.get(i.image);
     if(correctedPath)return {...i,image:correctedPath};
     return legacyMissing.has(i.image)&&current?.image?{...i,image:current.image}:i;
   })}));
 }
 async function load(brand="steel"){
   if(!config.url||!config.publishableKey)return null;
   try{
     const endpoint=new URL("/rest/v1/"+menuTable(brand),config.url);
     if(endpoint.protocol!=="https:")return null;
     endpoint.search="id=eq.1&select=data,revision";
     const headers={apikey:config.publishableKey,Accept:"application/json"};
     if(config.publishableKey.startsWith("eyJ"))headers.Authorization="Bearer "+config.publishableKey;
     const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),5000);
     try{
       const response=await fetch(endpoint.toString(),{headers,cache:"no-store",signal:controller.signal});
       if(!response.ok)throw new Error("Menu request failed");
       const menu=chooseMenu((await response.json())?.[0],brand);
       if(!valid(menu))throw new Error("Menu format invalid");
       return menu;
     }finally{clearTimeout(timeout);}
   }catch(e){console.warn("Using local menu backup:",e.message);return null;}
 }
 window.STEEL_BACKEND_PUBLIC={load,valid,safePath,normalize,chooseMenu,catalogKey,menuTable,localMenu};
})();
