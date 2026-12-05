// Run: node tests/exam-smoke.cjs
const fs=require("node:fs"),path=require("node:path");
async function examChecks(examCode,visualCode,agentCode){
  var checks=[];function check(label,ok){if(!ok)throw Error(label);checks.push(label);}
  var w={};new Function("window",examCode)(w);new Function("window",visualCode)(w);
  var E=w.VerityExam,V=w.VerityVisuals;
  var excerpt="The mitochondrion is a major site of ATP production in eukaryotic cells.";
  var question={stem:"Which organelle is a major site of ATP production?",options:[{label:"Nucleus",why:"The nucleus houses genomic DNA rather than being the major ATP production site."},{label:"Mitochondrion",why:"The mitochondrion is a major site of ATP production."},{label:"Golgi apparatus",why:"The Golgi modifies and sorts proteins."},{label:"Lysosome",why:"Lysosomes digest cellular material."}],correct:1,sourceId:"S1",quote:excerpt,sourceLabel:""};
  var exam={type:"exam",title:"Cell biology",questions:[question]};
  var source=E.sources([{name:"Lecture.pdf",text:"[Page 1]\n"+excerpt}]);
  check("source has real page label",source.chunks[0].label==="Lecture.pdf · Page 1");
  var grounded=E.ground(exam,source.chunks,10);
  check("exact source quote accepted",grounded.questions[0].sourceLabel==="Lecture.pdf · Page 1");
  check("invented quote rejected",E.ground({...exam,questions:[{...question,quote:"This quote never appeared in the provided file."}]},source.chunks,10)===null);
  check("wrong source id rejected",E.ground({...exam,questions:[{...question,sourceId:"S9"}]},source.chunks,10)===null);
  check("invalid answer key rejected",!E.validate({...exam,questions:[{...question,correct:4}]}));
  check("duplicate options rejected",!E.validate({...exam,questions:[{...question,options:[question.options[0],question.options[0],question.options[2],question.options[3]]}]}));
  check("duplicate stems rejected",!E.validate({...exam,questions:[question,question]}));
  var fence=String.fromCharCode(96).repeat(3),payload=fence+"verity\n"+JSON.stringify(grounded)+"\n"+fence;
  check("exam block parsed",V.segments(payload).some(p=>p.widget&&p.widget.type==="exam"));
  check("copy excludes answers",V.plain(payload).includes("Mitochondrion")&&!V.plain(payload).includes(question.options[1].why));
  class Element{constructor(tag){this.tag=tag;this.children=[];this.attrs={};this.events={};this.textContent="";this.hidden=false;}appendChild(e){this.children.push(e);return e;}setAttribute(k,v){this.attrs[k]=v;}addEventListener(k,f){this.events[k]=f;}}
  var doc={createElement:t=>new Element(t)},all=e=>[e,...e.children.flatMap(all)];
  var answers={},saved=0,ask="";
  var elements=all(E.render(doc,grounded,"en",{answers,onChange:()=>saved++,onAsk:t=>ask=t}));
  var options=elements.filter(e=>e.className==="exam-option"),explanations=elements.filter(e=>e.className==="exam-explanation"),why=elements.filter(e=>e.className==="exam-why");
  check("no key or explanations before answer",options.every(o=>!o.disabled)&&explanations.every(e=>e.hidden)&&why.every(e=>e.hidden));
  options[0].events.click();
  check("wrong selection marked red and correct green",options[0].className.includes("is-wrong")&&options[1].className.includes("is-correct"));
  check("selected and correct explanations open",!explanations[0].hidden&&!explanations[1].hidden&&explanations[2].hidden);
  check("remaining choices independently expandable",!why[2].hidden&&!why[3].hidden);
  why[2].events.click();check("why expands the requested option",!explanations[2].hidden&&explanations[3].hidden);
  options[1].events.click();check("answer locked and progress saved",answers[0]===0&&saved===1);
  elements.find(e=>e.className==="exam-ask").events.click();
  check("Ask contains full question, selected choice, provisional key and source",ask.includes(question.stem)&&ask.includes("My choice: A")&&ask.includes("Provisional answer key")&&ask.includes(excerpt)&&ask.includes("step-by-step"));
  var restored=all(E.render(doc,grounded,"en",{answers}));check("answers restore after rerender",restored.some(e=>e.className==="exam-option is-wrong"));
  var right=all(E.render(doc,grounded,"en",{answers:{}})),rightOpts=right.filter(e=>e.className==="exam-option");
  rightOpts[1].events.click();check("correct selection highlighted and other three explanations available",rightOpts[1].className.includes("is-correct")&&right.filter(e=>e.className==="exam-why"&&!e.hidden).length===3);
  var calls=[],data=new Map();
  w.localStorage={getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v)};
  w.Router={run:async o=>{calls.push(o);o.onDelta(JSON.stringify(exam));return{provider:"mock",attempts:[]};}};
  new Function("window",agentCode)(w);
  var req={messages:[{role:"user",content:"Create an interactive exam from this file"}],attachments:[{name:"Lecture.pdf",text:"[Page 1]\n"+excerpt}],keys:{gemini:"mock"},lang:"en"};
  var result=await w.Agent.sendToAgent(req);
  check("file exam uses draft and separate review",calls.length===2&&calls[1].avoidProvider==="mock");
  check("reviewed exam returns interactive payload",V.segments(result.text).some(p=>p.widget&&p.widget.type==="exam"));
  calls=[];w.Router.run=async o=>{calls.push(o);o.onDelta(JSON.stringify(calls.length===1?exam:{...exam,questions:[{...question,quote:"Unsupported fabricated passage which was not uploaded."}]}));return{provider:"mock",attempts:[]};};
  result=await w.Agent.sendToAgent(req);
  check("failed review does not display draft",calls.length===2&&!V.segments(result.text).some(p=>p.widget)&&result.text.includes("Could not produce"));
  return checks;
}
examChecks(...["exam","visuals","agent"].map(x=>fs.readFileSync(path.join(__dirname,"../assets/"+x+".js"),"utf8"))).then(checks=>checks.forEach(x=>console.log("PASS",x))).catch(e=>{console.error(e);process.exitCode=1;});
