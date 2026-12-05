/* Spaced repetition and study plans from actual recorded work; no additional AI usage. */
(function(g){
"use strict";
const S={},DAY=86400000,store=()=>g.VerityStorage?g.VerityStorage.store:g.localStorage;
const key=()=> (g.verityStorageKey|| (x=>x))("verity.study.v1");
function read(){try{const x=JSON.parse(store().getItem(key())||"{}");return x&&typeof x==="object"?x:{};}catch(_){return {};}}
function save(x){try{store().setItem(key(),JSON.stringify(x));return true;}catch(_){return false;}}
function cardId(front,back){return JSON.stringify([front,back]);}
S.collect=function(chats,visuals){
 const cards=new Map();
 function put(front,back,title,source){if(typeof front!=="string"||typeof back!=="string"||!front.trim()||!back.trim())return;const id=cardId(front,back);if(!cards.has(id)&&cards.size<500)cards.set(id,{id,front,back,title,source});}
 for(const chat of (Array.isArray(chats)?chats:[]).slice(0,200)){
  for(const m of (chat.messages||[]).slice(-200)){
   if(m.role!=="assistant"||m.error||m.interrupted||!m.content)continue;
   let i=0;
   for(const p of visuals.segments(m.content)){
    if(!p.widget)continue;const w=p.widget,index=i++;
    if(w.type==="flashcards")w.items.forEach(x=>put(x.front,x.back,w.title,"Generated card"));
    if(w.type==="exam")w.questions.forEach((q,j)=>{const answer=(m.examAnswers||{})[index]?.[j];if(Number.isInteger(answer)&&answer!==q.correct)put(q.stem,q.options[q.correct].label+"\n"+q.options[q.correct].why,w.title,q.sourceLabel||"Generated exam key");});
   }
  }
 }
 return [...cards.values()];
};
S.grade=function(old,grade,now=Date.now()){
 const prior=old||{},interval=Math.max(0,Number(prior.interval)||0),ease=Math.max(1.3,Math.min(3,Number(prior.ease)||2.3));
 if(!["again","hard","good","easy"].includes(grade))throw Error("Invalid review grade");
 let next=grade==="again"?0:grade==="hard"?Math.max(1,Math.round(interval*1.2)):grade==="good"?Math.max(1,Math.round(interval*ease)):Math.max(3,Math.round(interval*(ease+.6)));
 next=Math.min(180,next);
 return {due:now+(grade==="again"?600000:next*DAY),interval:next,ease:Math.max(1.3,Math.min(3,ease+(grade==="again"?-.2:grade==="hard"?-.15:grade==="easy"?.15:0))),reviews:(Number(prior.reviews)||0)+1};
};
S.due=function(cards,progress,now=Date.now()){return cards.filter(c=>!progress[c.id]||progress[c.id].due<=now).sort((a,b)=>(progress[a.id]?.due||0)-(progress[b.id]?.due||0));};
S.plan=function(groups,days,minutes){
 days=Math.max(1,Math.min(30,Math.floor(days)||1));minutes=Math.max(15,Math.min(240,Math.floor(minutes)||30));
 const ranked=(groups||[]).filter(g=>g&&typeof g.title==="string").slice(0,30).sort((a,b)=>(a.accuracy??50)-(b.accuracy??50)||b.answered-a.answered);
 return Array.from({length:days},(_,i)=>({day:i+1,topic:ranked.length?ranked[i%ranked.length].title:"Current lecture",review:Math.round(minutes*.25),study:Math.round(minutes*.5),practice:minutes-Math.round(minutes*.25)-Math.round(minutes*.5)}));
};
S.mount=function(doc,root,chats,groups,visuals){
 const state=read(),cards=S.collect(chats,visuals);state.progress=state.progress&&typeof state.progress==="object"?state.progress:{};
 const allowed=new Set(cards.map(c=>c.id));Object.keys(state.progress).forEach(k=>{if(!allowed.has(k))delete state.progress[k];});
 const n=(tag,txt,cls)=>{const el=doc.createElement(tag);if(txt!=null)el.textContent=txt;if(cls)el.className=cls;return el;};
 const box=n("section",null,"dash-card"),h=n("h2","Spaced repetition"),status=n("p"),front=n("h3"),back=n("p"),controls=n("div",null,"vw-controls");
 box.append(h,status,front,back,controls);root.prepend(box);
 let revealed=false,queue=[];
 function btn(label,fn){const b=n("button",label,"btn btn--ghost");b.type="button";b.onclick=fn;controls.append(b);return b;}
 function paint(){
  queue=S.due(cards,state.progress);const c=queue[0];status.textContent=queue.length+" due · "+cards.length+" saved cards from generated flashcards and missed questions.";
  front.textContent=c?c.front:"No cards due now";back.textContent=c?c.back+"\nSource: "+c.source:"Create flashcards or complete an exam to build your review queue.";
  back.hidden=!!c&&!revealed;controls.replaceChildren();if(!c)return;
  btn(revealed?"Hide answer":"Reveal answer",()=>{revealed=!revealed;paint();});
  if(revealed)["again","hard","good","easy"].forEach(grade=>btn(grade,async()=>{state.progress[c.id]=S.grade(state.progress[c.id],grade);const ok=save(state);if(g.VerityStorage&&g.VerityStorage.hosted)await g.VerityStorage.flush();revealed=false;paint();if(!ok)status.textContent+=" · Save failed";}));
 }
 paint();
 const planner=n("section",null,"dash-card"),title=n("h2","Adaptive study plan"),desc=n("p","Prioritize lower-scoring topics. Your plan is based only on recorded attempts, not a medical competence assessment.");
 const days=n("input"),mins=n("input");days.type=mins.type="number";days.min=1;days.max=30;days.value=7;mins.min=15;mins.max=240;mins.value=60;days.setAttribute("aria-label","Study days");mins.setAttribute("aria-label","Minutes per day");days.className=mins.className="input";
 const output=n("div"),go=n("button","Build plan","btn btn--primary");go.type="button";
 function renderPlan(){const plan=S.plan(groups,Number(days.value),Number(mins.value));output.replaceChildren();plan.forEach(p=>{const row=n("p","Day "+p.day+" · "+p.topic+" — "+p.review+" min review, "+p.study+" min study, "+p.practice+" min practice");output.append(row);});state.plan=plan;save(state);}
 go.onclick=renderPlan;planner.append(title,desc,n("label","Days"),days,n("label","Minutes per day"),mins,go,output);root.append(planner);
 if(Array.isArray(state.plan))state.plan.slice(0,30).forEach(p=>output.append(n("p","Day "+p.day+" · "+p.topic+" — "+p.review+" min review, "+p.study+" min study, "+p.practice+" min practice")));
};
g.VerityStudy=S;
})(typeof window!=="undefined"?window:globalThis);