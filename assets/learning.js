/* Personal learning: opt-in, deterministic, no extra model calls or cross-user training. */
(function(g){
"use strict";
const L={}, norm=s=>String(s||"").normalize("NFKC").toLowerCase().replace(/[\u064B-\u065F\u0640]/g,"").replace(/[أإآ]/g,"ا").trim();
const tokens=s=>[...new Set(norm(s).match(/[\p{L}\p{N}]{3,}/gu)||[])].slice(0,80);
const rules=[
 ["language","Egyptian Arabic",/^(?:من دلوقتي|دايمًا|دايما|انا بفضل|انا بحب|i prefer|always|from now on).{0,90}(?:بالعامية|بالمصري|egyptian arabic)/i],
 ["language","English",/^(?:من دلوقتي|دايمًا|دايما|انا بفضل|i prefer|always|from now on).{0,90}(?:بالانجليزي|بالإنجليزي|in english)/i],
 ["detail","Concise",/^(?:من دلوقتي|دايمًا|دايما|انا بفضل|i prefer|always|from now on).{0,90}(?:مختصر|اختصر|concise|brief)/i],
 ["detail","Detailed",/^(?:من دلوقتي|دايمًا|دايما|انا بفضل|i prefer|always|from now on).{0,90}(?:بالتفصيل|تفصيلي|detailed|step by step)/i],
 ["style","Examples first",/^(?:من دلوقتي|دايمًا|دايما|انا بفضل|i prefer|always|from now on).{0,90}(?:امثلة|أمثلة|examples)/i],
 ["style","Story-based explanations",/^(?:من دلوقتي|دايمًا|دايما|انا بفضل|i prefer|always|from now on).{0,90}(?:قصة|قصص|story)/i]
];
L.detect=function(text){const s=norm(text).slice(0,300);if(/(?:english.*egyptian arabic|egyptian arabic.*english|password|api key|secret|كلمة السر|مفتاح|رقم قومي|\bnot\b|\bnever\b|\bdon.t\b|مش |متشرح|لا اريد|لا احب|لا افضل)/i.test(s))return [];const found=rules.filter(r=>r[2].test(s)).map(r=>({slot:r[0],value:r[1]}));return found.filter(x=>found.filter(y=>y.slot===x.slot).length===1);};
L.update=function(facts,text,now=Date.now()){
 const detected=L.detect(text);let result=(Array.isArray(facts)?facts:[]).slice(0,300);
 for(const x of detected){result=result.filter(f=>f.slot!==x.slot);result.unshift({id:"pref-"+x.slot,slot:x.slot,text:"Study preference: "+x.value,ts:now,kind:"preference"});}
 return result.slice(0,300);
};
L.retrieve=function(facts,query,limit=10){
 const q=new Set(tokens(query));return (Array.isArray(facts)?facts:[]).slice(0,300).filter(f=>f&&typeof f.text==="string").map(f=>{
 const ts=tokens(f.text);let score=ts.reduce((a,t)=>a+(q.has(t)?1:0),0);if(f.kind==="preference"||/^study preference:/i.test(f.text))score+=3;
 return {f,score};
 }).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||Number(b.f.ts||0)-Number(a.f.ts||0)).slice(0,limit).map(x=>x.f);
};
g.VerityLearning=L;
})(typeof window!=="undefined"?window:globalThis);