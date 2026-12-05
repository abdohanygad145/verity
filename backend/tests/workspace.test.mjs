import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {isOwner,validateSetting,effectiveEnv} from "../src/admin.mjs";
import {safeURL,browserReady} from "../src/browser.mjs";
import {telegramReady,validReminder,secretEqual} from "../src/telegram.mjs";
function load(name,globalName){return new Function(readFileSync(new URL("../../assets/"+name,import.meta.url),"utf8")+"\nreturn globalThis."+globalName+";")();}
const L=load("learning.js","VerityLearning"),S=load("study.js","VerityStudy"),A=load("agent-tools.js","VerityAgentTools");
test("personal learning is bounded and only explicit preferences are captured",()=>{
 let m=L.update([],"من دلوقتي اشرحلي بالعامية",100);assert.equal(m[0].slot,"language");
 m=L.update(m,"I prefer in English",200);assert.equal(m.length,1);assert.match(m[0].text,/English/);
 assert.equal(L.detect("Explain this in detail").length,0);assert.equal(L.detect("I prefer password and examples").length,0);
 assert.equal(L.retrieve([{text:"Cardiac output",ts:1},{text:"Ancient history",ts:2}],"cardiac output").length,1);
});
test("spaced review and adaptive plan",()=>{
 const t=1700000000000;assert.equal(S.grade(null,"again",t).due,t+600000);assert.equal(S.grade(null,"easy",t).due,t+3*86400000);
 assert.equal(S.due([{id:"x"},{id:"y"}],{x:{due:t+100}},t).length,1);
 const p=S.plan([{title:"Strong",accuracy:90,answered:10},{title:"Weak",accuracy:30,answered:10}],7,60);assert.equal(p[0].topic,"Weak");assert.equal(p.length,7);assert(p.every(x=>x.review+x.study+x.practice===60));
});
test("agent plan remains bounded",()=>{assert.equal(A.plan("study",["https://www.who.int/","https://www.who.int/"]).length,3);assert.equal(A.plan("",[]).length,0);});
test("deny-by-default owner and hard budget",()=>{
 const env={ADMIN_USER_ID:"firebase:owner_abc"};assert(isOwner({id:"firebase:owner_abc"},env));assert(!isOwner({id:"firebase:other"},env));assert(!isOwner(null,env));assert(!isOwner({id:"firebase:owner_abc"},{}));
 assert(!validateSetting("FREE_PROVIDERS","gemini"));assert(validateSetting("DISABLE_GEMINI","true"));
 assert.equal(effectiveEnv({GLOBAL_DAILY_CALLS:"150"},{GLOBAL_DAILY_CALLS:"999"}).GLOBAL_DAILY_CALLS,"150");
});
test("native URL parser rejects unsafe browser destinations",()=>{
 assert(safeURL("https://www.who.int/health-topics"));
 for(const u of ["http://www.who.int/","https://127.0.0.1/","https://www.who.int.evil.example/","https://www.who.int@evil.example/","https://www.who.int:8443/","https://www.who.int/?token=secret","https://www.who.int/%2f"])assert.equal(safeURL(u),null);
 assert(!browserReady({FREE_PLAN_CONFIRMED:"true"}));
});
test("Telegram is off by default and reminders require valid times",()=>{
 assert(validReminder("Review lecture",1700003600,1700000000));assert(!validReminder("Review lecture",1699999999,1700000000));
 assert(!secretEqual("abc","abd"));assert(secretEqual("abc","abc"));assert(!telegramReady({}));
});