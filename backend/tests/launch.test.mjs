import {test} from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {launchPolicy,allUsage,begin,takeStage,finish,key} from "../src/launch.mjs";
import {admit,acquire,release,usage} from "../src/limits.mjs";
function database(){
 const sql=new DatabaseSync(":memory:");sql.exec(readFileSync(new URL("../schema.sql",import.meta.url),"utf8"));
 return {prepare(query){const statement=sql.prepare(query);return {bind(...args){return {first:async()=>statement.get(...args)||null,run:async()=>statement.run(...args),all:async()=>({results:statement.all(...args)})};}};},async batch(statements){return Promise.all(statements.map(s=>s.all()));},close:()=>sql.close()};
}
test("launch policy and account/category isolation",async()=>{
 const db=database(),t=1_000_000;
 try{
  assert.deepEqual(launchPolicy({},"chat"),{short:150,week:1500,stages:1});
  const p=launchPolicy({LAUNCH_CHAT_5H:"2",LAUNCH_CHAT_WEEK:"3"},"chat");
  assert((await admit(db,key("a","chat"),t,p)).ok);assert((await admit(db,key("a","chat"),t+1,p)).ok);
  assert(!(await admit(db,key("a","chat"),t+2,p)).ok);
  assert((await admit(db,key("b","chat"),t+2,p)).ok);
  assert((await admit(db,key("a","exam"),t+2,p)).ok);
  assert((await admit(db,key("a","chat"),t+18000,p)).ok);
  assert(!(await admit(db,key("a","chat"),t+18001,p)).ok);
  assert((await admit(db,key("a","chat"),t+604800,p)).ok);
 }finally{db.close();}
});
test("one operation, three stages, no cross-account or replay",async()=>{
 const db=database(),t=1_000_000;
 try{
  const a=await begin(db,"a",t,{},"clinical",1,"lease-a","hash-a");
  assert(a.ok);assert.equal((await allUsage(db,"a",t,{})).categories.clinical.short.remaining,49);
  assert.equal((await allUsage(db,"a",t,{})).categories.files.short.remaining,19);
  assert.equal((await begin(db,"a",t,{},"chat",0,"lease-b","hash-b")).code,"request_in_progress");
  assert.equal(await takeStage(db,"b","hash-a",t),null);
  assert.equal(await takeStage(db,"a","wrong",t),null);
  for(const left of [2,1,0])assert.equal((await takeStage(db,"a","hash-a",t)).remaining,left);
  assert.equal(await takeStage(db,"a","hash-a",t),null);
  await finish(db,"a","hash-a");
  assert((await begin(db,"a",t+1,{},"chat",0,"lease-c","hash-c")).ok);
  assert.equal(await takeStage(db,"a","hash-c",t+601),null);
 }finally{db.close();}
});
test("admissions do not exceed quota under a burst",async()=>{
 const db=database(),t=1_000_000;
 try{
  const p={short:12,week:60};
  const results=await Promise.all(Array.from({length:40},()=>admit(db,key("a","chat"),t,p)));
  assert.equal(results.filter(r=>r.ok).length,12);
  assert.equal((await usage(db,key("a","chat"),t,p)).short.remaining,0);
  assert(await acquire(db,"global-slot:0",t,"a"));
  assert(!(await acquire(db,"global-slot:0",t,"b")));
  await release(db,"global-slot:0","b");assert(!(await acquire(db,"global-slot:0",t,"c")));
  await release(db,"global-slot:0","a");assert(await acquire(db,"global-slot:0",t,"c"));
 }finally{db.close();}
});
test("file limit does not consume an unrelated study operation",async()=>{
 const db=database(),t=1_000_000;
 try{
  const env={LAUNCH_FILES_5H:"1"};
  assert((await begin(db,"a",t,env,"chat",1,"lease-a","hash-a")).ok);
  await finish(db,"a","hash-a");
  assert.equal((await begin(db,"a",t+1,env,"exam",1,"lease-b","hash-b")).code,"file_limit");
  assert.equal((await allUsage(db,"a",t+1,env)).categories.exam.short.remaining,20);
 }finally{db.close();}
});
