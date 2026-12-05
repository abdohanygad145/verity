import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {fixtures,checkMatrix} from "../routing-matrix.mjs";
import {availableByHealth,cooldown} from "../src/provider-health.mjs";
function load(){const src=["local-evidence.js","hybrid-policy.js","quality.js","learning.js"].map(p=>readFileSync(new URL("../../assets/"+p,import.meta.url),"utf8")).join("\n");return new Function("const window={};"+src+"\nreturn window;")();}
test("500 synthetic routing fixtures",()=>{const r=checkMatrix(load().VerityHybridPolicy);assert.equal(r.total,500);assert.deepEqual(r.failures,[]);});
test("numeric claims cannot introduce unseen numbers",()=>{const q=load().VerityQuality;assert.equal(q.numericGrounded([{text:"20 units",quote:"20 units"}]),true);assert.equal(q.numericGrounded([{text:"50 units",quote:"20 units"}]),false);});
test("cooldown skips unavailable models",()=>{assert.equal(cooldown(429),60);assert.equal(cooldown(200),0);assert.equal(availableByHealth([{id:"a",model:"x"},{id:"b",model:"y"}],[{provider:"a",model:"x",blocked_until:50}],10).length,1);});
test("preference detection rejects negated or ambiguous instructions",()=>{const L=load().VerityLearning;assert.deepEqual(L.detect("I prefer not to use English"),[]);assert.deepEqual(L.detect("I prefer English and Egyptian Arabic"),[]);});
