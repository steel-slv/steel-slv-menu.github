// Waiter registration UI. No direct writes to staff memberships, roles or password tables.
(() => {
 "use strict";
 const $=id=>document.getElementById(id);
 let client,authorize,msg,readyPromise,currentSession=null,sessionVersion=0;
 const branchOK=b=>b&&typeof b.id==="string"&&/^[a-z0-9][a-z0-9-]{0,49}$/.test(b.id)&&typeof b.name_en==="string"&&b.name_en.trim();
 const cleanName=value=>String(value||"").trim();
 function option(value,label){const o=document.createElement("option");o.value=value;o.textContent=label;return o;}
 function populate(select,branches,selected=""){
   select.replaceChildren(option("","Select branch"));
   for(const b of branches)select.append(option(b.id,b.name_en));
   if(branches.some(b=>b.id===selected))select.value=selected;
 }
 async function config(){
   if(!readyPromise)readyPromise=(async()=>{
     try{
       const enabled=await client.rpc("cafe_waiter_registration_enabled");
       if(enabled.error||enabled.data!==true)return null;
       const {data,error}=await client.from("cafe_branches").select("id,name_en").eq("enabled",true).order("sort_order");
       if(error)return null;
       const branches=(data||[]).filter(branchOK);
       return branches.length?branches:null;
     }catch{return null;}
   })();
   return readyPromise;
 }
 function showRegister(on){
   $("login").hidden=on;$("registration-form").hidden=!on;
   $("register-switch").hidden=on;
   if(!on)$("register-password").value="";
 }
 async function sessionChanged(session){
   const stamp=++sessionVersion;currentSession=session;
   $("registration-status").hidden=true;$("register-switch").hidden=true;
   $("registration-form").hidden=true;$("login").hidden=false;
   $("staff-approvals-link").hidden=true;
   if(session){
     // The owner link is cosmetic: every owner RPC also checks the allowlist.
     try{const {data,error}=await client.rpc("cafe_waiter_is_owner");if(stamp===sessionVersion&&!error&&data===true)$("staff-approvals-link").hidden=false;}catch{}
     return;
   }
   const branches=await config();if(stamp!==sessionVersion||!branches)return;
   populate($("register-branch"),branches,new URLSearchParams(location.search).get("branch")||"");
   $("register-switch").hidden=false;
 }
 async function init(c,auth,message){
   client=c;authorize=auth;msg=message;
   $("show-register").onclick=()=>{showRegister(true);msg("");$("register-name").focus();};
   $("cancel-register").onclick=()=>{showRegister(false);msg("");};
   $("registration-form").onsubmit=async e=>{
     e.preventDefault();const button=e.submitter||$("registration-form").querySelector('button[type="submit"]');button.disabled=true;
     msg("Creating your account…");
     const name=cleanName($("register-name").value),branch=$("register-branch").value,email=$("register-email").value.trim();
     try{
       const branches=await config();
       if(!branches||!branches.some(b=>b.id===branch)||name.length<2||name.length>80)throw Error("Enter a full name and select an available branch.");
       // Only Supabase Auth handles the password. Do not persist it in metadata or custom tables.
       const {data,error}=await client.auth.signUp({email,password:$("register-password").value,options:{data:{waiter_name:name,waiter_branch:branch},emailRedirectTo:new URL("counter.html",location.href).href}});
       if(error)throw error;
       $("register-password").value="";
       if(data?.session){await authorize();return;}
       showRegister(false);
       msg("Check your email for the verification link. After verifying, sign in to submit your request for owner approval.");
     }catch(error){msg(error.message||"Could not register. Please try again.",true);}
     finally{$("register-password").value="";button.disabled=false;}
   };
   $("request-access-form").onsubmit=async e=>{
     e.preventDefault();const button=e.submitter||$("request-access-form").querySelector('button[type="submit"]');button.disabled=true;
     try{
       const name=cleanName($("request-name").value),branch=$("request-branch").value;
       const {error}=await client.rpc("cafe_waiter_submit_registration",{p_name:name,p_branch:branch});
       if(error)throw error;
       await authorize();
     }catch(error){msg(error.message||"Could not submit your request.",true);}
     finally{button.disabled=false;}
   };
   $("refresh-approval").onclick=()=>authorize().catch(error=>msg(error.message,true));
 }
 async function showPending(session){
   const stamp=sessionVersion;
   const branches=await config();if(!branches||stamp!==sessionVersion||currentSession?.user?.id!==session?.user?.id)return false;
   try{
     let result=await client.rpc("cafe_waiter_my_registration");
     if(result.error)throw result.error;
     let record=result.data?.[0];
     if(!record){
       // Metadata from signup is only a registration suggestion, NEVER authorization.
       const meta=session.user.user_metadata||{},name=cleanName(meta.waiter_name),branch=meta.waiter_branch;
       if(name.length>=2&&name.length<=80&&branches.some(b=>b.id===branch)){
         const request=await client.rpc("cafe_waiter_submit_registration",{p_name:name,p_branch:branch});
         if(!request.error){result=await client.rpc("cafe_waiter_my_registration");if(result.error)throw result.error;record=result.data?.[0];}
       }
     }
     if(stamp!==sessionVersion)return true;
     $("registration-status").hidden=false;$("request-access-form").hidden=!!record;
     const title=$("registration-title"),description=$("registration-description");
     if(record){
       const selected=branches.find(b=>b.id===record.assigned_branch||b.id===record.requested_branch);
       const branch=selected?.name_en||"your requested branch";
       if(record.status==="pending"){title.textContent="Waiting for owner approval";description.textContent="Your request for "+branch+" is saved. You can check your approval status here.";}
       else if(record.status==="rejected"){title.textContent="Request not approved";description.textContent="Contact the owner if you believe this is incorrect.";}
       else if(record.status==="disabled"){title.textContent="Staff access disabled";description.textContent="Your waiter access has been removed. Contact the owner.";}
       else{title.textContent="Branch unavailable";description.textContent="Your staff account is approved, but the assigned branch is not available. Contact the owner.";}
     }else{
       title.textContent="Request staff access";description.textContent="Complete your details. The owner must approve your selected branch before you can access waiter calls.";
       const meta=session.user.user_metadata||{};$("request-name").value=cleanName(meta.waiter_name).slice(0,80);
       populate($("request-branch"),branches,meta.waiter_branch||new URLSearchParams(location.search).get("branch")||"");
     }
     msg("");return true;
   }catch(error){if(stamp===sessionVersion)msg(error.message||"Could not check approval status.",true);return true;}
 }
 window.CAFE_WAITER_SIGNUP={init,sessionChanged,showPending};
})();
