/* Verity visual answers: bounded declarative data, never executable model code. */
(function (global) {
  "use strict";
  var V = {}, fence = /\x60{3}verity[ \t]*\r?\n([\s\S]*?)(?:\r?\n)?\x60{3}/g;
  var str = function (x, max) { return typeof x === "string" && x.trim() && x.length <= max ? x.trim() : null; };
  var arr = function (x, min, max) { return Array.isArray(x) && x.length >= min && x.length <= max; };
  function validItem(item, fields) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return false;
    return fields.every(function (f) { return !!str(item[f[0]], f[1]); });
  }
  V.parse = function (raw) {
    if (typeof raw !== "string" || raw.length > 100000) return null;
    var o; try { o = JSON.parse(raw); } catch (_) { return null; }
    if (o && o.type === "exam") return global.VerityExam && global.VerityExam.validate(o) ? o : null;
    if (raw.length > 12000 || !o || !str(o.title, 100)) return null;
    if (o.type === "flow" || o.type === "cards") {
      return arr(o.items, 2, 8) && o.items.every(function (x) { return validItem(x, [["label",90],["text",350]]); }) ? o : null;
    }
    if (o.type === "compare") {
      return arr(o.headers, 2, 4) && o.headers.every(function (x) { return !!str(x,70); }) &&
        arr(o.rows, 1, 10) && o.rows.every(function (r) { return Array.isArray(r) && r.length === o.headers.length && r.every(function (x) { return !!str(x,240); }); }) ? o : null;
    }
    if (o.type === "bars") {
      return !!str(o.unit,35) && !!str(o.basis,180) && arr(o.items,2,10) &&
        o.items.every(function (x) { return validItem(x,[["label",80]]) && typeof x.value === "number" && Number.isFinite(x.value) && x.value >= 0 && x.value <= 1e12; }) ? o : null;
    }
    if (o.type === "flashcards") {
      return arr(o.items,1,12) && o.items.every(function (x) { return validItem(x,[["front",220],["back",350]]); }) ? o : null;
    }
    return null;
  };
  V.segments = function (text, streaming) {
    text = String(text || "");
    // Parse only full fenced blocks, never inline model HTML. Preserve ordinary code fences.
    var lines = text.split("\n"), parts = [], buf = [], open = null, body = [], count = 0;
    function flush() { if (buf.length) { parts.push({text:buf.join("\n")}); buf=[]; } }
    lines.forEach(function (line) {
      if (open === "verity") {
        if (/^\x60{3}[ \t\r]*$/.test(line)) {
          var data = V.parse(body.join("\n"));
          if (data && count < 3) { flush(); parts.push({widget:data}); count++; }
          // Invalid visual payloads are suppressed; prose must stand alone.
          body=[]; open=null;
        } else body.push(line);
      } else if (open === "code") {
        buf.push(line); if (/^\x60{3}[ \t\r]*$/.test(line)) open=null;
      } else if (/^\x60{3}verity[ \t\r]*$/i.test(line)) {
        open="verity"; body=[];
      } else {
        buf.push(line); if (/^\x60{3}/.test(line)) open="code";
      }
    });
    flush();
    // A visual may summarize prose, but it cannot be the sole home of citations
    // or introduce new numeric chart values. This is a consistency check only.
    var prose = parts.filter(function(p){return p.text !== undefined;}).map(function(p){return p.text;}).join("\n");
    var refs = new Set((prose.match(/\[\d+\]/g)||[]));
    return parts.filter(function(p){
      if (!p.widget) return true;
      var w=p.widget;
      if(w.type==="exam")return true;
      var visualRefs=JSON.stringify(w).match(/\[\d+\]/g)||[];
      if(visualRefs.some(function(ref){return !refs.has(ref);}))return false;
      if(w.type==="bars"){
        var numeric=new Set((prose.match(/\d+(?:\.\d+)?/g)||[]).map(Number));
        return w.items.every(function(x){return numeric.has(x.value);});
      }
      return true;
    });
  };
  V.plain = function (text) {
    return V.segments(text).map(function (p) {
      if (p.text !== undefined) return p.text;
      var w=p.widget, lines=[w.title];
      if(w.type==="exam"){w.questions.forEach(function(q,i){lines.push((i+1)+". "+q.stem);q.options.forEach(function(o,j){lines.push("ABCD"[j]+". "+o.label);});});}
      else if (w.type==="compare") { lines.push(w.headers.join(" | ")); w.rows.forEach(function (r) { lines.push(r.join(" | ")); }); }
      else w.items.forEach(function (x) { lines.push(w.type==="bars" ? x.label+": "+x.value+" "+w.unit : w.type==="flashcards" ? x.front+"\n"+x.back : x.label+": "+x.text); });
      if(w.basis) lines.push(w.basis);
      return lines.join("\n");
    }).join("\n\n");
  };
  V.prose = function(text) {
    return V.segments(text).filter(function(p){return p.text !== undefined;}).map(function(p){return p.text;}).join("\n");
  };
  function node(doc, tag, cls, text) {
    var e=doc.createElement(tag); if(cls)e.className=cls; if(text!==undefined)e.textContent=text; return e;
  }
  V.render = function(doc,w,lang,ctx) {
    if(w.type==="exam"&&global.VerityExam)return global.VerityExam.render(doc,w,lang,ctx);
    var ar=lang==="ar", section=node(doc,"section","vw vw--"+w.type);
    section.setAttribute("aria-label",w.title);
    section.appendChild(node(doc,"h3","vw-title",w.title));
    if(w.type==="flow" || w.type==="cards") {
      var list=node(doc,"ol","vw-items");
      w.items.forEach(function(x,i){
        var item=node(doc,"li","vw-item"), heading=node(doc,"div","vw-heading",x.label);
        if(w.type==="flow") { var number=node(doc,"span","vw-number",String(i+1)); number.setAttribute("aria-hidden","true"); item.appendChild(number); }
        var content=node(doc,"div","vw-content"); content.appendChild(heading); content.appendChild(node(doc,"p","vw-text",x.text)); item.appendChild(content); list.appendChild(item);
      }); section.appendChild(list);
    } else if(w.type==="compare") {
      var wrap=node(doc,"div","vw-scroll"), table=node(doc,"table","vw-table"), head=node(doc,"thead"), tr=node(doc,"tr");
      w.headers.forEach(function(h){var th=node(doc,"th","",h);th.scope="col";tr.appendChild(th);});head.appendChild(tr);table.appendChild(head);
      var tb=node(doc,"tbody"); w.rows.forEach(function(r){var row=node(doc,"tr");r.forEach(function(x,i){var c=node(doc,i===0?"th":"td","",x);if(i===0)c.scope="row";row.appendChild(c);});tb.appendChild(row);});table.appendChild(tb);wrap.appendChild(table);section.appendChild(wrap);
    } else if(w.type==="bars") {
      var max=Math.max.apply(null,w.items.map(function(x){return x.value;}))||1;
      w.items.forEach(function(x){var row=node(doc,"div","vw-bar-row"), label=node(doc,"div","vw-bar-label");
        label.appendChild(node(doc,"span","",x.label)); label.appendChild(node(doc,"strong","",String(x.value)+" "+w.unit));
        row.appendChild(label);var track=node(doc,"div","vw-track"), fill=node(doc,"div","vw-fill");fill.style.width=(100*x.value/max)+"%";track.setAttribute("aria-hidden","true");track.appendChild(fill);row.appendChild(track);section.appendChild(row);
      });section.appendChild(node(doc,"p","vw-note",w.basis));
    } else if(w.type==="flashcards") {
      var index=0, revealed=false, known=new Set(), total=w.items.length;
      var counter=node(doc,"div","vw-note"), question=node(doc,"div","vw-question"), answer=node(doc,"p","vw-answer");
      var controls=node(doc,"div","vw-controls");
      function button(label,action){var b=node(doc,"button","vw-button",label);b.type="button";b.addEventListener("click",action);controls.appendChild(b);return b;}
      var prev=button(ar?"السابق":"Previous",function(){index--;revealed=false;paint();});
      var reveal=button(ar?"اظهر الإجابة":"Reveal answer",function(){revealed=!revealed;paint();});
      var mark=button(ar?"عرفتها":"Got it",function(){if(known.has(index))known.delete(index);else known.add(index);paint();});
      var next=button(ar?"التالي":"Next",function(){index++;revealed=false;paint();});
      function paint(){counter.textContent=(index+1)+" / "+total+" · "+(ar?"المعروفة: ":"Known: ")+known.size;question.textContent=w.items[index].front;answer.textContent=w.items[index].back;answer.hidden=!revealed;reveal.textContent=revealed?(ar?"اخفِ الإجابة":"Hide answer"):(ar?"اظهر الإجابة":"Reveal answer");reveal.setAttribute("aria-expanded",String(revealed));mark.disabled=!revealed;mark.setAttribute("aria-pressed",String(known.has(index)));prev.disabled=index===0;next.disabled=index===total-1;}
      counter.setAttribute("aria-live","polite");section.appendChild(counter);section.appendChild(question);section.appendChild(answer);section.appendChild(controls);paint();
    }
    return section;
  };
  global.VerityVisuals=V;
})(typeof window !== "undefined" ? window : globalThis);
