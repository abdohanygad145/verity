/* Interactive single-best-answer exams. Model text is data, never markup. */
(function(global){
  "use strict";
  var E={}, letters=["A","B","C","D"];
  function str(x,min,max){return typeof x==="string"&&x.trim().length>=min&&x.length<=max;}
  function norm(x){return String(x||"").normalize("NFKC").replace(/\s+/g," ").trim();}
  E.validate=function(o){
    if(!o||o.type!=="exam"||!str(o.title,1,120)||!Array.isArray(o.questions)||o.questions.length<1||o.questions.length>20)return false;
    var seen=new Set();
    return o.questions.every(function(q){
      if(!q||!str(q.stem,10,1800)||!Array.isArray(q.options)||q.options.length!==4||!Number.isInteger(q.correct)||q.correct<0||q.correct>3)return false;
      var stem=norm(q.stem).toLowerCase();if(seen.has(stem))return false;seen.add(stem);
      var choices=new Set();
      if(!q.options.every(function(x){
        if(!x||!str(x.label,1,500)||!str(x.why,5,1200))return false;
        var k=norm(x.label).toLowerCase();if(choices.has(k))return false;choices.add(k);return true;
      }))return false;
      return typeof q.sourceId==="string"&&q.sourceId.length<=40&&typeof q.quote==="string"&&q.quote.length<=1000&&typeof q.sourceLabel==="string"&&q.sourceLabel.length<=300;
    });
  };
  // Generate bounded source chunks with actual file/page IDs. Do not invent page labels.
  E.sources=function(attachments){
    var all=[], id=0, total=0;
    (attachments||[]).forEach(function(a){
      var text=String(a.text||"");if(!text.trim())return;
      var marks=[], re=/^\[Page (\d+)\]\s*/gm,m;
      while((m=re.exec(text)))marks.push({start:m.index,end:re.lastIndex,page:m[1]});
      var pages=marks.length?marks.map(function(v,i){return {page:v.page,text:text.slice(v.end,i+1<marks.length?marks[i+1].start:text.length)};}):[{page:"",text:text}];
      pages.forEach(function(p){
        var t=norm(p.text);if(t.length<30)return;
        for(var at=0;at<t.length;at+=3600){
          var part=t.slice(at,at+3800);if(part.length<30)continue;
          total+=part.length;
          all.push({id:"S"+(++id),label:String(a.name||"File").slice(0,220)+(p.page?" · Page "+p.page:""),text:part});
        }
      });
    });
    // Sample across the document, rather than taking only its beginning.
    var chosen=all;
    if(all.length>10){chosen=[];for(var i=0;i<10;i++)chosen.push(all[Math.round(i*(all.length-1)/9)]);}
    return {chunks:chosen,total:all.length,partial:all.length>chosen.length||(attachments||[]).some(function(a){return a.truncated||a.fullText||a.lowTextPages>0||a.kind==="image";})};
  };
  E.ground=function(o,chunks,limit){
    if(!E.validate(o))return null;
    var map=new Map(chunks.map(function(c){return [c.id,c];})),good=[];
    o.questions.slice(0,limit).forEach(function(q){
      var source=map.get(q.sourceId);
      if(chunks.length){
        var quote=norm(q.quote);
        if(!source||quote.length<20||!norm(source.text).includes(quote))return;
        q=Object.assign({},q,{sourceLabel:source.label,quote:quote});
      }else{
        if(q.sourceId||q.quote)return;
        q=Object.assign({},q,{sourceLabel:""});
      }
      good.push(q);
    });
    return good.length?{type:"exam",title:o.title,questions:good}:null;
  };
  E.askText=function(q,selected,lang){
    var ar=lang==="ar";
    var lines=[ar?"اشرح لي سؤال الامتحان التالي بالتفصيل، ولا تنشئ امتحانًا جديدًا.":"Tutor me on this exam question in detail; do not generate another exam.",q.stem];
    q.options.forEach(function(o,i){lines.push(letters[i]+". "+o.label);});
    if(Number.isInteger(selected)&&selected>=0&&selected<4)lines.push((ar?"اختياري: ":"My choice: ")+letters[selected]);
    lines.push((ar?"مفتاح الإجابة المقترح (تحقق منه ولا تفترض صحته): ":"Provisional answer key (verify it independently): ")+letters[q.correct]);
    if(q.quote)lines.push((ar?"مقتطف المصدر الدراسي: ":"Study source excerpt: ")+q.sourceLabel+"\n"+q.quote);
    lines.push(ar?"حدد المطلوب والعلامات الفارقة، اشرح طريقة الحل خطوة بخطوة بشكل تعليمي، وقارن الاختيارات الأربعة واحدًا واحدًا. وضّح ليه الإجابة الصحيحة صح وليه اختياري والباقي غلط. لو السؤال أو مفتاحه فيه خطأ أو غموض قول بصراحة.":"Identify the task and discriminating clues, give a step-by-step educational solution, compare all four options individually, explain the correct choice and my mistake, and flag any ambiguity or incorrect key.");
    return lines.join("\n\n");
  };
  function node(doc,tag,cls,text){var n=doc.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;}
  E.render=function(doc,w,lang,ctx){
    ctx=ctx||{};var ar=lang==="ar",answers=ctx.answers||{},root=node(doc,"section","vw vw--exam");
    root.setAttribute("aria-label",w.title);
    root.appendChild(node(doc,"h3","vw-title",w.title));
    var stats=node(doc,"div","exam-stats"),progress=node(doc,"progress","exam-progress");
    progress.max=w.questions.length;stats.setAttribute("aria-live","polite");progress.setAttribute("aria-label",ar?"تقدم الامتحان":"Exam progress");
    root.appendChild(stats);root.appendChild(progress);
    function chosen(i){var v=answers[i];return Number.isInteger(v)&&v>=0&&v<4?v:null;}
    function paintStats(){var n=0,correct=0;w.questions.forEach(function(q,i){var v=chosen(i);if(v!==null){n++;if(v===q.correct)correct++;}});stats.textContent=(ar?"أجبت: ":"Answered: ")+n+"/"+w.questions.length+"  ·  "+(ar?"صحيح: ":"Correct: ")+correct+"/"+n+(n===w.questions.length?"  ·  "+Math.round(100*correct/n)+"%":"");progress.value=n;}
    w.questions.forEach(function(q,i){
      var box=node(doc,"article","exam-question"),head=node(doc,"div","exam-head");
      head.appendChild(node(doc,"span","exam-number",(ar?"سؤال ":"Question ")+(i+1)));
      var ask=node(doc,"button","exam-ask","Ask");ask.type="button";ask.setAttribute("aria-label","Ask — "+(i+1));
      ask.disabled=typeof ctx.onAsk!=="function";
      ask.addEventListener("click",function(){if(ctx.onAsk)ctx.onAsk(E.askText(q,chosen(i),lang));});
      head.appendChild(ask);box.appendChild(head);box.appendChild(node(doc,"h4","exam-stem",q.stem));
      var opts=node(doc,"div","exam-options"),buttons=[],feedbacks=[],whyBtns=[],status=node(doc,"div","exam-feedback");
      status.setAttribute("role","status");
      q.options.forEach(function(o,j){
        var wrap=node(doc,"div","exam-option-wrap"),b=node(doc,"button","exam-option"),letter=node(doc,"span","exam-letter",letters[j]),label=node(doc,"span","exam-label",o.label),mark=node(doc,"span","exam-mark");
        b.type="button";b.appendChild(letter);b.appendChild(label);b.appendChild(mark);b.setAttribute("aria-label",letters[j]+". "+o.label);
        var why=node(doc,"button","exam-why",ar?"ليه الاختيار ده غلط؟":"Why is this wrong?");why.type="button";why.hidden=true;why.setAttribute("aria-expanded","false");
        var explanation=node(doc,"p","exam-explanation",o.why);explanation.hidden=true;
        why.addEventListener("click",function(){explanation.hidden=!explanation.hidden;why.setAttribute("aria-expanded",String(!explanation.hidden));why.textContent=explanation.hidden?(ar?"ليه الاختيار ده غلط؟":"Why is this wrong?"):(ar?"إخفاء الشرح":"Hide explanation");});
        b.addEventListener("click",function(){if(chosen(i)!==null)return;answers[i]=j;if(ctx.onChange)ctx.onChange(answers);paint();paintStats();});
        buttons.push({b:b,mark:mark});feedbacks.push(explanation);whyBtns.push(why);
        wrap.appendChild(b);wrap.appendChild(why);wrap.appendChild(explanation);opts.appendChild(wrap);
      });
      box.appendChild(opts);box.appendChild(status);
      var source=node(doc,"details","exam-source");
      source.appendChild(node(doc,"summary","",ar?"المصدر الدراسي":"Study source"));
      source.appendChild(node(doc,"p","",q.sourceLabel));source.appendChild(node(doc,"p","",q.quote));box.appendChild(source);
      function paint(){
        var selected=chosen(i),done=selected!==null;
        buttons.forEach(function(v,j){
          v.b.disabled=done;v.b.className="exam-option"+(done&&j===q.correct?" is-correct":done&&j===selected?" is-wrong":"");
          v.mark.textContent=done&&j===q.correct?"✓":done&&j===selected?"✕":"";
          v.b.setAttribute("aria-pressed",String(selected===j));
          var immediate=done&&(j===q.correct||j===selected);
          feedbacks[j].hidden=!immediate;
          whyBtns[j].hidden=!done||j===q.correct||j===selected;
        });
        status.hidden=!done;status.className="exam-feedback"+(done?(selected===q.correct?" is-correct":" is-wrong"):"");
        status.textContent=!done?"":selected===q.correct?(ar?"إجابة صحيحة":"Correct answer"):(ar?"إجابة غير صحيحة. الصح: ":"Incorrect. Correct answer: ")+letters[q.correct]+". "+q.options[q.correct].label;
        source.hidden=!done||!q.quote;
      }
      paint();root.appendChild(box);
    });
    paintStats();return root;
  };
  global.VerityExam=E;
})(typeof window!=="undefined"?window:globalThis);
