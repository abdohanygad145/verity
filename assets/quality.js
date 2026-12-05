(function(root){
"use strict";
const STOP=new Set("the and for with from what does how why explain define about this that describe study اشرح عرف ايه يعني كيف ماذا لماذا ماهو ما هي عن في من على الى هو هي ذلك دي ده".split(" "));
function words(s){return [...new Set(String(s||"").normalize("NFKC").toLowerCase().replace(/[\u064b-\u065f\u0640]/g,"").replace(/[أإآ]/g,"ا").match(/[\p{L}\p{N}]{3,}/gu)||[])].filter(x=>!STOP.has(x)).slice(0,40);}
function relevance(query,source){const q=words(query);if(!q.length)return 0;const text=words((source.title||"")+" "+(source.snippet||""));return q.filter(x=>text.includes(x)).length/q.length;}
function rank(query,rows,medical){
 const W=root.WebSearch;return (Array.isArray(rows)?rows:[]).filter(x=>x&&typeof x.url==="string"&&typeof x.snippet==="string").map(x=>{
  const rel=relevance(query,x);let host="";try{const u=new URL(x.url);if(u.protocol!=="https:"||u.username||u.password)return null;host=u.hostname;}catch(_){return null;}
  const trusted=!!W?.trustedClinical?.(x.url),abstract=x.evidenceType==="abstract";
  if(medical&&(!trusted||!["abstract","search excerpt"].includes(x.evidenceType)))return null;
  if(rel===0)return null;
  return {x,score:rel*6+(trusted?2:0)+(abstract?1:0),host};
 }).filter(Boolean).sort((a,b)=>b.score-a.score).map(y=>y.x);
}
function numbers(s){return String(s||"").replace(/[٠-٩]/g,n=>String("٠١٢٣٤٥٦٧٨٩".indexOf(n))).replace(/[۰-۹]/g,n=>String("۰۱۲۳۴۵۶۷۸۹".indexOf(n))).match(/\d+(?:[.,]\d+)?/g)||[];}
function numericGrounded(claims){return Array.isArray(claims)&&claims.every(c=>{const known=new Set(numbers(c.quote));return numbers(c.text).every(n=>known.has(n));});}
function preferences(facts){const allowed=new Set(["Egyptian Arabic","English","Concise","Detailed","Examples first","Story-based explanations"]);return (Array.isArray(facts)?facts:[]).filter(f=>f?.kind==="preference"&&typeof f.text==="string"&&allowed.has(f.text.replace(/^Study preference: /,""))).slice(0,3).map(f=>f.text);}
root.VerityQuality={rank,relevance,numericGrounded,preferences};
})(typeof window==="object"?window:globalThis);
