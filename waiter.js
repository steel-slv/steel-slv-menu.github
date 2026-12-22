// Customer-side call bell. A confirmed database response is required before showing success.
(async () => {
 "use strict";
 const $=id=>document.getElementById(id),button=$("call-waiter"),status=$("waiter-status");
 if(!button||!status)return;
 const config=window.STEEL_BACKEND_CONFIG||{},brand=document.body.dataset.brand==="slv"?"slv":"steel";
 const branch=await (window.CAFE_BRANCHES?.ready||Promise.resolve(null));
 const copy={
 en:{choose:"Select a branch before calling a waiter.",button:"Call waiter",hint:"Enter your table number to request service.",table:"Select Table order and enter a table number from 1 to 100.",sending:"Sending your request…",sent:"Waiter requested for table ",already:"A waiter request is already active for table ",cooldown:"Please wait before calling again.",error:"Could not send the request. Please ask a staff member directly.",unavailable:"Waiter calling is not connected. Please ask staff directly."},
 ar:{choose:"اختر الفرع قبل استدعاء النادل.",button:"اطلب النادل",hint:"أدخل رقم الطاولة لطلب الخدمة.",table:"اختر طلب الطاولة وأدخل رقمًا من 1 إلى 100.",sending:"جارٍ إرسال طلبك…",sent:"تم طلب النادل للطاولة ",already:"يوجد طلب نشط للطاولة ",cooldown:"يرجى الانتظار قبل إعادة الطلب.",error:"تعذر إرسال الطلب. يرجى التواصل مع الموظفين مباشرة.",unavailable:"خدمة نداء النادل غير متصلة. يرجى التواصل مع الموظفين."}};
 let message=[branch?"hint":"choose",""],busy=false,waitUntil=0;
 const lang=()=>document.documentElement.lang==="ar"?"ar":"en";
 function show(key,state="",suffix=""){message=[key,suffix];status.dataset.state=state;render();}
 function render(){const t=copy[lang()];$("call-waiter-label").textContent=t.button;status.textContent=(branch?window.CAFE_BRANCHES.branchName(branch)+ " · ":"")+t[message[0]]+message[1];button.disabled=!branch||busy||Date.now()<waitUntil;}
 new MutationObserver(render).observe(document.documentElement,{attributes:true,attributeFilter:["lang"]});
 const reset=()=>{if(!busy)show(branch?"hint":"choose");};
 $("front-location").addEventListener("input",reset);
 $("front-car").addEventListener("change",reset);$("front-table").addEventListener("change",reset);
 button.addEventListener("click",async()=>{
   if(busy||Date.now()<waitUntil)return;
   if(!branch){show("choose","error");window.CAFE_BRANCHES?.focus();return;}
   const value=$("front-location").value.trim().replace(/[٠-٩]/g,x=>"٠١٢٣٤٥٦٧٨٩".indexOf(x)).replace(/[۰-۹]/g,x=>"۰۱۲۳۴۵۶۷۸۹".indexOf(x));
   if(!$("front-table").checked||!/^\d{1,3}$/.test(value)||Number(value)<1||Number(value)>100){show("table","error");$("front-location").focus();return;}
   if(!config.url||!config.publishableKey){show("unavailable","error");return;}
   const table=Number(value);
   busy=true;show("sending");
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
   try{
     const url=new URL("/rest/v1/rpc/cafe_call_waiter_at_branch",config.url);
     if(url.protocol!=="https:")throw Error("Invalid project URL");
     const headers={apikey:config.publishableKey,"Content-Type":"application/json",Accept:"application/json"};
     if(config.publishableKey.startsWith("eyJ"))headers.Authorization="Bearer "+config.publishableKey;
     const res=await fetch(url,{method:"POST",headers,body:JSON.stringify({p_branch:branch.id,p_brand:brand,p_table:table}),signal:controller.signal});
     if(!res.ok)throw Error("Request failed");
     const result=await res.json();
     if(result==="sent"||result==="already"){show(result,"success",String(table)+".");waitUntil=Date.now()+30000;setTimeout(render,30100);}
     else if(result==="cooldown"){show("cooldown");waitUntil=Date.now()+15000;setTimeout(render,15100);}
     else throw Error("Unconfirmed");
   }catch(e){show("error","error");}
   finally{clearTimeout(timer);busy=false;render();}
 });
 render();
})();
