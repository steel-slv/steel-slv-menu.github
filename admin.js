(() => {
"use strict";
const $ = id=>document.getElementById(id);
const config=window.STEEL_BACKEND_CONFIG||{};
const msg=(text,error=false)=>{$("message").textContent=text;$("message").classList.toggle("error",error);};
const safePath=v=>window.STEEL_BACKEND_PUBLIC.safePath(v);
let client,menu=[],revision=0,catId=null,itemId=null,dirty=false,busy=false,authorized=false,brand="steel";
const menuTable=()=>window.STEEL_BACKEND_PUBLIC.menuTable(brand);
const menuLabel=()=>brand==="steel-sohar"?"Steel — Sohar":brand==="slv"?"SLV — Qurum & Soor":"Steel — Qurum & Soor";
const customerLink=()=>brand==="steel-sohar"?"index.html?branch=sohar":brand==="slv"?"slv.html?branch=qurum":"index.html?branch=qurum";
const cat=()=>menu.find(c=>c.id===catId);
const item=()=>cat()?.items.find(i=>i.id===itemId);
function mark(){dirty=true;state();}
function state(){ $("publish").disabled=!authorized||!dirty||busy;$("state").textContent=dirty?"Unpublished changes — click Publish to save them to the live menu.":"All saved • Revision "+revision; }
const make=(tag,text)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;return el;};
const slug=(value)=>String(value||"item").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,50)||"item";
const uid=(value)=>slug(value)+"-"+crypto.randomUUID().slice(0,8);
const itemPending=i=>i&&($("item-desc-en").value.trim()!==(i.description?.en||"")||$("item-desc-ar").value.trim()!==(i.description?.ar||""));
const pendingFields=()=>{const c=cat(),i=item();return (c&&($("cat-en").value.trim()!==c.en||$("cat-ar").value.trim()!==c.ar))||(i&&(itemPending(i)||$("item-en").value.trim()!==i.en||$("item-ar").value.trim()!==i.ar||Number($("item-price").value)!==i.price||$("item-image").value.trim()!==(i.image||"")||$("sample").checked!==!!i.sampleImage||$("available").checked!==(i.available!==false)));};
const maySwitch=()=>!pendingFields()||confirm("You have unapplied form edits. Discard these edits?");
function preview(path){const img=$("preview");img.hidden=!path||!safePath(path);if(!img.hidden)img.src=path;else img.removeAttribute("src");}
function fillItem(){
const i=item();$("no-item").hidden=!!i;$("item-form").hidden=!i;if(!i)return;
$("item-en").value=i.en;$("item-ar").value=i.ar;$("item-price").value=Number(i.price).toFixed(3);$("item-image").value=i.image||"";$("sample").checked=!!i.sampleImage;$("available").checked=i.available!==false;$("item-desc-en").value=i.description?.en||"";$("item-desc-ar").value=i.description?.ar||"";$("photo").value="";preview(i.image);
}
function render(){
const c=cat();$("cats").replaceChildren();$("items").replaceChildren();
for(const row of menu){const b=make("button");b.className="row-item"+(row.id===catId?" selected":"");const span=make("span",row.en);span.append(make("small",row.ar+" · "+row.items.length+" items"));b.append(span);b.onclick=()=>{if(!maySwitch())return;catId=row.id;itemId=null;render();};$("cats").append(b);}
$("category-form").hidden=!c;$("delete-category").hidden=!c;$("new-item").disabled=!c;
if(c){$("cat-en").value=c.en;$("cat-ar").value=c.ar;for(const i of c.items){const b=make("button");b.className="row-item"+(i.id===itemId?" selected":"");if(i.image&&safePath(i.image)){const img=make("img");img.src=i.image;img.alt="";b.append(img);}const span=make("span",i.en);span.append(make("small",i.ar));b.append(span,make("b",Number(i.price).toFixed(3)+" OMR"));b.onclick=()=>{if(!maySwitch())return;itemId=i.id;render();};$("items").append(b);}}
fillItem();state();
}
async function checkAccess(){
const {data:{session},error}=await client.auth.getSession();
if(error)throw error;
authorized=false;$("editor").hidden=true;$("logout").hidden=!session;$("auth").hidden=!!session;
if(!session)return;
const {data,error:rpcError}=await client.rpc("cafe_is_staff");
if(rpcError||data!==true){msg("This account is not authorized to edit the menu. Ask the project owner to grant admin access.",true);return;}
authorized=true;
await loadMenu();$("customer-link").href=customerLink();$("editor").hidden=false;
}
async function loadMenu(){
const {data,error}=await client.from(menuTable()).select("data,revision").eq("id",1).single();
if(error)throw new Error(brand==="steel-sohar"?"Sohar catalogue could not be loaded. Check the Sohar database setup or try again.":error.message);const selectedMenu=window.STEEL_BACKEND_PUBLIC.chooseMenu(data,brand);if(!selectedMenu)throw new Error("The backend menu is invalid. Check the selected catalogue setup.");
menu=selectedMenu;revision=data.revision;catId=menu[0]?.id||null;itemId=null;dirty=JSON.stringify(menu)!==JSON.stringify(window.STEEL_BACKEND_PUBLIC.normalize(data.data));render();
}
async function init(){
if(!config.url||!config.publishableKey){$("setup").hidden=false;return;}
if(!window.supabase){msg("The sign-in library could not be loaded. Check your internet connection and reload.",true);return;}
if(!/^https:\/\//.test(config.url)){msg("Your project URL must use HTTPS.",true);return;}
client=window.supabase.createClient(config.url,config.publishableKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,storageKey:"steel-admin-auth"}});
await checkAccess();
}
$("login").onsubmit=async e=>{e.preventDefault();const button=e.submitter;button.disabled=true;msg("Signing in…");try{const {error}=await client.auth.signInWithPassword({email:$("email").value.trim(),password:$("password").value});if(error)throw error;$("password").value="";msg("");await checkAccess();}catch(err){msg(err.message,true);}finally{button.disabled=false;}};
$("logout").onclick=async()=>{if((dirty||pendingFields())&&!confirm("Discard unpublished changes and sign out?"))return;try{const {error}=await client.auth.signOut();if(error)throw error;authorized=false;menu=[];dirty=false;catId=itemId=null;await checkAccess();msg("Signed out.");}catch(e){msg(e.message,true);}};
$("reload").onclick=async()=>{if((dirty||pendingFields())&&!confirm("Discard all unpublished changes and reload?"))return;try{await loadMenu();msg("Latest menu loaded.");}catch(e){msg(e.message,true);}};
$("new-category").onclick=()=>{if(!maySwitch())return;const en=prompt("New category — English name");if(!en?.trim())return;const ar=prompt("New category — Arabic name");if(!ar?.trim())return;const c={id:uid(en),en:en.trim(),ar:ar.trim(),items:[]};menu.push(c);catId=c.id;itemId=null;mark();render();};
$("category-form").onsubmit=e=>{e.preventDefault();const c=cat();if(!c)return;if(item()&&pendingFields()&&(itemPending(item())||$("item-en").value.trim()!==item().en||$("item-ar").value.trim()!==item().ar||Number($("item-price").value)!==item().price||$("item-image").value.trim()!==(item().image||"")||$("sample").checked!==!!item().sampleImage||$("available").checked!==(item().available!==false))&&!confirm("Discard unapplied product edits?"))return;c.en=$("cat-en").value.trim();c.ar=$("cat-ar").value.trim();mark();render();};
$("delete-category").onclick=()=>{const c=cat();if(!c||!confirm("Delete "+c.en+" and all its products? This takes effect after publishing."))return;menu=menu.filter(x=>x.id!==catId);catId=menu[0]?.id||null;itemId=null;mark();render();};
$("new-item").onclick=()=>{if(!cat()||!maySwitch())return;const i={id:uid("item"),en:"New item",ar:"صنف جديد",price:0,image:"",sampleImage:false};cat().items.push(i);itemId=i.id;mark();render();$("item-en").focus();$("item-en").select();};
$("item-form").onsubmit=e=>{e.preventDefault();const i=item();if(!i)return;const path=$("item-image").value.trim(),price=Number($("item-price").value);if(!safePath(path)||!Number.isFinite(price)||price<0){msg("Enter a valid price and an HTTPS image URL or local product image path.",true);return;}if(!$("item-en").value.trim()||!$("item-ar").value.trim()){msg("Both product names are required.",true);return;}const c=cat();if((c.en!==$("cat-en").value.trim()||c.ar!==$("cat-ar").value.trim())&&!confirm("Discard unapplied category edits?"))return;Object.assign(i,{en:$("item-en").value.trim(),ar:$("item-ar").value.trim(),price:Math.round(price*1000)/1000,image:path,sampleImage:$("sample").checked,available:$("available").checked,description:{en:$("item-desc-en").value.trim(),ar:$("item-desc-ar").value.trim()}});mark();render();msg("Product edits applied. Publish when ready.");};
$("delete-item").onclick=()=>{const i=item();if(!i||!confirm("Delete "+i.en+"?"))return;cat().items=cat().items.filter(x=>x.id!==itemId);itemId=null;mark();render();};
$("item-image").oninput=()=>preview($("item-image").value.trim());
$("upload").onclick=async()=>{const i=item(),f=$("photo").files[0];if(!i||!authorized||!f){msg("Select a product photo first.",true);return;}const ext={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"}[f.type];if(!ext||f.size>5*1024*1024){msg("Choose a JPG, PNG or WebP file smaller than 5 MB.",true);return;}const selectedId=i.id,selectedBrand=brand;const b=$("upload");b.disabled=true;try{const path="products/"+brand+"/"+i.id+"-"+crypto.randomUUID()+"."+ext;const bucket=client.storage.from("steel-products");const {error}=await bucket.upload(path,f,{contentType:f.type,upsert:false,cacheControl:"3600"});if(error)throw error;const url=bucket.getPublicUrl(path).data.publicUrl;if(brand===selectedBrand&&item()?.id===selectedId){$("item-image").value=url;$("sample").checked=false;preview(url);}msg("Photo uploaded. Apply the product edits, then publish.");}catch(e){msg(e.message,true);}finally{b.disabled=false;}};
$("publish").onclick=async()=>{if(!authorized||busy)return;if(pendingFields()){msg("Apply all form edits before publishing.",true);return;}if(!window.STEEL_BACKEND_PUBLIC.valid(menu)){msg("Menu must have valid unique IDs, names, prices and image paths.",true);return;}if(menu.some(c=>!c.en.trim()||!c.ar.trim()||c.items.some(i=>!i.en.trim()||!i.ar.trim()))){msg("Complete all product and category names.",true);return;}if(!confirm("Publish changes to "+menuLabel()+" only?"))return;busy=true;state();document.querySelector(".workspace").inert=true;$("reload").disabled=true;$("logout").disabled=true;$("brand-select").disabled=true;try{const {data,error}=await client.from(menuTable()).update({data:menu,revision:revision+1,updated_at:new Date().toISOString()}).eq("id",1).eq("revision",revision).select("revision").maybeSingle();if(error)throw error;if(!data)throw new Error("Publish rejected or another admin updated the menu. Reload the latest version before trying again.");revision=data.revision;dirty=false;msg("Published "+menuLabel()+". Customers at the selected branch menu see changes when they refresh.");}catch(e){msg(e.message,true);}finally{busy=false;document.querySelector(".workspace").inert=false;$("reload").disabled=false;$("logout").disabled=false;$("brand-select").disabled=false;state();}};
$("brand-select").onchange=async()=>{
 const next=$("brand-select").value,previous=brand;
 if(!["steel","steel-sohar","slv"].includes(next)){$("brand-select").value=brand;return;}
 if((dirty||pendingFields())&&!confirm("Discard unpublished changes and change branch menu?")){$("brand-select").value=brand;return;}
 $("brand-select").disabled=true;document.querySelector(".workspace").inert=true;$("publish").disabled=true;$("reload").disabled=true;$("logout").disabled=true;
 brand=next;
 try{await loadMenu();$("customer-link").href=customerLink();msg("Loaded "+menuLabel()+".");}
 catch(e){brand=previous;$("brand-select").value=brand;msg(e.message,true);}
 finally{$("brand-select").disabled=false;document.querySelector(".workspace").inert=false;$("reload").disabled=false;$("logout").disabled=false;state();}
};
window.addEventListener("beforeunload",e=>{if(authorized&&(dirty||pendingFields())){e.preventDefault();e.returnValue="";}});
init().catch(e=>msg(e.message,true));
})();
