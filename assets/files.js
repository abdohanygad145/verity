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
  var MAX_PDF_SCAN_PAGES = 40;
  var MAX_PDF_IMAGE_PAGES = 3;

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

    for (var n = 0; n < count; n++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      var method = dv.getUint16(p + 10, true);
      var compSize = dv.getUint32(p + 20, true);
      var nameLen = dv.getUint16(p + 28, true);
      var extraLen = dv.getUint16(p + 30, true);
      var commentLen = dv.getUint16(p + 32, true);
      var localOffset = dv.getUint32(p + 42, true);
      var nameBytes = new Uint8Array(buffer, p + 46, nameLen);
      var name = new TextDecoder("utf-8").decode(nameBytes);

      if (name === wantedName) {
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
          return new Response(stream).text();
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
  function extractPdf(buffer) {
    var lib = global.pdfjsLib;
    if (!lib) return Promise.reject(new Error("pdf lib missing"));
    lib.GlobalWorkerOptions.workerSrc = "assets/vendor/pdf.worker.min.js";

    var doc = null;
    return lib.getDocument({ data: new Uint8Array(buffer) }).promise
      .then(function (d) {
        doc = d;
        var pages = Math.min(d.numPages, MAX_PDF_SCAN_PAGES);
        var texts = [];
        var chain = Promise.resolve();
        for (var p = 1; p <= pages; p++) {
          (function (pageNo) {
            chain = chain.then(function () {
              return doc.getPage(pageNo).then(function (page) {
                return page.getTextContent().then(function (tc) {
                  var line = tc.items.map(function (it) { return it.str; }).join(" ");
                  texts.push(line);
                });
              });
            });
          })(p);
        }
        return chain.then(function () {
          var text = texts.map(function (t, i) { return "[Page " + (i + 1) + "]\n" + t; }).join("\n\n").replace(/[ \t]{2,}/g, " ").trim();
          var enough = text.length > Math.max(120, 60 * pages);
          if (enough) {
            return { text: text, pages: d.numPages, images: [] };
          }
          // صفحات مش فيها نص (سكان) → نبعتها صور للموديل اللي بيقرا صور
          var imgs = [];
          var imgChain = Promise.resolve();
          var n = Math.min(d.numPages, MAX_PDF_IMAGE_PAGES);
          for (var i = 1; i <= n; i++) {
            (function (pageNo) {
              imgChain = imgChain.then(function () {
                return doc.getPage(pageNo).then(function (page) {
                  var vp = page.getViewport({ scale: 1 });
                  var scale = Math.min(2, 1500 / vp.width);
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
            })(i);
          }
          return imgChain.then(function () {
            return { text: text, pages: d.numPages, images: imgs };
          });
        });
      })
      .then(function (r) {
        if (doc && doc.destroy) { try { doc.destroy(); } catch (e) {} }
        return r;
      });
  }

  /* ---------- الواجهة ---------- */
  function extract(file) {
    var name = file.name || "ملف";
    var lower = name.toLowerCase();
    var base = {
      id: uid(),
      name: name,
      size: file.size || 0,
      mime: file.type || ""
    };

    if (/^image\//.test(file.type) || /\.(png|jpe?g|webp|gif|bmp)$/.test(lower)) {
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
        return extractPdf(buf).then(function (r) {
          if (r.images && r.images.length) {
            base.kind = "image";
            base.dataUrl = r.images[0];
            base.extraImages = r.images.slice(1);
            base.text = (r.text || "").slice(0, MAX_TEXT_CHARS);
            base.note = "pdf-scan";
          } else {
            base.kind = "text";
            base.text = (r.text || "").slice(0, MAX_TEXT_CHARS);
            base.pages = r.pages;
          }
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
    extract: extract,
    MAX_TEXT_CHARS: MAX_TEXT_CHARS
  };
})(window);
