/* Classic presentation layer. Move existing controls; retain their IDs and handlers. */
(function(){
"use strict";
const $=id=>document.getElementById(id),app=document.querySelector(".app"),sidebar=$("sidebar"),top=document.querySelector(".topbar"),foot=document.querySelector(".sidebar__foot"),wrap=document.querySelector(".composer-wrap"),form=$("composerForm");
if(!app||!sidebar||!top||!foot||!wrap||!form)return;
const ar=()=>document.documentElement.dir==="rtl";
const make=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;};
const icon=(path)=>{const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");svg.setAttribute("viewBox","0 0 24 24");svg.setAttribute("width","18");svg.setAttribute("height","18");svg.setAttribute("fill","none");svg.setAttribute("stroke","currentColor");svg.setAttribute("stroke-width","1.7");svg.setAttribute("stroke-linecap","round");svg.setAttribute("stroke-linejoin","round");svg.setAttribute("aria-hidden","true");const p=document.createElementNS(svg.namespaceURI,"path");p.setAttribute("d",path);svg.append(p);return svg;};
const btn=(id,cls)=>{const b=make("button",cls);b.type="button";b.id=id;return b;};
const menus=[];
function closeSkill(){const p=$("skillPicker"),b=$("skillBtn");if(p)p.hidden=true;if(b)b.setAttribute("aria-expanded","false");}
function shut(entry,focus=false){entry.panel.hidden=true;entry.button.setAttribute("aria-expanded","false");if(focus)entry.button.focus();}
function closeMenus(except){menus.forEach(e=>{if(e!==except)shut(e);});}
function menu(button,panel){
 const entry={button,panel};menus.push(entry);panel.hidden=true;button.setAttribute("aria-controls",panel.id);button.setAttribute("aria-expanded","false");
 button.addEventListener("click",e=>{e.stopPropagation();const open=panel.hidden;closeMenus();closeSkill();if(open){panel.hidden=false;button.setAttribute("aria-expanded","true");}});
 panel.addEventListener("click",e=>{const action=e.target.closest("button,a");if(action&&panel.contains(action)&&!action.disabled)shut(entry);},true);
 return entry;
}
function move(id,parent){const el=$(id);if(el)parent.append(el);return el;}
function label(el,en,arabic){if(!el)return;const span=make("span","classic-label");span.dataset.en=en;span.dataset.ar=arabic;el.append(span);}
function setIcon(el,d){if(!el)return;const old=el.querySelector("svg");if(old)old.replaceWith(icon(d));}
function accessible(el,en,arabic){if(!el)return;el.dataset.classicEn=en;el.dataset.classicAr=arabic;}
// Sidebar: search and new chat only, all secondary controls live under the account button.
const sideTop=sidebar.querySelector(".sidebar__top"),searchBtn=btn("classicSearchBtn","icon-btn");
searchBtn.append(icon("M20 20l-4.4-4.4M17 11a6 6 0 1 1-12 0 6 6 0 0 1 12 0"));accessible(searchBtn,"Search chats","البحث في المحادثات");
const close=$("sidebarClose");setIcon(close,"M4 8h16M8 15h12");sideTop.append(close,searchBtn);
const newChat=$("newChatBtn");setIcon(newChat,"M4 20h4l12-12-4-4L4 16v4ZM14 6l4 4M4 20h16");
const search=make("input","classic-search");search.type="search";search.id="classicSearch";search.hidden=true;search.autocomplete="off";search.maxLength=100;searchBtn.setAttribute("aria-controls",search.id);searchBtn.setAttribute("aria-expanded","false");sideTop.after(search);
const list=$("chatList");
function filter(){const q=search.value.normalize("NFKC").trim().toLocaleLowerCase();list.querySelectorAll(".chat-item").forEach(item=>{const title=item.querySelector(".chat-item__title");item.hidden=!!q&&!String(title?.textContent||"").normalize("NFKC").toLocaleLowerCase().includes(q);});}
searchBtn.addEventListener("click",()=>{search.hidden=!search.hidden;searchBtn.setAttribute("aria-expanded",String(!search.hidden));if(!search.hidden)search.focus();else{search.value="";filter();}});
search.addEventListener("input",filter);new MutationObserver(filter).observe(list,{childList:true,subtree:true});
const profile=btn("classicProfile","classic-profile"),avatar=make("span","classic-avatar"),profileLabel=make("span","classic-label");profileLabel.dataset.en="My account";profileLabel.dataset.ar="حسابي";profile.append(avatar,profileLabel,icon("m8 10 4 4 4-4"));
const profilePanel=make("div","classic-menu classic-profile-menu");profilePanel.id="classicProfileMenu";
[...foot.children].forEach(c=>profilePanel.append(c));foot.append(profile,profilePanel);menu(profile,profilePanel);
const status=move("statusChip",profilePanel),budget=move("budgetChip",profilePanel);
const voice=move("voiceBtn",profilePanel),theme=move("themeBtn",profilePanel);label(voice,"Read replies aloud","قراءة الردود بصوت");label(theme,"Appearance","المظهر");
const oldSettings=move("settingsBtn2",profilePanel);if(oldSettings)oldSettings.hidden=true;
const hint=move("hint",profilePanel),usage=move("usageNotice",profilePanel);
const localizeLinks=[["a[href='dashboard.html']","Learning dashboard","متابعة المذاكرة"],["a[href='ocr.html']","Scan lecture (OCR)","قراءة محاضرة مصورة"],["#agentToolsBtn","Agent workspace","مهام المساعد"],["#cloudLogin","Sign in","تسجيل الدخول"],["a[href='about.html']","About Verity","عن Verity"]];
localizeLinks.forEach(([sel,en,arabic])=>{const e=profilePanel.querySelector(sel);if(e){const span=e.querySelector("span");const target=span||e;target.dataset.en=en;target.dataset.ar=arabic;target.classList.add("classic-label");}});
// The single title opens skill and thinking options, without showing tool chips all the time.
const brand=btn("classicBrand","classic-brand"),brandName=$("brandName"),chev=icon("m7 10 5 5 5-5");chev.classList.add("classic-chevron");const modeLabel=make("span","classic-mode-label");modeLabel.id="classicModeLabel";modeLabel.textContent="Auto";brand.append(brandName,modeLabel,chev);accessible(brand,"Verity modes","أوضاع Verity");
const modePanel=make("div","classic-menu classic-mode-menu");modePanel.id="classicModeMenu";
const auto=btn("autoModeBtn","skill-btn");auto.textContent="Auto";auto.setAttribute("aria-pressed","true");modePanel.append(auto);move("deepBtn",modePanel);move("skillBtn",modePanel);top.insertBefore(brand,top.querySelector(".topbar__spacer"));top.append(modePanel);menu(brand,modePanel);
// Single-row input with one plus menu. Preserve the existing file, image and quick-tool actions.
const plus=btn("classicPlus","icon-btn classic-plus");plus.append(icon("M12 5v14M5 12h14"));accessible(plus,"Add files and tools","إضافة ملفات وأدوات");
const plusPanel=make("div","classic-menu classic-plus-menu");plusPanel.id="classicPlusMenu";
const attach=move("attachBtn",plusPanel),image=move("imageBtn",plusPanel);label(attach,"Attach file","إرفاق ملف");label(image,"Attach image","إرفاق صورة");
const imageTool=btn("createImageBtn","tool-btn");imageTool.hidden=true;imageTool.textContent="Create image";plusPanel.append(imageTool);
const localSetup=btn("hybridSetup","tool-btn");localSetup.hidden=true;localSetup.textContent="Prepare local AI";modePanel.append(localSetup);
const mediaLink=make("a","tool-btn");mediaLink.href="media.html";mediaLink.id="mediaStudioLink";mediaLink.target="_blank";mediaLink.rel="noopener noreferrer";mediaLink.textContent="Media Studio";mediaLink.hidden=true;plusPanel.append(mediaLink);
move("tools",plusPanel);wrap.append(plusPanel);form.append(plus);menu(plus,plusPanel);
const disclaimer=make("p","classic-disclaimer");wrap.append(disclaimer);
const limit=make("p","classic-limit");limit.hidden=true;limit.setAttribute("role","status");wrap.insertBefore(limit,form);
function limits(){const lines=String(usage?.textContent||"").split("\n").filter(l=>/Limit reached|Service capacity reached|بلغت حد|الحصة العامة انتهت|الخدمة مشغولة/i.test(l));const local=window.VerityHybrid?.ready?.()&&$("deepBtn")?.getAttribute("aria-pressed")!=="true";const text=local?"":lines.join("\n");if(limit.textContent!==text)limit.textContent=text;limit.hidden=!text;}
if(usage){new MutationObserver(limits).observe(usage,{childList:true,characterData:true,subtree:true});limits();}window.addEventListener("verity-local-state",limits);
const active=make("div","classic-active"),activeLabel=make("span"),clear=btn("classicClearMode","");clear.textContent="×";accessible(clear,"Clear active mode","إلغاء الوضع الحالي");active.append(activeLabel,clear);wrap.insertBefore(active,form);active.hidden=true;
const skill=$("skillBtn"),deep=$("deepBtn"),activeSkill=$("skillActive");
function paintMode(){
 const selected=activeSkill&&!activeSkill.hidden?activeSkill.textContent.trim():"",thinking=deep?.getAttribute("aria-pressed")==="true";
 const text=[selected,thinking?(ar()?"تفكير عميق":"Deep think"):""].filter(Boolean).join(" · ");
 if(activeLabel.textContent!==text)activeLabel.textContent=text;active.hidden=!text;
}
clear.onclick=()=>{if(deep?.getAttribute("aria-pressed")==="true")$("autoModeBtn")?.click();if(activeSkill&&!activeSkill.hidden){skill.click();const picker=$("skillPicker"),none=picker?.querySelector("button");if(none)none.click();else closeSkill();}paintMode();};
if(activeSkill)new MutationObserver(paintMode).observe(activeSkill,{attributes:true,childList:true,characterData:true,subtree:true});
if(deep)new MutationObserver(()=>{paintMode();limits();}).observe(deep,{attributes:true,attributeFilter:["aria-pressed"]});
document.addEventListener("click",e=>{menus.forEach(m=>{if(!m.panel.contains(e.target)&&!m.button.contains(e.target))shut(m);});});
document.addEventListener("keydown",e=>{if(e.key==="Escape"){const open=menus.find(m=>!m.panel.hidden);if(open){shut(open,true);e.preventDefault();}else if(!$("skillPicker")?.hidden){closeSkill();brand.focus();}else if(!search.hidden){searchBtn.click();searchBtn.focus();}}});
const desktop=()=>matchMedia("(min-width:901px)").matches;
function sidebarState(){const shown=desktop()?!app.classList.contains("classic-collapsed"):sidebar.classList.contains("is-open");$("menuBtn").setAttribute("aria-expanded",String(shown));}
$("menuBtn").setAttribute("aria-controls","sidebar");$("menuBtn").addEventListener("click",e=>{if(desktop()){e.stopImmediatePropagation();app.classList.remove("classic-collapsed");sidebarState();}},true);
close.addEventListener("click",e=>{if(desktop()){e.stopImmediatePropagation();app.classList.add("classic-collapsed");closeMenus();sidebarState();$("menuBtn").focus();}},true);
new MutationObserver(sidebarState).observe(sidebar,{attributes:true,attributeFilter:["class"]});matchMedia("(min-width:901px)").addEventListener("change",()=>{sidebar.classList.remove("is-open");const scrim=$("scrim");if(scrim)scrim.hidden=true;sidebarState();});
function localize(){
 document.querySelectorAll(".classic-label").forEach(e=>{const v=ar()?e.dataset.ar:e.dataset.en;if(v!=null&&e.textContent!==v)e.textContent=v;});
 document.querySelectorAll("[data-classic-en]").forEach(e=>{const v=ar()?e.dataset.classicAr:e.dataset.classicEn;e.setAttribute("aria-label",v);e.title=v;});
 avatar.textContent=ar()?"ح":"V";search.placeholder=ar()?"ابحث في المحادثات…":"Search conversations…";search.setAttribute("aria-label",search.placeholder);
 disclaimer.textContent=ar()?"Verity ممكن يغلط. راجع المصادر قبل المذاكرة منها.":"Verity can make mistakes. Verify important study information.";paintMode();
}
new MutationObserver(localize).observe(document.documentElement,{attributes:true,attributeFilter:["dir","lang"]});
document.documentElement.classList.add("classic-ui");localize();sidebarState();
})();