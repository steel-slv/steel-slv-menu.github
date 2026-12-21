// Public read-only menu loader, with per-brand database tables and local backups.
(() => {
 "use strict";
 const config=window.STEEL_BACKEND_CONFIG||{};
 function safePath(value){
   if(!value)return true;
   if(typeof value!=="string")return false;
   if(/^https:\/\//i.test(value)){try{return new URL(value).protocol==="https:";}catch{return false;}}
   if(!value.startsWith("assets/")||/[\\?#\u0000-\u001f]/.test(value))return false;
   try{
     const parts=decodeURIComponent(value).split("/");
     return parts.every(p=>p&&p!=="."&&p!=="..") && /[^/]+\.(webp|png|jpe?g|avif)$/i.test(parts.at(-1)) && !parts.at(-1).startsWith(".");
   }catch{return false;}
 }
 function normalize(menu){return Array.isArray(menu)?menu.map(c=>({...c,items:Array.isArray(c.items)?c.items.map(i=>({...i,image:["assets/","assets/.webp","assets/products/.webp"].includes(i.image)?"":(i.image||"")})):c.items})):menu;}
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
 async function load(brand="steel"){
   if(!config.url||!config.publishableKey)return null;
   try{
     const endpoint=new URL("/rest/v1/"+(brand==="slv"?"slv_menu":"steel_menu"),config.url);
     if(endpoint.protocol!=="https:")return null;
     endpoint.search="id=eq.1&select=data";
     const headers={apikey:config.publishableKey,Accept:"application/json"};
     if(config.publishableKey.startsWith("eyJ"))headers.Authorization="Bearer "+config.publishableKey;
     const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),5000);
     try{
       const response=await fetch(endpoint.toString(),{headers,cache:"no-store",signal:controller.signal});
       if(!response.ok)throw new Error("Menu request failed");
       const menu=normalize((await response.json())?.[0]?.data);
       if(!valid(menu))throw new Error("Menu format invalid");
       return menu;
     }finally{clearTimeout(timeout);}
   }catch(e){console.warn("Using local menu backup:",e.message);return null;}
 }
 window.STEEL_BACKEND_PUBLIC={load,valid,safePath,normalize};
})();
