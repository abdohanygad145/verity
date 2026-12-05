(function(){
"use strict";
var form=document.getElementById("emailForm"),email=document.getElementById("email"),password=document.getElementById("password"),status=document.getElementById("authStatus"),key=null,locked=false;
function say(text){status.textContent=text;}
function busy(v){locked=v;form.querySelectorAll("button").forEach(b=>b.disabled=v);}
async function api(action,data){
 const r=await fetch("https://identitytoolkit.googleapis.com/v1/accounts:"+action+"?key="+encodeURIComponent(key),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data),credentials:"omit",cache:"no-store",redirect:"error"});
 const j=await r.json();if(!r.ok){const e=Error("auth");e.code=j.error?.message||"";throw e;}return j;
}
async function exchange(idToken){
 const r=await fetch("/api/auth/exchange",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({idToken}),credentials:"same-origin",cache:"no-store",redirect:"error"});
 if(!r.ok){let code="session";try{const j=await r.json();if(j&&j.error)code=j.error;}catch(_){}const e=Error("session");e.code=code;throw e;}
 location.replace("/index.html");
}
function validEmail(){return email.reportValidity();}
async function perform(action){
 if(locked||!key||!validEmail())return;
 if(action!=="reset"&&!password.reportValidity())return;
 if(action==="create"&&password.value.length<12)return say("اختر كلمة مرور قوية من 12 حرفًا على الأقل.");
 busy(true);
 try{
  if(action==="reset"){
   try{await api("sendOobCode",{requestType:"PASSWORD_RESET",email:email.value.trim()});}catch(e){if(!/EMAIL_NOT_FOUND/.test(e.code||""))throw e;}
   say("لو الحساب موجود، هيوصلك رابط استعادة كلمة المرور.");return;
  }
  const j=await api(action==="create"?"signUp":"signInWithPassword",{email:email.value.trim(),password:password.value,returnSecureToken:true});
  const lookup=await api("lookup",{idToken:j.idToken});
  if(!lookup.users?.[0]?.emailVerified){
   await api("sendOobCode",{requestType:"VERIFY_EMAIL",idToken:j.idToken});say("بعتنالك رسالة تحقق. افتح الرابط في بريدك، وبعدها سجّل الدخول من جديد.");return;
  }
  await exchange(j.idToken);
 }catch(e){say(e.code==="account_blocked"?"هذا الحساب موقوف حالياً. تواصل مع الدعم الفني.":/TOO_MANY|QUOTA|LIMIT/.test(e.code||"")?"طلبات التسجيل كثيرة حاليًا. جرّب لاحقًا.":"تعذر تسجيل الدخول أو إرسال رسالة التحقق. راجع البيانات أو جرّب لاحقًا.");}
 finally{password.value="";busy(false);}
}
form.addEventListener("submit",e=>{e.preventDefault();perform("signin");});
document.getElementById("createAccount").addEventListener("click",()=>perform("create"));
document.getElementById("resetPassword").addEventListener("click",()=>perform("reset"));
fetch("/api/auth/config",{cache:"no-store",credentials:"same-origin"}).then(r=>{if(!r.ok)throw Error("config");return r.json();}).then(c=>{
 document.getElementById("googleLogin").hidden=!c.google;
 if(c.email&&typeof c.apiKey==="string"){key=c.apiKey;form.hidden=false;}
 say(c.google||key?"اختر طريقة تسجيل الدخول.":"خدمة تسجيل الدخول غير مفعلة بعد.");
}).catch(()=>say("خدمة تسجيل الدخول غير متاحة حاليًا."));
})();
