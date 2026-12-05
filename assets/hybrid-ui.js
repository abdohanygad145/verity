(function(){
"use strict";
const $=id=>document.getElementById(id),ar=()=>document.documentElement.dir==="rtl",tr=(a,b)=>ar()?a:b;
let mod=null,pending=false;
const caps=()=>window.Server?.capabilities?.(),enabled=()=>!!(caps()?.authenticated&&caps()?.localAI&&navigator.gpu);
function ready(){return !!(enabled()&&mod?.ready());}
window.VerityHybrid={ready,answer:req=>mod.answer(req),release:()=>mod?.release()};
function paint(){const settings=$("evidenceSettings"),M=window.VerityEvidenceMemory;if(settings){settings.hidden=!caps()?.localAI;if($("evidenceRemember"))$("evidenceRemember").checked=!!M?.enabled();}const b=$("hybridSetup");if(b){b.hidden=!caps()?.localAI;b.disabled=pending;b.textContent=ready()?tr("تحسين أداء الجهاز · جاهز","Device optimization · Ready"):tr("تحسين أداء الجهاز","Device optimization");}}
function show(){
 if(!enabled()){alert(tr("الموديل المحلي غير متاح على هذا الجهاز أو السيرفر.","Local AI is unavailable on this device or server."));return;}
 if($("hybridDialog"))return;
 const d=document.createElement("dialog");d.id="hybridDialog";d.className="agent-dialog launch-dialog";
 const add=(tag,text)=>{const e=document.createElement(tag);e.textContent=text;d.append(e);return e;};
 add("h2",tr("تحسين أداء الجهاز","Device optimization"));add("p",tr("بعد التجهيز، Auto يختار المحرك تلقائيًا في نفس الشات. التشغيل المحلي يحتاج تنزيل عدة جيجابايت وقد يستخدم البطارية والذاكرة. الاستعلامات العامة تُرسل لخدمات البحث؛ الأسئلة المعقدة أو غير المدعومة تُرسل للسحابة. لا تدخل بيانات خاصة أو معلومات مرضى.","After setup, Auto selects the engine in this chat. Local setup may download multiple GB and use battery and memory. Public search queries go to search services; complex or unsupported requests go to cloud AI. Do not enter private or patient information."));
 const select=add("select","");select.setAttribute("aria-label",tr("مستوى الأداء","Performance profile"));
 const mobile=!!navigator.userAgentData?.mobile||/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)||(/Macintosh/i.test(navigator.userAgent)&&navigator.maxTouchPoints>1);
 const policy=window.VerityDevicePolicy.profile({mobile,ram:navigator.deviceMemory,gpu:!!navigator.gpu});
 const names={"Qwen3-0.6B-q4f16_1-MLC":tr("خفيف جدًا","Ultra light"),"Qwen3-1.7B-q4f16_1-MLC":tr("خفيف","Light"),"Qwen3-4B-q4f16_1-MLC":tr("متوازن","Balanced"),"Qwen3-8B-q4f16_1-MLC":tr("أداء أعلى","Higher quality")};
 for(const id of policy.options){const o=document.createElement("option");o.value=id;o.textContent=names[id];select.append(o);}
 select.value=policy.preferred;
 add("p",tr("الاختيار المبدئي محافظ؛ الذاكرة وحدها لا تكفي لضمان التوافق.","Conservative suggestion; RAM alone cannot establish compatibility."));
 const note=add("p",ready()?tr("الموديل جاهز في هذه الصفحة.","Model ready in this page."):"");note.setAttribute("role","status");
 const go=add("button",tr("موافق، جهّز الموديل","Agree and prepare"));go.type="button";go.className="btn btn--primary";
 const off=add("button",tr("تحرير ذاكرة الموديل","Release local model"));off.type="button";off.className="btn btn--ghost";
 const close=add("button",tr("إغلاق","Close"));close.type="button";close.className="btn btn--ghost";
 go.onclick=async()=>{if(pending||$("input")?.getAttribute("aria-busy")==="true")return;pending=true;go.disabled=true;select.disabled=true;off.disabled=true;close.disabled=true;paint();note.textContent=tr("جارٍ التجهيز…","Preparing…");try{mod=await import("./local/hybrid.js");await mod.prepare(select.value,r=>{note.textContent=tr("جارٍ التجهيز: ","Preparing: ")+Math.round(Math.max(0,Math.min(1,Number(r.progress)||0))*100)+"%";});note.textContent=tr("جاهز. Auto يستخدمه تلقائيًا للأسئلة المناسبة.","Ready. Auto uses it for eligible requests.");}catch(_){note.textContent=tr("تعذر التشغيل. جرّب نسخة أخف؛ الشات السحابي يظل متاحًا.","Setup failed. Try a smaller model; cloud chat remains available.");}finally{pending=false;go.disabled=false;off.disabled=false;close.disabled=false;select.disabled=false;paint();}};
 off.onclick=()=>{if($("input")?.getAttribute("aria-busy")==="true")return;mod?.release();note.textContent=tr("تم تحرير الذاكرة؛ قد تبقى ملفات التشغيل على الجهاز.","Memory released; downloaded files may remain cached.");paint();};
 close.onclick=()=>d.close();d.addEventListener("cancel",e=>{if(pending)e.preventDefault();});d.addEventListener("close",()=>d.remove());document.body.append(d);d.showModal();
}
$("hybridSetup")?.addEventListener("click",show);
$("evidenceRemember")?.addEventListener("change",async e=>{const M=window.VerityEvidenceMemory;if(!M)return;const yes=e.target.checked;if(yes&&!confirm(tr("حفظ مقتطفات المصادر العامة وروابطها لمدة تصل إلى 7 أيام على الجهاز؟ قد تدل الروابط على موضوعات مذاكرتك.","Save public excerpts and links on this device for up to 7 days? Links may reveal study topics."))){e.target.checked=false;return;}M.setEnabled(yes);const saved=await window.VerityStorage?.flush?.();$("evidenceStatus").textContent=window.VerityStorage?.temporary?.()?tr("جلسة مؤقتة؛ لا حفظ دائم.","Temporary session; no persistent saving."):saved===false?tr("تعذر الحفظ المشفر.","Encrypted save failed."):tr("تم تحديث الإعداد.","Setting updated.");});
$("evidenceClear")?.addEventListener("click",async()=>{window.VerityEvidenceMemory?.clear();const ok=await window.VerityStorage?.flush?.();$("evidenceStatus").textContent=ok===false?tr("تعذر حفظ الحذف في الخزنة.","Could not persist deletion."):tr("تم مسح مقتطفات الأدلة من الذاكرة المتاحة.","Saved evidence cleared from the available workspace.");});
window.addEventListener("verity-capabilities",paint);window.addEventListener("verity-local-state",()=>{const st=$("evidenceRemember");if(st)st.checked=!!window.VerityEvidenceMemory?.enabled();});window.addEventListener("verity-local-state",paint);new MutationObserver(paint).observe(document.documentElement,{attributes:true,attributeFilter:["dir"]});paint();
})();