(() => {
 "use strict";
 const $=id=>document.getElementById(id),config=window.STEEL_BACKEND_CONFIG||{};
 const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
 const msg=(text,error=false)=>{$("message").textContent=text;$("message").classList.toggle("error",error);};
 let client,owner=false,branches=[],rows=[],generation=0,busy=false;
 const branchLabel=id=>branches.find(b=>b.id===id)?.name_en||id||"Not assigned";
 function render(){
   $("pending-count").textContent=rows.filter(r=>r.status==="pending").length;
   $("approved-count").textContent=rows.filter(r=>r.status==="approved").length;
   const root=$("staff-list");root.replaceChildren();$("staff-empty").hidden=!!rows.length;
   for(const r of rows){
     const card=node("article",undefined,"staff-card");card.dataset.status=r.status;
     card.append(node("span",r.status,"staff-state"),node("h3",r.display_name),node("p",r.email),node("p","Requested: "+branchLabel(r.requested_branch)),node("p","Assigned: "+branchLabel(r.assigned_branch)),node("p","Registered "+new Date(r.created_at).toLocaleString()));
     const label=node("label","Assign branch"),select=node("select",undefined,"staff-branch-select");
     const placeholder=node("option","Select an enabled branch");placeholder.value="";select.append(placeholder);
     for(const b of branches){const option=node("option",b.name_en);option.value=b.id;select.append(option);}
     const preferred=r.assigned_branch||r.requested_branch;if(branches.some(b=>b.id===preferred))select.value=preferred;
     label.append(select);card.append(label);
     const actions=node("div",undefined,"staff-actions");
     const approve=node("button",r.status==="approved"?"Save branch":r.status==="disabled"||r.status==="rejected"?"Approve access":"Approve","primary");
     approve.disabled=busy;approve.onclick=()=>review(r,"approve",select.value);actions.append(approve);
     if(r.status==="pending"||r.status==="approved"){
       const action=r.status==="pending"?"reject":"disable",button=node("button",r.status==="pending"?"Reject":"Disable access");
       button.disabled=busy;button.onclick=()=>review(r,action,null);actions.append(button);
     }
     card.append(actions);root.append(card);
   }
   $("refresh").disabled=busy;$("logout").disabled=busy;
 }
 function reset(){
   owner=false;generation++;busy=false;rows=[];branches=[];$("staff-panel").hidden=true;
   $("staff-list").replaceChildren();$("pending-count").textContent="0";$("approved-count").textContent="0";$("logout").disabled=false;
 }
 async function load(){
   if(!owner)return;
   const stamp=generation;
   const [users,locations]=await Promise.all([
     client.rpc("cafe_waiter_owner_list"),
     client.from("cafe_branches").select("id,name_en").eq("enabled",true).order("sort_order")
   ]);
   if(stamp!==generation)return;
   if(users.error){reset();msg("Owner access could not be verified: "+users.error.message,true);return;}
   if(locations.error)throw locations.error;
   rows=users.data||[];branches=locations.data||[];render();
 }
 async function review(r,action,branch){
   if(!owner||busy)return;
   if(action==="approve"&&!branches.some(b=>b.id===branch)){msg("Select an enabled branch.",true);return;}
   const detail=action==="approve"?"Approve "+r.email+" for "+branchLabel(branch)+"?":action==="reject"?"Reject "+r.email+"?":"Disable waiter access for "+r.email+"?";
   if(!confirm(detail))return;
   busy=true;render();msg("Saving…");
   try{
     const {error}=await client.rpc("cafe_waiter_owner_review",{p_user_id:r.user_id,p_action:action,p_branch:branch});
     if(error)throw error;
     await load();if(owner)msg("Staff access updated.");
   }catch(error){msg(error.message||"Could not save access.",true);}
   finally{busy=false;if(owner)render();}
 }
 async function authorize(){
   reset();const stamp=generation;
   const {data:{session},error}=await client.auth.getSession();if(error)throw error;
   if(stamp!==generation)return;
   $("login-panel").hidden=!!session;$("logout").hidden=!session;
   if(!session)return;
   const access=await client.rpc("cafe_waiter_is_owner");
   if(stamp!==generation)return;
   if(access.error){msg("Owner approval setup is not active. Ask the project owner to complete the waiter registration migration.",true);return;}
   if(access.data!==true){msg("This account is not an authorized owner.",true);return;}
   owner=true;msg("");await load();if(owner&&stamp===generation)$("staff-panel").hidden=false;
 }
 $("login").onsubmit=async e=>{e.preventDefault();const button=e.submitter;button.disabled=true;
   try{msg("Signing in…");const {error}=await client.auth.signInWithPassword({email:$("email").value.trim(),password:$("password").value});if(error)throw error;await authorize();}
   catch(error){msg(error.message,true);}finally{$("password").value="";button.disabled=false;}
 };
 $("logout").onclick=async()=>{try{const {error}=await client.auth.signOut();if(error)throw error;await authorize();msg("Signed out.");}catch(error){msg(error.message,true);}};
 $("refresh").onclick=()=>load().catch(error=>msg(error.message,true));
 async function init(){
   if(!config.url||!config.publishableKey||!window.supabase)throw Error("Supabase is not connected.");
   if(new URL(config.url).protocol!=="https:")throw Error("Use your HTTPS Supabase project URL.");
   client=window.supabase.createClient(config.url,config.publishableKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,storageKey:"steel-admin-auth"}});
   client.auth.onAuthStateChange(event=>{if(event==="SIGNED_OUT")setTimeout(()=>authorize().catch(error=>msg(error.message,true)),0);});
   await authorize();
 }
 init().catch(error=>msg(error.message,true));
})();