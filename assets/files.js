/* ============================================================
   files.js — قراءة الملفات جوه المتصفح
   ------------------------------------------------------------
   PDF  → pdf.js (نسخة محلية في assets/vendor)
   DOCX → فك الـZIP بـ DecompressionStream وقراءة word/document.xml
   TXT/MD/CSV → نص عادي
   صور → تصغير لـ JPEG وبعتها للموديل اللي بيقرا صور
   مفيش أي رفع لأي سيرفر: كل حاجة بتحصل على جهاز المستخدم.
   ============================================================ */
(function (global) {
  "use strict";

  var MAX_TEXT_CHARS = 200000;
  var MAX_IMAGE_SIDE = 1400;
  var MAX_PDF_SCAN_PAGES = 120;
  var HARD_PDF_LIMIT = 300;
  var MAX_PDF_IMAGE_PAGES = 5;

  function uid() { return Math.random().toString(36).slice(2, 10); }

  function readAsArrayBuffer(file) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(fr.result); };
      fr.onerror = function () { reject(fr.error || new Error("read error")); };
      fr.readAsArrayBuffer(file);
    });
  }

  function readAsDataURL(file) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(fr.result); };
      fr.onerror = function () { reject(fr.error || new Error("read error")); };
      fr.readAsDataURL(file);
    });
  }

  function readAsText(file) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(String(fr.result || "")); };
      fr.onerror = function () { reject(fr.error || new Error("read error")); };
      fr.readAsText(file);
    });
  }

  /* ---------- صور ---------- */
  function downscale(dataUrl, maxSide, quality) {
    return new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () {
        var w = img.naturalWidth || img.width;
        var h = img.naturalHeight || img.height;
        var scale = Math.min(1, maxSide / Math.max(w, h));
        var cw = Math.max(1, Math.round(w * scale));
        var ch = Math.max(1, Math.round(h * scale));
        var canvas = document.createElement("canvas");
        canvas.width = cw;
        canvas.height = ch;
        var ctx = canvas.getContext("2d");
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, cw, ch);
        ctx.drawImage(img, 0, 0, cw, ch);
        try { resolve(canvas.toDataURL("image/jpeg", quality || 0.85)); }
        catch (e) { resolve(dataUrl); }
      };
      img.onerror = function () { resolve(dataUrl); };
      img.src = dataUrl;
    });
  }

  // ترتيب نص الصفحة: سطر ورا سطر من فوق لتحت، وجوه السطر من اليمين للشمال
  // لو السطر عربي، ومن الشمال لليمين لو إنجليزي. و NFKC بيظبط أشكال الحروف العربية.
  function pageText(tc) {
    var items = ((tc && tc.items) || []).map(function (it) {
      var tr = it.transform || [1, 0, 0, 1, 0, 0];
      return { s: it.str, x: tr[4], y: tr[5] };
    }).filter(function (i) { return i.s && i.s.trim(); });
    if (!items.length) return "";
    var lines = [];
    items.forEach(function (it) {
      var line = null;
      for (var i = 0; i < lines.length; i++) {
        if (Math.abs(lines[i].y - it.y) <= 2.5) { line = lines[i]; break; }
      }
      if (!line) { line = { y: it.y, items: [] }; lines.push(line); }
      line.items.push(it);
    });
    lines.sort(function (a, b) { return b.y - a.y; });
    return lines.map(function (l) {
      var probe = l.items.map(function (i) { return i.s; }).join(" ");
      var rtl = /[\u0600-\u06FF]/.test(probe);
      l.items.sort(function (a, b) { return rtl ? b.x - a.x : a.x - b.x; });
      return l.items.map(function (i) { return i.s; }).join(" ").replace(/\s+/g, " ").trim();
    }).filter(Boolean).join("\n");
  }

  function nfkc(s) {
    var t = String(s || "");
    try { return t.normalize("NFKC"); } catch (e) { return t; }
  }

  /* ---------- تخزين النص الكامل في IndexedDB (localStorage بيفضل معاينة) ---------- */
  var DB_NAME = (global.verityStorageKey||function(x){return x;})("verity-files");
  var DB_STORE = "texts";
  function openDb() {
    return new Promise(function (resolve, reject) {
      if (!global.indexedDB) return reject(new Error("no idb"));
      var req = global.indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE);
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error("idb")); };
    });
  }

  function saveFullText(id, text) {
    if (!id || !text) return Promise.resolve(false);
    if(global.VerityStorage&&global.VerityStorage.hosted){global.VerityStorage.store.setItem("file:"+id,String(text));return Promise.resolve(true);}
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(DB_STORE, "readwrite");
        tx.objectStore(DB_STORE).put(String(text), id);
        tx.oncomplete = function () { resolve(true); };
        tx.onerror = function () { reject(tx.error); };
      });
    }).catch(function () { return false; });
  }

  function loadFullText(id) {
    if (!id) return Promise.resolve("");
    if(global.VerityStorage&&global.VerityStorage.hosted)return Promise.resolve(global.VerityStorage.store.getItem("file:"+id)||"");
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(DB_STORE, "readonly");
        var rq = tx.objectStore(DB_STORE).get(id);
        rq.onsuccess = function () { resolve(rq.result || ""); };
        rq.onerror = function () { reject(rq.error); };
      });
    }).catch(function () { return ""; });
  }

  /* ---------- ZIP (للـDOCX) ---------- */
  function findEOCD(dv) {
    var max = dv.byteLength - 22;
    for (var i = max; i >= 0 && i > max - 66000; i--) {
      if (dv.getUint32(i, true) === 0x06054b50) return i;
    }
    return -1;
  }

  function unzipEntry(buffer, wantedName) {
    var dv = new DataView(buffer);
    var eocd = findEOCD(dv);
    if (eocd < 0) throw new Error("zip: no end of central directory");
    var count = dv.getUint16(eocd + 10, true);
    var cdOffset = dv.getUint32(eocd + 16, true);
    var p = cdOffset;
    var MAX_XML=8*1024*1024;
    if(count>10000||cdOffset>=buffer.byteLength)throw Error("zip: archive limits exceeded");

    for (var n = 0; n < count; n++) {
      if(p+46>buffer.byteLength)throw Error("zip: truncated directory");
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      var method = dv.getUint16(p + 10, true);
      var compSize = dv.getUint32(p + 20, true);
      var expandedSize = dv.getUint32(p + 24, true);
      var nameLen = dv.getUint16(p + 28, true);
      var extraLen = dv.getUint16(p + 30, true);
      var commentLen = dv.getUint16(p + 32, true);
      var localOffset = dv.getUint32(p + 42, true);
      var nameBytes = new Uint8Array(buffer, p + 46, nameLen);
      var name = new TextDecoder("utf-8").decode(nameBytes);

      if (name === wantedName) {
        if(expandedSize>MAX_XML||compSize>MAX_XML||localOffset+30>buffer.byteLength)throw Error("zip: document too large or invalid");
        var lh = localOffset;
        if (dv.getUint32(lh, true) !== 0x04034b50) throw new Error("zip: bad local header");
        var lNameLen = dv.getUint16(lh + 26, true);
        var lExtraLen = dv.getUint16(lh + 28, true);
        var dataStart = lh + 30 + lNameLen + lExtraLen;
        var data = new Uint8Array(buffer, dataStart, compSize);

        if (method === 0) {
          return Promise.resolve(new TextDecoder("utf-8").decode(data));
        }
        if (method === 8 && typeof DecompressionStream !== "undefined") {
          var ds = new DecompressionStream("deflate-raw");
          var stream = new Blob([data]).stream().pipeThrough(ds);
          return (async function(){
            var reader=stream.getReader(),chunks=[],total=0;
            try{for(;;){var r=await reader.read();if(r.done)break;total+=r.value.byteLength;if(total>MAX_XML){await reader.cancel();throw Error("zip: expanded document too large");}chunks.push(r.value);}}
            finally{reader.releaseLock();}
            var result=new Uint8Array(total),at=0;chunks.forEach(function(c){result.set(c,at);at+=c.byteLength;});
            return new TextDecoder("utf-8").decode(result);
          })();
        }
        throw new Error("zip: unsupported compression " + method);
      }
      p += 46 + nameLen + extraLen + commentLen;
    }
    throw new Error("zip: entry not found: " + wantedName);
  }

  function docxXmlToText(xml) {
    return xml
      .replace(/<w:tab[^>]*\/>/g, "\t")
      .replace(/<w:br[^>]*\/>/g, "\n")
      .replace(/<\/w:p>/g, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#(\d+);/g, function (_, d) { return String.fromCharCode(parseInt(d, 10)); })
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  /* ---------- PDF ---------- */
  function extractPdf(buffer, opts) {
    var lib = global.pdfjsLib;
    if (!lib) return Promise.reject(new Error("pdf lib missing"));
    lib.GlobalWorkerOptions.workerSrc = "assets/vendor/pdf.worker.min.js";

    var doc = null;
    return lib.getDocument({ data: new Uint8Array(buffer), isEvalSupported: false, enableXfa: false }).promise
      .then(function (d) {
        doc = d;
        var limit = Math.min(HARD_PDF_LIMIT, Math.max(1, Number((opts && opts.maxPages) || MAX_PDF_SCAN_PAGES) || MAX_PDF_SCAN_PAGES));
        var pages = Math.min(d.numPages, limit);
        var texts = [];
        var chain = Promise.resolve();
        for (var p = 1; p <= pages; p++) {
          (function (pageNo) {
            chain = chain.then(function () {
              return doc.getPage(pageNo).then(function (page) {
                return page.getTextContent().then(function (tc) {
                  texts.push(nfkc(pageText(tc)));
                });
              });
            });
          })(p);
        }
        return chain.then(function () {
          var text = texts.map(function (t, i) { return "[Page " + (i + 1) + "]\n" + t; }).join("\n\n").replace(/[ \t]{2,}/g, " ").trim();
          var lowText = texts.filter(function (t) { return t.replace(/\s/g, "").length < 20; }).length;
          var info = {
            pages: d.numPages,
            pagesRead: pages,
            truncated: d.numPages > pages,
            lowTextPages: lowText
          };
          var enough = lowText === 0 && text.length > Math.max(120, 60 * pages);
          if (enough) {
            return { text: text, pages: d.numPages, pagesRead: pages, truncated: info.truncated, lowTextPages: lowText, images: [] };
          }
          // صفحات مش فيها نص (سكان) → نبعتها صور للموديل اللي بيقرا صور
          var imgs = [];
          var imgChain = Promise.resolve();
          var imagePages = texts.map(function(t,i){return t.replace(/\s/g, "").length < 20 ? i+1 : 0;}).filter(Boolean).slice(0, MAX_PDF_IMAGE_PAGES);
          for (var i = 0; i < imagePages.length; i++) {
            (function (pageNo) {
              imgChain = imgChain.then(function () {
                return doc.getPage(pageNo).then(function (page) {
                  var vp = page.getViewport({ scale: 1 });
                  var scale = Math.min(2, 1500 / Math.max(vp.width,vp.height));
                  var v = page.getViewport({ scale: scale });
                  var canvas = document.createElement("canvas");
                  canvas.width = Math.round(v.width);
                  canvas.height = Math.round(v.height);
                  return page.render({ canvasContext: canvas.getContext("2d"), viewport: v }).promise
                    .then(function () {
                      imgs.push(canvas.toDataURL("image/jpeg", 0.82));
                    });
                });
              });
            })(imagePages[i]);
          }
          return imgChain.then(function () {
            return { text: text, pages: d.numPages, pagesRead: pages, truncated: info.truncated, lowTextPages: lowText, images: imgs };
          });
        });
      })
      .finally(function () {
        if (doc && doc.destroy) { try { Promise.resolve(doc.destroy()).catch(function(){}); } catch (e) {} }
      });
  }

  /* ---------- الواجهة ---------- */
  function extract(file, opts) {
    var name = file.name || "ملف";
    var lower = name.toLowerCase();
    var base = {
      id: uid(),
      name: name,
      size: file.size || 0,
      mime: file.type || ""
    };

    if (/^image\/(?:png|jpeg|webp|gif|bmp)$/.test(file.type) || /\.(png|jpe?g|webp|gif|bmp)$/.test(lower)) {
      return readAsDataURL(file)
        .then(function (url) { return downscale(url, MAX_IMAGE_SIDE, 0.85); })
        .then(function (url) {
          base.kind = "image";
          base.dataUrl = url;
          return base;
        });
    }

    if (/\.pdf$/.test(lower) || file.type === "application/pdf") {
      return readAsArrayBuffer(file).then(function (buf) {
        return extractPdf(buf, opts).then(function (r) {
          if (r.images && r.images.length) {
            base.kind = "image";
            base.dataUrl = r.images[0];
            base.extraImages = r.images.slice(1);
            base.text = (r.text || "").slice(0, MAX_TEXT_CHARS);
            base.note = "pdf-scan";
          } else {
            base.kind = "text";
            base.text = (r.text || "").slice(0, MAX_TEXT_CHARS);
          }
          base.pages = r.pages;
          base.pagesRead = r.pagesRead;
          base.truncated = !!r.truncated || (r.text || "").length > MAX_TEXT_CHARS;
          base.lowTextPages = r.lowTextPages || 0;
          return base;
        });
      });
    }

    if (/\.docx$/.test(lower)) {
      return readAsArrayBuffer(file).then(function (buf) {
        return unzipEntry(buf, "word/document.xml").then(function (xml) {
          base.kind = "text";
          base.text = docxXmlToText(xml).slice(0, MAX_TEXT_CHARS);
          return base;
        });
      });
    }

    if (/\.(txt|md|csv|json)$/.test(lower) || /^text\//.test(file.type)) {
      return readAsText(file).then(function (txt) {
        base.kind = "text";
        base.text = txt.slice(0, MAX_TEXT_CHARS);
        return base;
      });
    }

    if (/\.doc$/.test(lower)) {
      return Promise.reject(new Error("doc-old"));
    }

    return Promise.reject(new Error("unsupported"));
  }

  global.Files = {
    removeFullText: function(id){if(id&&global.VerityStorage&&global.VerityStorage.hosted)global.VerityStorage.store.removeItem("file:"+id);},
    saveFullText: saveFullText,
    loadFullText: loadFullText,
    extract: extract,
    MAX_TEXT_CHARS: MAX_TEXT_CHARS
  };
})(window);
