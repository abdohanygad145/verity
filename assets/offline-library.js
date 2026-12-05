(function(root){
"use strict";
function tokenize(text){return [...new Set(String(text||"").normalize("NFKC").toLowerCase().replace(/[\u064b-\u065f\u0640]/g,"").match(/[\p{L}\p{N}]{3,}/gu)||[])].slice(0,40);}
function split(text,name){
 if(typeof text!=="string"||text.length>300000)return [];
 const out=[];for(let i=0;i<text.length&&out.length<300;i+=800){const excerpt=text.slice(i,i+950).trim();if(excerpt.length>=20)out.push({title:String(name||"Notes").slice(0,100),offset:i,excerpt});}return out;
}
function retrieve(query,chunks){
 const q=tokenize(query);if(!q.length)return [];
 return (Array.isArray(chunks)?chunks:[]).map(c=>{const lower=c.excerpt.toLowerCase();return {c,score:q.filter(t=>lower.includes(t)).length};}).filter(x=>x.score>0).sort((a,b)=>b.score-a.score).slice(0,3).map((x,i)=>({...x.c,id:i+1}));
}
root.VerityOfflineLibrary={split,retrieve};
})(typeof window==="object"?window:globalThis);
