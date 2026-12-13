/* Nimba Humaniseur — réécriture française déterministe, export Word */
(function () {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const state = { name: "document", original: "", output: "", docxZip: null, docxXml: null, docxXmlNew: null, docxNotes: 0 };

  /* ---------- Dictionnaire de tournures ---------- */
  const BASE = [
    [/\bil est important de (noter|souligner|préciser) que\b/gi, "notons que"],
    [/\bil est important de (noter|souligner|préciser)\b/gi, "notons"],
    [/\bil convient de (noter|souligner|préciser) que\b/gi, "notons que"],
    [/\bil est à noter que\b/gi, "notons que"],
    [/\bil est essentiel de\b/gi, "il faut"],
    [/\bil est primordial de\b/gi, "il faut"],
    [/\bil est nécessaire de\b/gi, "il faut"],
    [/\bdans le cadre de\b/gi, "pour"],
    [/\bau niveau de\b/gi, "dans"],
    [/\ben ce qui concerne\b/gi, "pour"],
    [/\bde manière générale\b/gi, "généralement"],
    [/\bde façon générale\b/gi, "généralement"],
    [/\bforce est de constater que\b/gi, "on constate que"],
    [/\bà l'ère du numérique\b/gi, "aujourd'hui"],
    [/\bdans le paysage numérique\b/gi, "dans le numérique"],
    [/\bapproche holistique\b/gi, "approche globale"],
    [/\bsolution innovante\b/gi, "solution nouvelle"],
    [/\bun véritable levier\b/gi, "un vrai moyen"],
    [/\bune véritable levier\b/gi, "un vrai moyen"],
    [/\bun véritable\b/gi, "un vrai"],
    [/\bune véritable\b/gi, "une vraie"],
    [/\bpar conséquent\b/gi, "donc"],
    [/\ben conséquence\b/gi, "donc"],
    [/\btoutefois\b/gi, "mais"],
    [/\bnéanmoins\b/gi, "mais"],
    [/\bcependant\b/gi, "mais"],
    [/\ben outre\b/gi, "et"],
    [/\bpar ailleurs\b/gi, "et"],
    [/\bde surcroît\b/gi, "et"],
    [/\bd'autre part\b/gi, "et"],
    [/\bde plus\b/gi, "et"],
    [/\ben conclusion\b/gi, "pour finir"],
    [/\ben définitive\b/gi, "finalement"],
    [/\bpermettant de\b/gi, "qui permet de"],
    [/\bmettre en œuvre\b/gi, "appliquer"],
    [/\bmise en œuvre\b/gi, "application"],
    [/\boptimiser\b/gi, "améliorer"],
    [/\boptimisation\b/gi, "amélioration"],
    [/\brobuste\b/gi, "solide"],
    [/\bcruciales\b/gi, "importantes"],
    [/\bcruciaux\b/gi, "importants"],
    [/\bcruciale\b/gi, "importante"],
    [/\bcrucial\b/gi, "important"],
    [/\bnotamment\b/gi, "en particulier"],
  ];
  const STRONG = [
    [/\bdans un monde où\b/gi, "aujourd'hui"],
    [/\bil va sans dire que\b/gi, ""],
    [/\bpour ainsi dire\b/gi, ""],
    [/\ben somme\b/gi, "bref"],
    [/\babsolument\b/gi, ""],
    [/\bvraiment\b/gi, ""],
    [/\bde manière significative\b/gi, "nettement"],
    [/\bde manière considérable\b/gi, "beaucoup"],
    [/\bun large éventail de\b/gi, "de nombreux"],
    [/\bune multitude de\b/gi, "beaucoup de"],
    [/\bafin de\b/gi, "pour"],
    [/\bmalgré le fait que\b/gi, "même si"],
  ];

  function applyRules(text, rules) {
    let n = 0;
    let out = text;
    rules.forEach(([re, to]) => {
      out = out.replace(re, () => { n++; return to; });
    });
    return { text: out, count: n };
  }

  /* ---------- Phrases ---------- */
  function paragraphs(t) { return t.split(/\n{1,}/); }
  function sentences(p) {
    const m = p.match(/[^.!?…]+[.!?…]+["»)]?|[^.!?…]+$/g);
    return m ? m.map((s) => s.trim()).filter(Boolean) : [];
  }
  function words(s) { return (s.match(/[\p{L}\p{N}’'-]+/gu) || []).length; }
  function mean(a) { return a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0; }
  function sd(a) { if (a.length < 2) return 0; const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) * (x - m)))); }
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  function fixCaps(t) {
    return t.replace(/(^|[.!?…]\s+)([a-zà-öø-ÿ])/g, (m, a, b) => a + b.toUpperCase());
  }
  function tidy(s) {
    return s
      .replace(/[ \t]{2,}/g, " ")
      .replace(/\s+([,.;:!?])/g, "$1")
      .replace(/([,;:])(?=[^\s])/g, "$1 ")
      .replace(/\.{2,}/g, ".")
      .replace(/^[\s,;:–-]+/, "")
      .replace(/\s+$/g, "");
  }
  const OPENERS = /^(en effet|de plus|par ailleurs|en outre|ainsi|donc|de ce fait|dès lors|en premier lieu|en second lieu|d'une part|d'autre part|pour conclure|en conclusion|bref|cependant|mais|et)\b[,]?\s*/i;

  function restructure(p, level) {
    let sents = sentences(p);
    if (!sents.length) return p;
    const report = { split: 0, merged: 0, openers: 0 };
    if (level !== "light") {
      const out = [];
      for (const s of sents) {
        const w = words(s);
        if (w > 30) {
          const parts = s.split(/;\s*|,\s+(?=et\s|mais\s|car\s|donc\s)/i);
          if (parts.length > 1) {
            parts.forEach((x, i) => {
              let t = x.trim();
              if (i > 0) t = cap(t);
              if (!/[.!?…]$/.test(t)) t += ".";
              out.push(t);
            });
            report.split++;
            continue;
          }
        }
        out.push(s);
      }
      sents = out;
      let merged = [];
      for (let i = 0; i < sents.length; i++) {
        if (words(sents[i]) < 6 && merged.length && i + 1 < sents.length) {
          const prev = merged.pop();
          merged.push(prev.replace(/[.!?…]$/, ",") + " " + sents[i].charAt(0).toLowerCase() + sents[i].slice(1));
          report.merged++;
        } else merged.push(sents[i]);
      }
      sents = merged;
    }
    if (level !== "light") {
      sents = sents.map((s) => {
        const m = OPENERS.exec(s);
        if (m && !/^(mais|cependant)$/i.test(m[1])) {
          report.openers++;
          return cap(s.replace(OPENERS, ""));
        }
        return s;
      });
    }
    if (level === "strong") {
      let lastOpen = "";
      let streak = 0;
      sents = sents.map((s) => {
        const m = OPENERS.exec(s);
        const key = m ? m[1].toLowerCase() : "";
        if (key && key === lastOpen) streak++; else streak = 0;
        lastOpen = key;
        if (streak >= 1) { report.openers++; return cap(s.replace(OPENERS, "")); }
        return s;
      });
    }
    return { text: sents.join(" "), report };
  }

  /* ---------- Paraphrase lexicale (niveau profond) ---------- */
  const SYNONYMS = [
    [/\bdans le but de\b/gi, "pour"], [/\bafin de\b/gi, "pour"], [/\bafin que\b/gi, "pour que"],
    [/\bau sein de\b/gi, "dans"], [/\ben raison de\b/gi, "à cause de"], [/\bpar conséquent\b/gi, "donc"],
    [/\bde ce fait\b/gi, "donc"], [/\ben effet\b/gi, "de fait"], [/\bpar ailleurs\b/gi, "d'autre part"],
    [/\ben outre\b/gi, "de plus"], [/\bnotamment\b/gi, "en particulier"], [/\bil semble que\b/gi, "on dirait que"],
    [/\bil apparaît que\b/gi, "on voit que"], [/\bpermet de\b/gi, "sert à"], [/\bpermettaient de\b/gi, "servaient à"],
    [/\butiliser\b/gi, "employer"], [/\butilise\b/gi, "emploie"], [/\butilisent\b/gi, "emploient"],
    [/\bmontre\b/gi, "indique"], [/\bmontrent\b/gi, "indiquent"], [/\bsouligne\b/gi, "met en avant"],
    [/\bsoulignent\b/gi, "mettent en avant"], [/\bdémontre\b/gi, "établit"], [/\bdémontrent\b/gi, "établissent"],
    [/\bimportant\b/gi, "notable"], [/\bimportante\b/gi, "notable"], [/\bimportants\b/gi, "notables"],
    [/\bimportantes\b/gi, "notables"], [/\bconsidérable\b/gi, "notable"], [/\bnombreux\b/gi, "de nombreux"]
  ];
  function deepPass(text) {
    let out = text;
    let count = 0;
    SYNONYMS.forEach(([re, rep]) => {
      out = out.replace(re, (m) => {
        count++;
        if (m[0] === m[0].toUpperCase()) return rep[0].toUpperCase() + rep.slice(1);
        return rep;
      });
    });
    // coupe des phrases très longues sans changer le sens
    out = out.replace(/([^.!?\n]{90,}?)\s*;\s*/g, (m, a) => {
      const t = a.trim();
      if (!t) return m;
      return t + ". ";
    });
    return { text: out, count: count };
  }

  function humanize(text, level) {
    const base = applyRules(text, BASE);
    const useStrong = level === "strong" || level === "deep";
    const strong = useStrong ? applyRules(base.text, STRONG) : { text: base.text, count: 0 };
    const deep = level === "deep" ? deepPass(strong.text) : { text: strong.text, count: 0 };
    strong.text = deep.text;
    strong.count += deep.count;
    const paras = paragraphs(strong.text);
    const report = { replaced: base.count + strong.count, split: 0, merged: 0, openers: 0 };
    const rebuilt = paras.map((p) => {
      if (!p.trim()) return "";
      const isHeading = p.trim().length < 90 && !/[.!?…]$/.test(p.trim()) && p.trim().split(/\s+/).length < 12;
      if (isHeading) return p.trim();
      const r = restructure(p.trim(), level);
      if (r && r.text) {
        report.split += r.report.split;
        report.merged += r.report.merged;
        report.openers += r.report.openers;
        return cap(tidy(r.text));
      }
      return cap(tidy(p.trim()));
    });
    return { text: fixCaps(rebuilt.join("\n\n").replace(/\n{3,}/g, "\n\n").trim()), report };
  }

  /* ---------- Diagnostic de style ---------- */
  const AI_HINTS = [
    /il est important de/gi, /il convient de/gi, /en outre/gi, /par ailleurs/gi, /de plus/gi,
    /en conclusion/gi, /crucial/gi, /holistique/gi, /à l'ère du/gi, /force est de constater/gi,
    /notamment/gi, /véritable/gi, /dans le cadre de/gi, /au niveau de/gi, /en ce qui concerne/gi,
    /il est essentiel/gi, /solution innovante/gi, /optimiser/gi,
  ];
  function analyze(text) {
    const ps = paragraphs(text).filter((p) => p.trim());
    let sents = [];
    ps.forEach((p) => { if (!(p.trim().length < 90 && !/[.!?…]$/.test(p.trim()))) sents = sents.concat(sentences(p)); });
    const lens = sents.map(words).filter((n) => n > 0);
    let hits = 0;
    AI_HINTS.forEach((re) => { const m = text.match(re); if (m) hits += m.length; });
    const starts = sents.map((s) => (s.match(/^[\p{L}]+/u) || [""])[0].toLowerCase());
    const counts = {};
    starts.forEach((w) => { if (w) counts[w] = (counts[w] || 0) + 1; });
    const repeated = Object.values(counts).filter((n) => n > 2).reduce((a, b) => a + b, 0);
    const connector = sents.filter((s) => /^(en effet|de plus|par ailleurs|en outre|ainsi|donc|cependant|toutefois|néanmoins|en conclusion)[,]?\s/i.test(s)).length;
    const avg = mean(lens) || 0;
    const dev = sd(lens);
    const connectorRatio = sents.length ? connector / sents.length : 0;
    const index = Math.max(0, Math.min(100, Math.round(hits * 6 + Math.max(0, avg - 22) * 2 + (dev < 6 ? 10 : 0) + connectorRatio * 25 + repeated * 0.8)));
    return { hits: hits, sentences: sents.length, avg: Math.round(avg * 10) / 10, dev: Math.round(dev * 10) / 10, repeated: repeated, index: index };
  }

  /* ---------- Export Word ---------- */
  const EMU = 360000;
  function xmlEsc(s) {
    return String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  }
  async function toDocx(text) {
    if (typeof JSZip === "undefined") throw new Error("Module ZIP indisponible.");
    const zip = new JSZip();
    let body = "";
    paragraphs(text).forEach((p) => {
      const t = p.trim();
      if (!t) return;
      const heading = t.length < 90 && !/[.!?…]$/.test(t) && t.split(/\s+/).length < 12;
      const run = '<w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="' + (heading ? 30 : 22) + '"/><w:szCs w:val="' + (heading ? 30 : 22) + '"/>' + (heading ? "<w:b/>" : "") + "</w:rPr><w:t xml:space=\"preserve\">" + xmlEsc(t) + "</w:t></w:r>";
      body += '<w:p><w:pPr><w:spacing w:before="' + (heading ? 240 : 0) + '" w:after="' + (heading ? 120 : 160) + '" w:line="276" w:lineRule="auto"/><w:jc w:val="both"/></w:pPr>' + run + "</w:p>";
    });
    const doc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + body + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1417" w:left="1417"/></w:sectPr></w:body></w:document>';
    zip.file("[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
    zip.file("_rels/.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
    zip.file("word/document.xml", doc);
    const buf = await zip.generateAsync({ type: "arraybuffer", compression: "DEFLATE" });
    return new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
  }

  /* ---------- Lecture DOCX ---------- */
  const W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  function xmlToText(xml) {
    return xml
      .replace(/<w:tab\/>/g, "\t")
      .replace(/<w:br\/>/g, "\n")
      .replace(/<\/w:p>/g, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }
  function previewFromDocx(xml) {
    let n = 0;
    const withRefs = xml.replace(/<w:(?:footnote|endnote)Reference[^>]*\/>/g, () => "[" + (++n) + "]");
    return xmlToText(withRefs);
  }
  function countNotes(xml) {
    const m = xml.match(/<w:footnoteReference\b/g);
    return m ? m.length : 0;
  }
  async function loadDocxFile(file) {
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    const part = zip.file("word/document.xml");
    if (!part) throw new Error("Fichier Word illisible.");
    const xml = await part.async("string");
    state.docxZip = zip;
    state.docxXml = xml;
    state.docxXmlNew = null;
    state.docxNotes = countNotes(xml);
    const preview = previewFromDocx(xml);
    setSource(file.name, preview);
    const info = $("#srcInfo");
    if (info) info.textContent = file.name + " — " + preview.length + " caractères, " + state.docxNotes + " appel(s) de note conservé(s).";
    return preview;
  }
  function humanizeDocxXml(xml, level) {
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    if (doc.getElementsByTagName("parsererror").length) throw new Error("Document Word illisible.");
    const paras = Array.from(doc.getElementsByTagNameNS(W_NS, "p"));
    let replaced = 0;
    let changed = 0;
    let notes = 0;
    const unsafe = ["drawing", "pict", "object", "fldChar", "instrText", "sdt", "tab", "br", "hyperlink"];
    paras.forEach((p) => {
      const refs = p.getElementsByTagNameNS(W_NS, "footnoteReference").length + p.getElementsByTagNameNS(W_NS, "endnoteReference").length;
      notes += refs;
      if (unsafe.some((tag) => p.getElementsByTagNameNS(W_NS, tag).length)) return;
      const style = p.getElementsByTagNameNS(W_NS, "pStyle")[0];
      const styleVal = style ? (style.getAttributeNS(W_NS, "val") || "") : "";
      if (/heading|titre|title|заголов/i.test(styleVal)) return;
      const runs = Array.from(p.getElementsByTagNameNS(W_NS, "r"));
      let seg = [];
      let textAll = "";
      const flush = () => {
        if (!seg.length) return;
        const text = seg.map((r) => Array.from(r.getElementsByTagNameNS(W_NS, "t")).map((t) => t.textContent).join("")).join("");
        if (!text.trim()) { seg = []; return; }
        const hres = humanize(text, level);
        const firstTs = Array.from(seg[0].getElementsByTagNameNS(W_NS, "t"));
        if (firstTs.length) {
          firstTs[0].textContent = hres.text;
          firstTs[0].setAttribute("xml:space", "preserve");
          firstTs.slice(1).forEach((t) => { t.textContent = ""; });
        }
        seg.slice(1).forEach((r) => Array.from(r.getElementsByTagNameNS(W_NS, "t")).forEach((t) => { t.textContent = ""; }));
        replaced += hres.report.replaced;
        changed++;
        seg = [];
      };
      runs.forEach((r) => {
        const rRefs = r.getElementsByTagNameNS(W_NS, "footnoteReference").length + r.getElementsByTagNameNS(W_NS, "endnoteReference").length;
        if (rRefs) { flush(); return; }
        seg.push(r);
      });
      flush();
      const txt = Array.from(p.getElementsByTagNameNS(W_NS, "t")).map((t) => t.textContent).join("");
      textAll += txt;
    });
    const outXml = new XMLSerializer().serializeToString(doc);
    return { xml: outXml, replaced: replaced, changed: changed, notes: notes };
  }

  async function footTest() {
    const docXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Il est important de noter que la responsabilité civile repose sur la faute prouvée, ce qui suppose un examen attentif des circonstances.</w:t></w:r><w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:footnoteReference w:id="1"/></w:r><w:r><w:t> Cette règle demeure la base du raisonnement juridique classique.</w:t></w:r></w:p></w:body></w:document>';
    const footXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:footnotes xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:footnote w:id="1"><w:p><w:r><w:t>Source : Code civil, article 1240.</w:t></w:r></w:p></w:footnote></w:footnotes>';
    const zip = new JSZip();
    zip.file("[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/footnotes.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml"/></Types>');
    zip.file("_rels/.rels", '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
    zip.file("word/_rels/document.xml.rels", '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footnotes" Target="footnotes.xml"/></Relationships>');
    zip.file("word/document.xml", docXml);
    zip.file("word/footnotes.xml", footXml);
    const buf = await zip.generateAsync({ type: "blob" });
    await loadDocxFile(new File([buf], "test-notes.docx"));
    const before = (await (await JSZip.loadAsync(buf)).file("word/document.xml").async("string")).match(/footnoteReference/g).length;
    const res = humanizeDocxXml(state.docxXml, "balanced");
    const after = (res.xml.match(/footnoteReference/g) || []).length;
    const reopened = await JSZip.loadAsync(buf);
    const footKept = !!reopened.file("word/footnotes.xml");
    const panel = document.createElement("div");
    panel.id = "foottest";
    panel.style.cssText = "position:fixed;left:12px;bottom:12px;z-index:9999;background:#fff;color:#111;padding:10px;font:13px monospace;border:2px solid #111";
    panel.textContent = "footnotes before=" + before + " after=" + after + " part=" + footKept + " notes=" + res.notes + " changed=" + res.changed;
    document.body.appendChild(panel);
  }
  if (location.search.indexOf("foottest=1") >= 0) setTimeout(footTest, 600);

  function idbGet(key) {
    return new Promise((resolve) => {
      try {
        const req = indexedDB.open("nimba", 1);
        req.onupgradeneeded = () => { try { req.result.createObjectStore("files"); } catch (e) {} };
        req.onerror = () => resolve(null);
        req.onsuccess = () => {
          try {
            const tx = req.result.transaction("files", "readonly");
            const q = tx.objectStore("files").get(key);
            q.onsuccess = () => resolve(q.result || null);
            q.onerror = () => resolve(null);
          } catch (e) { resolve(null); }
        };
      } catch (e) { resolve(null); }
    });
  }

  /* ---------- Interface ---------- */
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.add("on");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove("on"), 3000);
  }
  function renderScore(s, suffix) {
    $("#scoreVal").textContent = s.index + "/100";
    const bar = $("#trackBar");
    bar.style.width = s.index + "%";
    $("#track").classList.toggle("good", s.index < 35);
    $("#metrics").innerHTML = [
      "<span class='metric'><b>" + s.hits + "</b> formules IA</span>",
      "<span class='metric'><b>" + s.avg + "</b> mots/phrase</span>",
      "<span class='metric'><b>" + s.dev + "</b> écart-type</span>",
      "<span class='metric'><b>" + s.repeated + "</b> ouvertures répétées</span>",
    ].join("");
    if (suffix) $("#delta").textContent = suffix;
  }
  function setPanes(orig, out) {
    $("#origText").textContent = orig;
    $("#outText").textContent = out;
    const d = document.querySelector("#dl");
    if (d) d.disabled = !String(out || "").trim();
  }

  function isUnusable(s) {
    s = String(s || "");
    if (!s.trim()) return true;
    if (/(^|\n)\s*\**\s*(compris|bien compris|entendu)\b/i.test(s)) return true;
    if (/veuillez pr[ée]ciser|mode requis|pr[ée]cisez le mode/i.test(s)) return true;
    return false;
  }

  async function runLLM() {
    const engine = window.NimbaLLM;
    if (!engine) { toast("Moteur IA non chargé."); return; }
    const cfg = engine.config();
    const local = /localhost|127\.0\.0\.1|pollinations/.test(cfg.base || "");
    if (!cfg.model || (!cfg.key && !local)) { toast("Choisissez un fournisseur et saisissez votre clé API."); return; }
    const depthEl = document.querySelector("#depth");
    const depth = depthEl ? depthEl.value : "standard";
    const bar = document.querySelector("#llmProgress");
    const setP = (done, total) => { if (bar) bar.textContent = "Réécriture " + done + "/" + total + " blocs…"; };
    const btn = document.querySelector("#run");
    if (btn) btn.disabled = true;
    try {
      if (state.docxXml) {
        const beforeText = previewFromDocx(state.docxXml);
        const res = await engine.humanizeDocx(state.docxXml, depth, setP);
        state.docxXmlNew = res.xml;
        state.original = beforeText;
        state.output = previewFromDocx(res.xml);
        if (isUnusable(state.output)) throw new Error("Réponse inutilisable du service gratuit");
        setPanes(beforeText, state.output);
        renderScore(analyze(state.output), "Indice avant : " + analyze(beforeText).index + "/100");
        $("#result").hidden = false;
        $("#outName").textContent = ($("#title").value.trim() || "document") + "-humanise.docx";
        $("#result").scrollIntoView({ behavior: "smooth", block: "start" });
        toast("Réécriture IA : " + res.changed + " bloc(s) réécrit(s), " + res.notes + " appel(s) de note conservé(s)" + (res.reverted ? ", " + res.reverted + " bloc(s) laissé(s) intact(s)" : "") + ".");
        return;
      }
      const text = $("#input").value.trim();
      if (!text) { toast("Collez d’abord un texte."); return; }
      const res = await engine.humanizeText(text, depth, setP);
      state.original = text;
      state.output = res.text;
      if (isUnusable(res.text)) throw new Error("Réponse inutilisable du service gratuit");
      setPanes(text, res.text);
      renderScore(analyze(res.text), "Indice avant : " + analyze(text).index + "/100");
      $("#result").hidden = false;
      $("#outName").textContent = ($("#title").value.trim() || "document") + "-humanise.docx";
      $("#result").scrollIntoView({ behavior: "smooth", block: "start" });
      toast("Réécriture IA terminée" + (res.reverted ? " — " + res.reverted + " bloc(s) inchangé(s)" : "") + ".");
    } catch (e) {
      console.error(e);
      let done = false;
      try {
        const lvl = ($("#level") && $("#level").value) || "balanced";
        if (state.docxXml) {
          const beforeText = previewFromDocx(state.docxXml);
          const res2 = humanizeDocxXml(state.docxXml, lvl);
          state.docxXmlNew = res2.xml;
          state.original = beforeText;
          state.output = previewFromDocx(res2.xml);
          setPanes(beforeText, state.output);
          renderScore(analyze(state.output), "Indice avant : " + analyze(beforeText).index + "/100");
          $("#outName").textContent = ($("#title").value.trim() || "document") + "-humanise.docx";
          done = true;
        } else {
          const txt = $("#input").value.trim();
          if (txt) {
            const h2 = humanize(txt, lvl);
            state.original = txt;
            state.output = h2.text;
            setPanes(txt, h2.text);
            renderScore(analyze(h2.text), "Indice avant : " + analyze(txt).index + "/100");
            $("#outName").textContent = ($("#title").value.trim() || "document") + "-humanise.docx";
            done = true;
          }
        }
      } catch (e2) { console.error(e2); }
      toast((e && e.message ? e.message : "Service IA indisponible.") + (done ? " — texte traité par le moteur local, à relire." : ""));
    } finally {
      if (btn) btn.disabled = false;
      if (bar) bar.textContent = "";
    }
  }

  async function run() {
    const level = $("#level").value;
    const engineSel = document.querySelector("#engine");
    if (engineSel && engineSel.value === "llm") { await runLLM(); return; }
    if (state.docxXml) {
      const originalText = previewFromDocx(state.docxXml);
      const res = humanizeDocxXml(state.docxXml, level);
      state.docxXmlNew = res.xml;
      state.output = previewFromDocx(res.xml);
      state.original = originalText;
      const before = analyze(originalText);
      const after = analyze(state.output);
      setPanes(originalText, state.output);
      renderScore(after, "Indice avant : " + before.index + "/100");
      $("#result").hidden = false;
      $("#outName").textContent = ($("#title").value.trim() || "document") + "-humanise.docx";
      $("#result").scrollIntoView({ behavior: "smooth", block: "start" });
      toast("Document humanisé — " + res.replaced + " formule(s) remplacée(s), " + res.notes + " note(s) conservée(s).");
      return;
    }
    const text = $("#input").value.trim();
    if (!text) { toast("Collez d’abord un texte ou déposez un document."); return; }
    const before = analyze(text);
    const h = humanize(text, level);
    const after = analyze(h.text);
    state.original = text;
    state.output = h.text;
    setPanes(text, h.text);
    renderScore(after, "Indice avant : " + before.index + "/100");
    $("#result").hidden = false;
    $("#outName").textContent = ($("#title").value.trim() || "document") + "-humanise.docx";
    $("#result").scrollIntoView({ behavior: "smooth", block: "start" });
    toast("Texte humanisé — " + h.report.replaced + " formule(s) remplacée(s).");
  }

  function setSource(name, text) {
    state.name = name || "document";
    $("#title").value = (name || "document").replace(/\.[^.]+$/, "");
    $("#input").value = text;
    $("#srcInfo").textContent = "Source : " + (name || "texte collé") + " — " + text.length + " caractères.";
  }

  document.addEventListener("DOMContentLoaded", () => {
    $("#run").addEventListener("click", run);
    $("#clear").addEventListener("click", () => {
      $("#input").value = "";
      state.output = "";
      state.docxZip = null; state.docxXml = null; state.docxXmlNew = null; state.docxNotes = 0;
      setPanes("", "");
      $("#outName").textContent = "—";
      $("#delta").textContent = "";
      $("#seg").hidden = true;
      $("#srcInfo").textContent = "Aucun fichier chargé.";
      renderScore({ hits: 0, avg: 0, dev: 0, repeated: 0, index: 0 }, "");
      $("#scoreVal").textContent = "—";
      $("#trackBar").style.width = "0%";
    });
    $("#seg").addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      $("#seg").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
      document.querySelectorAll(".pane").forEach((p) => p.classList.toggle("on", p.dataset.pane === b.dataset.v));
    });
    $("#copy").addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(state.output || $("#outText").textContent); toast("Texte copié."); }
      catch (e) { toast("Copie impossible dans ce navigateur."); }
    });
    function licence() { return window.NimbaLicence; }
  function refreshLicence() {
    const el = $("#cleState");
    if (!el || !licence()) return;
    const s = licence().status();
    el.textContent = "Essais gratuits : " + s.freeLeft + "/" + s.free + " · clés : " + s.keys;
  }
  function useKey() {
    if (!licence()) return false;
    const res = licence().consume();
    refreshLicence();
    if (!res.ok) return false;
    const el = $("#cleState");
    if (el && res.kind === "trial") el.textContent = "Essai gratuit " + (licence().FREE - res.left) + "/" + licence().FREE + " utilisé.";
    return true;
  }
  refreshLicence();
  $("#dl").addEventListener("click", async () => {
      try {
        let blob;
        if (state.docxZip && state.docxXmlNew) {
          state.docxZip.file("word/document.xml", state.docxXmlNew);
          const buf = await state.docxZip.generateAsync({ type: "arraybuffer", compression: "DEFLATE" });
          blob = new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
        } else {
          blob = await toDocx(state.output || $("#outText").textContent);
        }
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = ($("#title").value.trim() || "document") + "-humanise.docx";
        a.rel = "noopener";
        document.body.appendChild(a);
        a.click();
        setTimeout(function () { URL.revokeObjectURL(url); if (a.parentNode) a.parentNode.removeChild(a); }, 4000);
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        toast("Document Word généré."); refreshLicence();
      } catch (e) { toast("Export impossible : " + e.message); }
    });


    // Document Word transmis depuis l’application principale (notes conservées)
    if (location.search.indexOf("from=docx") >= 0) {
      (async () => {
        try {
          const rec = await idbGet("nimba-docx");
          if (rec && rec.blob) {
            await loadDocxFile(new File([rec.blob], rec.name || "document.docx"));
            toast("Document Word chargé — notes de bas de page conservées.");
          }
        } catch (e) { toast("Reprise du document impossible : " + e.message); }
      })();
    }

    const drop = $("#drop"), file = $("#file");
    drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("drag"); });
    drop.addEventListener("dragleave", () => drop.classList.remove("drag"));
    drop.addEventListener("drop", async (e) => {
      e.preventDefault();
      drop.classList.remove("drag");
      if (e.dataTransfer.files.length) await loadFile(e.dataTransfer.files[0]);
    });
    file.addEventListener("change", async () => { if (file.files.length) await loadFile(file.files[0]); file.value = ""; });

    async function loadFile(f) {
      const ext = (f.name.split(".").pop() || "").toLowerCase();
      try {
        if (ext === "docx" || ext === "docm") { await loadDocxFile(f); }
        else if (["txt", "md", "markdown", "csv"].includes(ext)) setSource(f.name, await f.text());
        else throw new Error("Format non pris en charge : déposez un .docx, .txt ou .md.");
        toast("Document chargé.");
      } catch (err) { toast(err.message); }
    }

    // Reprise d’un document envoyé depuis l’application principale
    try {
      let handoff = null;
      try { handoff = localStorage.getItem("nimba-humanize"); } catch (e1) {}
      if (!handoff) { try { handoff = sessionStorage.getItem("nimba-humanize"); } catch (e2) {} }
      if (handoff) {
        const d = JSON.parse(handoff);
        try { localStorage.removeItem("nimba-humanize"); } catch (e3) {}
        try { sessionStorage.removeItem("nimba-humanize"); } catch (e4) {}
        if (d && d.text) { setSource(d.name || "document", d.text); toast("Document reçu du Watermark Remover."); }
      }
    } catch (e) { /* stockage indisponible */ }

      if (location.hash.indexOf("#t=") === 0) {
        try {
          const bin = atob(location.hash.slice(3));
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          const text = new TextDecoder("utf-8").decode(bytes);
          if (text) { setSource("document", text); history.replaceState(null, "", location.pathname + location.search); }
        } catch (e) { /* hash illisible */ }
      }
    renderScore({ hits: 0, avg: 0, dev: 0, repeated: 0, index: 0 }, "");
    $("#scoreVal").textContent = "—";
  });

  window.NimbaHumanizer = { humanize: humanize, analyze: analyze, runLLM: runLLM };
})();
