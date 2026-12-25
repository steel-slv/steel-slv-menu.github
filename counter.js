(() => {
 "use strict";
 const $=id=>document.getElementById(id),config=window.STEEL_BACKEND_CONFIG||{};
 let client,channel,pollTimer,voiceTimer,audio,enabled=false,authorized=false,rows=[],filter="all",refreshing=false,generation=0,branch=null;
 const announced=new Map(),updating=new Set();
 const msg=(text,error=false)=>{$("message").textContent=text;$("message").classList.toggle("error",error);};
 const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;return n;};
 const brandName=b=>b==="slv"?"SLV Pizzeria":"Steel";
 function chime(){
   if(!audio||audio.state!=="running")return;
   for(let i=0;i<2;i++){const t=audio.currentTime+i*.20,osc=audio.createOscillator(),gain=audio.createGain();osc.type="sine";osc.frequency.value=i?880:660;gain.gain.setValueAtTime(.0001,t);gain.gain.exponentialRampToValueAtTime(.15,t+.03);gain.gain.exponentialRampToValueAtTime(.0001,t+.18);osc.connect(gain).connect(audio.destination);osc.start(t);osc.stop(t+.20);}
 }
 function speak(text){
   chime();
   if("speechSynthesis" in window){
     setTimeout(()=>{if(!enabled)return;const u=new SpeechSynthesisUtterance(text);u.lang="en-GB";u.rate=.92;u.volume=1;u.onerror=e=>{if(!["interrupted","canceled"].includes(e.error))msg("Voice unavailable. Check your browser audio settings.",true);};window.speechSynthesis.speak(u);},430);
   }
 }
 async function enable(){
   if(enabled){enabled=false;if("speechSynthesis" in window)window.speechSynthesis.cancel();$("enable-audio").textContent="Enable bell & voice";$("test-audio").disabled=true;return;}
   try{const C=window.AudioContext||window.webkitAudioContext;if(C){audio=audio||new C();await audio.resume();}
     if(!audio&&!("speechSynthesis" in window))throw Error("Audio is unavailable in this browser.");
     enabled=true;$("enable-audio").textContent="Mute alerts";$("test-audio").disabled=false;speak("Waiter counter audio enabled.");
   }catch(e){msg(e.message,true);}
 }
 function announce(){
   if(!authorized||!enabled||refreshing)return;
   const now=Date.now();
   // One announcement at a time; don't build a large voice queue.
   if("speechSynthesis" in window&&(window.speechSynthesis.speaking||window.speechSynthesis.pending))return;
   const active=rows.find(r=>r.status==="pending"&&(!announced.has(r.id)||now-announced.get(r.id)>=45000));
   if(!active)return;
   announced.set(active.id,now);speak(branch.name_en+" branch. "+brandName(active.brand)+". Waiter requested at table number "+active.table_number+".");
 }
 async function setStatus(row,state){
   if(!authorized||updating.has(row.id))return;
   updating.add(row.id);render();
   try{const {data,error}=await client.rpc("cafe_set_waiter_status_at_branch",{p_branch:branch.id,p_id:row.id,p_status:state});if(error)throw error;if(data!==true)throw Error("Request already changed by another staff member.");await load();}
   catch(e){msg(e.message,true);}
   finally{updating.delete(row.id);render();}
 }
 function render(){
   $("waiting-count").textContent=rows.filter(r=>r.status==="pending").length;
   $("accepted-count").textContent=rows.filter(r=>r.status==="accepted").length;
   const visible=rows.filter(r=>filter==="all"||r.brand===filter);
   $("requests").replaceChildren();
   $("empty").hidden=visible.length>0;
   for(const r of visible){
     const card=el("article",undefined,"request "+r.status),top=el("div",undefined,"request-top");
     top.append(el("span",brandName(r.brand)),el("span",r.status==="pending"?"Waiting":"Accepted","pill"));
     const title=el("strong","Table "+String(r.table_number).padStart(2,"0"),"table-label");
     const detail=el("p","Called at "+new Date(r.created_at).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"}));
     const actions=el("div",undefined,"request-actions");
     if(r.status==="pending"){const a=el("button","Accept","primary");a.disabled=updating.has(r.id);a.onclick=()=>setStatus(r,"accepted");actions.append(a);}
     const done=el("button","Mark completed",r.status==="accepted"?"primary":"");done.disabled=updating.has(r.id);done.onclick=()=>setStatus(r,"completed");actions.append(done);
     card.append(top,title,detail,actions);$("requests").append(card);
   }
 }
 async function load(){
   if(!authorized||refreshing)return;
   refreshing=true;const stamp=generation;
   try{
     const {data,error}=await client.from("cafe_waiter_calls").select("id,branch_id,brand,table_number,status,created_at").eq("branch_id",branch.id).in("status",["pending","accepted"]).order("created_at");
     if(stamp!==generation)return;if(error)throw error;rows=(data||[]).filter(r=>r.branch_id===branch.id);
     const activeIds=new Set(rows.filter(r=>r.status==="pending").map(r=>r.id));for(const id of announced.keys())if(!activeIds.has(id))announced.delete(id);
     render();$("connection").textContent="Connected · Updated "+new Date().toLocaleTimeString();
   }catch(e){if(stamp===generation){$("connection").textContent="Connection interrupted · retrying";msg(e.message,true);}}
   finally{if(stamp===generation){refreshing=false;announce();}}
 }
 function stop(){
   authorized=false;generation++;refreshing=false;clearInterval(pollTimer);clearInterval(voiceTimer);
   if(channel){client.removeChannel(channel);channel=null;}
   rows=[];announced.clear();updating.clear();enabled=false;branch=null;$("branch-panel").hidden=true;
   if("speechSynthesis" in window)window.speechSynthesis.cancel();$("enable-audio").textContent="Enable bell & voice";$("test-audio").disabled=true;$("dashboard").hidden=true;
 }
 async function authorize(){
   stop();
   const {data:{session},error}=await client.auth.getSession();if(error)throw error;
   $("login-panel").hidden=!!session;$("logout").hidden=!session;
   window.CAFE_WAITER_SIGNUP?.sessionChanged(session);
   if(!session)return;
   const access=await client.rpc("cafe_counter_branches");if(access.error){msg("Branch access is not configured. Complete the branch database migration and reload.",true);return;}
   const permitted=(access.data||[]).filter(x=>x&&typeof x.id==="string"&&/^[a-z0-9][a-z0-9-]{0,49}$/.test(x.id)&&typeof x.name_en==="string");
   if(!permitted.length){
     const handled=await window.CAFE_WAITER_SIGNUP?.showPending(session);
     if(!handled)msg("This account has no assigned waiter branch. Ask the owner to grant branch access.",true);
     return;
   }
   const requested=new URLSearchParams(location.search).get("branch");
   const picker=$("counter-branch-options");picker.replaceChildren();
   for(const b of permitted){
     const a=el("a",b.name_en,"counter-branch-option");const q=new URLSearchParams({branch:b.id});a.href="counter.html?"+q.toString();picker.append(a);
   }
   $("branch-panel").hidden=false;
   if(requested)branch=permitted.find(b=>b.id===requested)||null;
   else if(permitted.length===1){branch=permitted[0];const u=new URL(location.href);u.searchParams.set("branch",branch.id);history.replaceState(null,"",u);}
   if(!branch){msg(requested?"This account is not authorized for the requested branch. Choose an assigned branch.":"Choose the branch for this counter.",!!requested);return;}
   $("counter-branch-title").textContent=branch.name_en+" · Waiter counter";
   for(const a of picker.querySelectorAll("a"))if(new URL(a.href).searchParams.get("branch")===branch.id){a.classList.add("is-active");a.setAttribute("aria-current","page");}
   msg("");authorized=true;$("dashboard").hidden=false;
   // RLS limits rows by staff membership; additionally scope fetches and live events to the selected branch.
   channel=client.channel("cafe-waiter-"+branch.id);
   for(const event of ["INSERT","UPDATE"])channel=channel.on("postgres_changes",{event,schema:"public",table:"cafe_waiter_calls",filter:"branch_id=eq."+branch.id},()=>load());
   channel=channel.subscribe(status=>{if(status==="SUBSCRIBED")load();});
   await load();pollTimer=setInterval(load,6000);voiceTimer=setInterval(announce,2000);
 }
 $("login").onsubmit=async e=>{e.preventDefault();e.submitter.disabled=true;try{const {error}=await client.auth.signInWithPassword({email:$("email").value.trim(),password:$("password").value});if(error)throw error;$("password").value="";msg("");await authorize();}catch(e){msg(e.message,true);}finally{e.submitter.disabled=false;}};
 $("logout").onclick=async()=>{try{const {error}=await client.auth.signOut();if(error)throw error;await authorize();msg("Signed out.");}catch(e){msg(e.message,true);}};
 $("enable-audio").onclick=enable;$("test-audio").onclick=()=>{if(enabled&&branch)speak("Test bell. "+branch.name_en+" branch. Waiter requested at table number five.");};$("refresh").onclick=load;
 document.querySelectorAll("[data-filter]").forEach(b=>b.onclick=()=>{filter=b.dataset.filter;document.querySelectorAll("[data-filter]").forEach(x=>x.setAttribute("aria-pressed",String(x===b)));render();});
 async function init(){
   if(!config.url||!config.publishableKey){$("setup").hidden=false;return;}
   if(!window.supabase)throw Error("Could not load Supabase. Check your internet connection.");
   if(new URL(config.url).protocol!=="https:")throw Error("Use your HTTPS Supabase project URL.");
   client=window.supabase.createClient(config.url,config.publishableKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,storageKey:"steel-admin-auth"}});
   window.CAFE_WAITER_SIGNUP?.init(client,authorize,msg);
   await authorize();
   client.auth.onAuthStateChange((event)=>{if(event==="SIGNED_OUT"&&authorized)setTimeout(()=>authorize().catch(e=>msg(e.message,true)),0);});
 }
 init().catch(e=>msg(e.message,true));
})();
