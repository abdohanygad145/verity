(function(){
"use strict";
const $=id=>document.getElementById(id),ar=()=>document.documentElement.dir==="rtl",tr=(a,b)=>ar()?a:b;
let mod=null,pending=false;
const caps=()=>window.Server?.capabilities?.(),enabled=()=>!!(caps()?.authenticated&&caps()?.localAI&&navigator.gpu);
function ready(){return !!(enabled()&&mod?.ready());}
window.VerityHybrid={ready,answer:req=>mod.answer(req),release:()=>mod?.release()};
function paint(){const b=$("hybridSetup");if(b){b.hidden=!caps()?.localAI;b.disabled=pending;b.textContent=ready()?tr("الموديل المحلي جاهز · إدارة","Local model ready · Manage"):tr("تجهيز المساعد المحلي","Prepare local AI");}}
function show(){
 if(!enabled()){alert(tr("الموديل المحلي غير متاح على هذا الجهاز أو السيرفر.","Local AI is unavailable on this device or server."));return;}
 if($("hybridDialog"))return;
 const d=document.createElement("dialog");d.id="hybridDialog";d.className="agent-dialog launch-dialog";
 const add=(tag,text)=>{const e=document.createElement(tag);e.textContent=text;d.append(e);return e;};
 add("h2",tr("تجهيز المساعد المحلي","Prepare local AI"));add("p",tr("بعد التجهيز، Auto يختار المحرك تلقائيًا في نفس الشات. التشغيل المحلي يحتاج تنزيل عدة جيجابايت وقد يستخدم البطارية والذاكرة. الاستعلامات العامة تُرسل لخدمات البحث؛ الأسئلة المعقدة أو غير المدعومة تُرسل للسحابة. لا تدخل بيانات خاصة أو معلومات مرضى.","After setup, Auto selects the engine in this chat. Local setup may download multiple GB and use battery and memory. Public search queries go to search services; complex or unsupported requests go to cloud AI. Do not enter private or patient information."));
 const select=add("select","");select.setAttribute("aria-label",tr("الموديل المحلي","Local model"));
 for(const [id,label] of [["Qwen3-1.7B-q4f16_1-MLC","Qwen3 1.7B"],["Qwen3-4B-q4f16_1-MLC","Qwen3 4B"],["Qwen3-8B-q4f16_1-MLC","Qwen3 8B"]]){const o=document.createElement("option");o.value=id;o.textContent=label;select.append(o);}
 const ram=navigator.deviceMemory;select.selectedIndex=ram>=8?1:0;
 add("p",tr("الاختيار المبدئي محافظ؛ الذاكرة وحدها لا تكفي لضمان التوافق.","Conservative suggestion; RAM alone cannot establish compatibility."));
 const note=add("p",ready()?tr("الموديل جاهز في هذه الصفحة.","Model ready in this page."):"");note.setAttribute("role","status");
 const go=add("button",tr("موافق، جهّز الموديل","Agree and prepare"));go.type="button";go.className="btn btn--primary";
 const off=add("button",tr("تحرير ذاكرة الموديل","Release local model"));off.type="button";off.className="btn btn--ghost";
 const close=add("button",tr("إغلاق","Close"));close.type="button";close.className="btn btn--ghost";
 go.onclick=async()=>{if(pending||$("input")?.getAttribute("aria-busy")==="true")return;pending=true;go.disabled=true;select.disabled=true;off.disabled=true;close.disabled=true;paint();note.textContent=tr("جارٍ التجهيز…","Preparing…");try{mod=await import("./local/hybrid.js");await mod.prepare(select.value,r=>{note.textContent=String(r.text||"Loading…").slice(0,200);});note.textContent=tr("جاهز. Auto يستخدمه تلقائيًا للأسئلة المناسبة.","Ready. Auto uses it for eligible requests.");}catch(_){note.textContent=tr("تعذر التشغيل. جرّب نسخة أخف؛ الشات السحابي يظل متاحًا.","Setup failed. Try a smaller model; cloud chat remains available.");}finally{pending=false;go.disabled=false;off.disabled=false;close.disabled=false;select.disabled=false;paint();}};
 off.onclick=()=>{if($("input")?.getAttribute("aria-busy")==="true")return;mod?.release();note.textContent=tr("تم تحرير الذاكرة؛ قد تبقى الأوزان في الكاش.","Memory released; weights may remain cached.");paint();};
 close.onclick=()=>d.close();d.addEventListener("cancel",e=>{if(pending)e.preventDefault();});d.addEventListener("close",()=>d.remove());document.body.append(d);d.showModal();
}
$("hybridSetup")?.addEventListener("click",show);
window.addEventListener("verity-capabilities",paint);window.addEventListener("verity-local-state",paint);new MutationObserver(paint).observe(document.documentElement,{attributes:true,attributeFilter:["dir"]});paint();
})();