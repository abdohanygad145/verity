// Run: node tests/visuals-smoke.cjs
const fs=require("node:fs"),path=require("node:path");
function visualChecks(code) {
  var w={}; new Function("window",code)(w); var V=w.VerityVisuals;
  var checks=[]; function check(label,ok){if(!ok)throw Error(label);checks.push(label);}
  var flow={type:"flow",title:"Pathway",items:[{label:"A",text:"Step one"},{label:"B",text:"Step two"}]};
  var bars={type:"bars",title:"Values",unit:"mg",basis:"User values",items:[{label:"A",value:10},{label:"B",value:20}]};
  var cards={type:"flashcards",title:"Quiz",items:[{front:"Question?",back:"Answer"}]};
  var fence=String.fromCharCode(96).repeat(3);
  function block(o){return fence+"verity\n"+JSON.stringify(o)+"\n"+fence;}
  check("valid flow",V.parse(JSON.stringify(flow)).type==="flow");
  check("invalid JSON suppressed",V.parse("{invalid")===null);
  check("unknown visual type rejected",V.parse(JSON.stringify({type:"html",title:"X",html:"<script>"}))===null);
  check("negative or nonnumeric chart values rejected",V.parse(JSON.stringify({...bars,items:[{label:"A",value:-1},{label:"B",value:2}]}))===null&&V.parse(JSON.stringify({...bars,items:[{label:"A",value:"10"},{label:"B",value:2}]}))===null);
  check("chart provenance required",V.parse(JSON.stringify({...bars,basis:""}))===null);
  check("oversized input rejected",V.parse("x".repeat(12001))===null);
  check("prose and valid block separated",V.segments("Text\n"+block(flow)+"\nMore").length===3);
  check("unfinished streaming payload hidden",V.segments("Text\n"+fence+"verity\n{\"x\":",true).length===1);
  check("ordinary code fence preserved",V.prose(fence+"js\nvar x=1;\n"+fence).includes("var x=1"));
  check("clipboard gets readable labels instead of raw JSON",V.plain(block(flow)).includes("A: Step one")&&!V.plain(block(flow)).includes('"type"'));
  check("visual citations cannot replace prose citations",!V.prose(block({...flow,items:[{label:"A",text:"Claim [1]"},{label:"B",text:"Other"}]})).includes("[1]"));
  check("three block cap",V.segments([1,2,3,4].map(()=>block(flow)).join("\n")).filter(x=>x.widget).length===3);
  // Tiny DOM double: verify textContent construction and interactive controls.
  class Element {
    constructor(tag){this.tag=tag;this.children=[];this.attrs={};this.style={};this.events={};this.textContent="";this.hidden=false;}
    appendChild(e){this.children.push(e);return e;}
    setAttribute(k,v){this.attrs[k]=v;}
    addEventListener(k,f){this.events[k]=f;}
  }
  var doc={createElement:t=>new Element(t)};
  function all(e){return [e,...e.children.flatMap(all)];}
  var malicious={...flow,items:[{label:"<img src=x onerror=alert(1)>",text:"Text"},{label:"B",text:"Other"}]};
  var html=all(V.render(doc,malicious,"en"));
  check("model markup is rendered as literal text",html.some(x=>x.textContent===malicious.items[0].label)&&!html.some(x=>x.tag==="img"));
  var rendered=all(V.render(doc,cards,"en")),answer=rendered.find(x=>x.className==="vw-answer"),reveal=rendered.find(x=>x.textContent==="Reveal answer"),mark=rendered.find(x=>x.textContent==="Got it");
  check("flashcard answer hidden by default",answer.hidden&&mark.disabled);
  reveal.events.click();check("reveal button works",!answer.hidden&&!mark.disabled);
  mark.events.click();check("review mark updates",mark.attrs["aria-pressed"]==="true");
  return checks;
}
for(const name of visualChecks(fs.readFileSync(path.join(__dirname,"../assets/visuals.js"),"utf8")))console.log("PASS",name);
