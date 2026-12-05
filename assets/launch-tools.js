(function(){
"use strict";
const $=id=>document.getElementById(id),ar=()=>document.documentElement.dir==="rtl",tr=(a,b)=>ar()?a:b;
function n(tag,text,cls){const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e;}
function button(text,fn,primary=false){const b=n("button",text,"btn "+(primary?"btn--primary":"btn--ghost"));b.type="button";b.onclick=fn;return b;}
function field(label,type,max,rows){const l=n("label",label),e=n(rows?"textarea":"input",null,"input");if(!rows)e.type=type;else e.rows=rows;e.maxLength=max;e.required=true;l.append(e);return {label:l,input:e};}
let opened=false;
function dialog(title){if(opened)return null;opened=true;const d=n("dialog",null,"agent-dialog launch-dialog");d.append(n("h2",title));d.addEventListener("close",()=>{opened=false;d.remove();});document.body.append(d);d.showModal();return d;}
function support(){
 const d=dialog(tr("الدعم الفني","Technical support"));if(!d)return;
 const f=n("form"),name=field(tr("الاسم","Name"),"text",80),email=field(tr("البريد الإلكتروني للرد","Reply email"),"email",254),subject=field(tr("عنوان المشكلة","Subject"),"text",120),message=field(tr("اشرح المشكلة","Describe the issue"),"text",4000,5),status=n("p");status.setAttribute("role","status");
 const submit=n("button",tr("إرسال","Send"),"btn btn--primary");submit.type="submit";
 f.append(name.label,email.label,subject.label,message.label,n("p",tr("رسالتك وبريدك هيظهروا لصاحب الموقع فقط. متكتبش كلمات مرور أو بيانات مرضى.","Only the site owner can view your ticket. Do not include passwords or patient information.")),submit,status);
 f.onsubmit=async e=>{e.preventDefault();if(submit.disabled)return;submit.disabled=true;status.textContent=tr("جارٍ الإرسال…","Sending…");
 try{const r=await Server.cloud("/api/support","POST",{name:name.input.value,email:email.input.value,subject:subject.input.value,message:message.input.value});
 if(!r.ok){status.textContent=tr("تعذر إرسال الشكوى. حاول مرة أخرى لاحقًا.","Could not submit. Try again later.");return;}
 status.textContent=(r.data.emailAccepted?tr("تم إرسال الشكوى بنجاح.","Ticket sent successfully."):tr("تم تسجيل الشكوى في صندوق الدعم بنجاح.","Ticket saved in the support inbox."))+" "+tr("رقم المتابعة: ","Reference: ")+r.data.id.slice(0,12);f.reset();
 }finally{submit.disabled=false;}};
 d.append(f,button(tr("إغلاق","Close"),()=>d.close()));
}
function image(){
 const d=dialog(tr("إنشاء صورة","Create image"));if(!d)return;
 const f=n("form"),prompt=field(tr("اوصف الصورة اللي محتاجها","Describe your image"),"text",1500,4),status=n("p"),out=n("div"),submit=n("button",tr("إنشاء","Generate"),"btn btn--primary");
 status.setAttribute("role","status");submit.type="submit";f.append(prompt.label,n("p",tr("الصور التعليمية المولدة قد تحتوي على أخطاء. لا تستخدمها للتشخيص. التوليد له حصة مستقلة.","Generated educational images may be inaccurate. Do not use for diagnosis. Images have a separate limit.")),submit,status,out);
 f.onsubmit=async e=>{e.preventDefault();if(submit.disabled)return;submit.disabled=true;out.replaceChildren();status.textContent=tr("جارٍ إنشاء الصورة…","Generating image…");
 try{
 const r=await Server.cloud("/api/images","POST",{prompt:prompt.input.value});
 if(!r.ok){status.textContent=tr("التوليد غير متاح حاليًا.","Image generation unavailable.")+(r.retryAt?" "+tr("حاول بعد: ","Try after: ")+new Date(r.retryAt*1000).toLocaleString():"");return;}
 const data=r.data;if(typeof data.image!=="string"||!/^data:image\/(?:jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(data.image)){status.textContent=tr("تعذر عرض الصورة.","Invalid image result.");return;}
 const img=n("img",null,"agent-shot");img.src=data.image;img.alt=prompt.input.value;
 const link=n("a",tr("حفظ الصورة","Save image"),"btn btn--ghost");link.href=data.image;link.download="verity-image."+ (data.image.startsWith("data:image/png")?"png":"jpg");
 out.append(img,link);status.textContent=tr("تم إنشاء الصورة. احفظها قبل إغلاق النافذة.","Image created. Save it before closing.");if(Server.getUsage)Server.getUsage();
 }finally{submit.disabled=false;}};
 d.append(f,button(tr("إغلاق","Close"),()=>d.close()));
}
const supportBtn=$("supportBtn"),imageBtn=$("createImageBtn");
if(supportBtn)supportBtn.addEventListener("click",support);if(imageBtn)imageBtn.addEventListener("click",image);
function update(){const caps=window.Server?.capabilities?.();const media=$("mediaStudioLink");if(media){media.hidden=!caps?.authenticated;media.textContent=tr("استوديو الفيديو والصور","Media Studio");}const local=$("localAiLink");if(local){local.hidden=!caps?.localAI;local.textContent=tr("المساعد المحلي (بدون حصة API)","Local AI (no API quota)");}if(supportBtn){supportBtn.hidden=!caps?.support;supportBtn.textContent=tr("إرسال شكوى للدعم الفني","Contact technical support");}if(imageBtn){imageBtn.hidden=!caps?.images;imageBtn.textContent=tr("إنشاء صورة","Create image");}}
update();window.addEventListener("verity-usage",update);window.addEventListener("verity-capabilities",update);new MutationObserver(update).observe(document.documentElement,{attributes:true,attributeFilter:["dir"]});
})();
