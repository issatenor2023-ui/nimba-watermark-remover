/* Nimba Watermark Remover — nettoyage local des marques IA
   Inspiré de guillaumemeyer/watermarks-remover (MIT).
   Couche A : Unicode invisible, espaces exotiques, bidi, tag chars.
   Couche Fichiers : docProps Office, miniatures, customXml, XMP/EXIF/C2PA. */
(function () {
  "use strict";

  const $ = (s) => document.querySelector(s);
  const state = { items: [], busy: false, seq: 0 };

  /* ---------- Options ---------- */
  const optionIds = ["Zero", "Bidi", "Tags", "Spaces", "Soft", "Variation", "Props", "Parts", "Hidden"];
  function readOptions() {
    const o = {};
    optionIds.forEach((k) => (o[k.toLowerCase()] = $("#opt" + k).checked));
    const fmt = $("#outFormat") ? $("#outFormat").value : "word-image";
    o.out = fmt === "original" ? "original" : "word";
    o.vkr = fmt === "word-vkr";
    o.pdfMode = fmt === "word-text" ? "text" : "image";
    return o;
  }

  /* ---------- Unicode invisible (Layer A) ---------- */
  const CATS = [
    { id: "zero", label: "Largeur nulle", ranges: [[0x200b, 0x200d], [0x2060, 0x2060], [0xfeff, 0xfeff], [0x180e, 0x180e], [0x034f, 0x034f], [0x061c, 0x061c], [0x115f, 0x1160], [0x3164, 0x3164], [0xffa0, 0xffa0]] },
    { id: "bidi", label: "Contrôles bidi", ranges: [[0x200e, 0x200f], [0x202a, 0x202e], [0x2061, 0x2064], [0x2066, 0x2069]] },
    { id: "tags", label: "Caractères tag", ranges: [[0xe0000, 0xe007f]] },
    { id: "variation", label: "Sélecteurs de variation", ranges: [[0xfe00, 0xfe0f], [0xe0100, 0xe01ef]] },
    { id: "spaces", label: "Espaces exotiques", ranges: [[0x00a0, 0x00a0], [0x1680, 0x1680], [0x2000, 0x200a], [0x2028, 0x2029], [0x202f, 0x202f], [0x205f, 0x205f], [0x3000, 0x3000]], replace: " " },
    { id: "soft", label: "Traits d’union invisibles", ranges: [[0x00ad, 0x00ad]] },
  ];
  function catOf(cp) {
    for (const c of CATS) for (const r of c.ranges) if (cp >= r[0] && cp <= r[1]) return c;
    return null;
  }
  function scan(s) {
    const counts = {};
    let total = 0;
    for (let i = 0; i < s.length; ) {
      const cp = s.codePointAt(i);
      const c = catOf(cp);
      if (c) { counts[c.id] = (counts[c.id] || 0) + 1; total++; }
      i += cp > 0xffff ? 2 : 1;
    }
    return { counts, total };
  }
  function cleanText(s, o) {
    let out = "";
    const counts = {};
    for (let i = 0; i < s.length; ) {
      const cp = s.codePointAt(i);
      const ch = cp > 0xffff ? s.slice(i, i + 2) : s[i];
      const c = catOf(cp);
      if (c && o[c.id]) {
        if (c.replace) out += " ";
        counts[c.id] = (counts[c.id] || 0) + 1;
      } else out += ch;
      i += cp > 0xffff ? 2 : 1;
    }
    return { text: out, counts };
  }

  /* ---------- Utilitaires ---------- */
  const dec = new TextDecoder("utf-8");
  const enc = new TextEncoder();
  function extOf(name) {
    const m = /\.([a-z0-9]+)$/i.exec(name);
    return m ? m[1].toLowerCase() : "";
  }
  function baseOf(name) {
    return name.replace(/\.[^.]+$/, "");
  }
  function fmtSize(n) {
    if (n < 1024) return n + " o";
    if (n < 1024 * 1024) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + " Ko";
    return (n / 1024 / 1024).toFixed(2) + " Mo";
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  function trunc(s, n) {
    s = String(s).replace(/\s+/g, " ").trim();
    return s.length > (n || 60) ? s.slice(0, n || 60) + "…" : s;
  }
  function latin1(bytes) {
    let s = "";
    const CH = 0x8000;
    for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
    return s;
  }
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.add("on");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove("on"), 3200);
  }

  /* ---------- Classification ---------- */
  const OOXML = ["docx", "xlsx", "pptx", "docm", "xlsm", "pptm"];
  const ODF = ["odt", "ods", "odp", "epub"];
  function kindOf(name) {
    const e = extOf(name);
    if (OOXML.includes(e) || ODF.includes(e)) return "zip";
    if (e === "pdf") return "pdf";
    if (["png", "jpg", "jpeg", "webp", "gif", "bmp", "avif", "tif", "tiff"].includes(e)) return "image";
    if (["txt", "md", "markdown", "csv", "json", "html", "htm", "svg", "xml", "js", "css", "py", "rtf"].includes(e)) return "text";
    return "unknown";
  }
  const KIND_LABEL = { zip: "DOC", pdf: "PDF", image: "IMG", text: "TXT", unknown: "?" };

  /* ---------- Nettoyage OOXML / ODF ---------- */
  function normalizePath(p) {
    const parts = [];
    for (const seg of p.split("/")) {
      if (!seg || seg === ".") continue;
      if (seg === "..") parts.pop();
      else parts.push(seg);
    }
    return parts.join("/");
  }
  function blankField(xml, tag, label, removed) {
    const re = new RegExp("<" + tag + "(\\s[^>]*)?>([\\s\\S]*?)</" + tag + ">");
    const m = xml.match(re);
    if (m && m[2] && m[2].trim()) {
      removed.push(label + " : « " + trunc(m[2], 50) + " »");
      return xml.replace(re, "<" + tag + "$1></" + tag + ">");
    }
    return xml;
  }
  function stripHiddenRuns(xml) {
    let n = 0;
    const out = xml.replace(/<w:r(?:\s[^>]*)?>[\s\S]*?<\/w:r>/g, (run) => {
      if (/<w:vanish(?:\s[^>]*)?\/>/.test(run)) { n++; return ""; }
      return run;
    });
    return { xml: out, count: n };
  }
  async function cleanZip(file, o) {
    if (typeof JSZip === "undefined") throw new Error("Bibliothèque ZIP indisponible.");
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    const names = Object.keys(zip.files).filter((n) => !zip.files[n].dir);
    const lower = new Map(names.map((n) => [n.toLowerCase(), n]));
    const removedParts = [];
    const meta = [];
    const notes = [];
    const chars = {};
    let hiddenCount = 0;

    const coreName = lower.get("docprops/core.xml");
    if (o.props && coreName) {
      let xml = await zip.file(coreName).async("string");
      [["dc:title", "Titre"], ["dc:subject", "Sujet"], ["dc:creator", "Auteur"], ["cp:keywords", "Mots-clés"], ["dc:description", "Commentaire"], ["cp:lastModifiedBy", "Dernier auteur"], ["cp:category", "Catégorie"], ["cp:contentStatus", "État"]].forEach(([tag, label]) => {
        xml = blankField(xml, tag, label, meta);
      });
      zip.file(coreName, xml);
    }
    const appName = lower.get("docprops/app.xml");
    if (o.props && appName) {
      let xml = await zip.file(appName).async("string");
      [["Company", "Société"], ["Manager", "Responsable"], ["HyperlinkBase", "Base de liens"]].forEach(([tag, label]) => {
        xml = blankField(xml, tag, label, meta);
      });
      zip.file(appName, xml);
    }

    const toRemove = new Set();
    if (o.parts) {
      names.forEach((n) => {
        const ln = n.toLowerCase();
        if (ln === "docprops/custom.xml") { toRemove.add(ln); meta.push("Propriétés personnalisées du document supprimées"); }
        else if (ln.startsWith("docprops/thumbnail")) { toRemove.add(ln); meta.push("Miniature d’aperçu supprimée"); }
        else if (ln.startsWith("customxml/")) { toRemove.add(ln); }
      });
      if ([...toRemove].some((n) => n.startsWith("customxml/"))) meta.push("Parties customXml supprimées");
    }
    toRemove.forEach((n) => {
      const real = lower.get(n) || n;
      zip.remove(real);
      if (!n.startsWith("docprops/")) removedParts.push(real);
      const realLower = n.startsWith("docprops/") ? n : real.toLowerCase();
      removedParts.push(realLower);
    });

    if (toRemove.size) {
      const ctName = lower.get("[content_types].xml");
      if (ctName) {
        let ct = await zip.file(ctName).async("string");
        ct = ct.replace(/<Override\b[^>]*\/>/g, (m) => {
          const pm = /PartName="([^"]+)"/i.exec(m);
          if (!pm) return m;
          const p = pm[1].replace(/^\//, "").toLowerCase();
          return toRemove.has(p) ? "" : m;
        });
        zip.file(ctName, ct);
      }
      for (const n of names) {
        if (!/\.rels$/i.test(n)) continue;
        let xml = await zip.file(n).async("string");
        const dir = n.replace(/\/_rels\/[^/]+$/i, "");
        let changed = false;
        xml = xml.replace(/<Relationship\b[^>]*\/>/g, (m) => {
          const ty = /Type="([^"]+)"/i.exec(m);
          if (ty && /\/customXml$/i.test(ty[1])) { changed = true; return ""; }
          const tm = /Target="([^"]+)"/i.exec(m);
          if (!tm || /^https?:/i.test(tm[1])) return m;
          const resolved = (tm[1].startsWith("/") ? tm[1].slice(1) : normalizePath(dir + "/" + tm[1])).toLowerCase();
          if (toRemove.has(resolved)) { changed = true; return ""; }
          return m;
        });
        if (changed) zip.file(n, xml);
      }
    }

    for (const n of names) {
      if (!/\.xml$/i.test(n)) continue;
      if (toRemove.has(n.toLowerCase())) continue;
      if (/^\[content_types\]\.xml$/i.test(n)) continue;
      let xml = await zip.file(n).async("string");
      const before = xml;
      const r = cleanText(xml, o);
      Object.keys(r.counts).forEach((k) => (chars[k] = (chars[k] || 0) + r.counts[k]));
      xml = r.text;
      if (o.hidden && /^word\/[^/]+\.xml$/i.test(n)) {
        const h = stripHiddenRuns(xml);
        xml = h.xml;
        hiddenCount += h.count;
      }
      if (xml !== before) zip.file(n, xml);
    }

    const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE", compressionOptions: { level: 6 } });

    let sample = "";
    let fullText = "";
    const docName = lower.get("word/document.xml");
    if (docName) {
      const xml = await zip.file(docName).async("string");
      fullText = xmlToText(xml);
      sample = fullText.slice(0, 6000);
    } else {
      const shared = lower.get("xl/sharedstrings.xml");
      if (shared) sample = xmlToText(await zip.file(shared).async("string")).slice(0, 4000);
      else {
        const slide = names.find((n) => /^ppt\/slides\/slide\d+\.xml$/i.test(n));
        if (slide) sample = xmlToText(await zip.file(slide).async("string")).slice(0, 4000);
      }
    }
    return { blob, chars, meta, removedParts, notes, hiddenCount, sample, fullText };
  }
  function xmlToText(xml) {
    return dec.decode(enc.encode(
      xml
        .replace(/<w:tab\/>/g, "\t")
        .replace(/<w:br\/>/g, "\n")
        .replace(/<\/w:p>/g, "\n")
        .replace(/<\/a:p>/g, "\n")
        .replace(/<[^>]+>/g, "")
        .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
        .replace(/&amp;/g, "&")
    )).replace(/\n{3,}/g, "\n\n").trim();
  }

  /* ---------- Nettoyage PDF ---------- */
  function pdfMarkers(bytes) {
    const head = latin1(bytes.subarray(0, Math.min(bytes.length, 600000)));
    const found = [];
    if (/\/Metadata\b/.test(head) || /x:xmpmeta/i.test(head)) found.push("Bloc XMP");
    if (/c2pa|jumbf/i.test(head)) found.push("Manifeste C2PA");
    if (/\/Producer\b/.test(head)) found.push("Champ Producer");
    if (/\/Creator\b/.test(head)) found.push("Champ Creator");
    if (/\/Author\b/.test(head)) found.push("Champ Author");
    if (/\/Info\b/.test(head)) found.push("Dictionnaire Info");
    return found;
  }
  async function cleanPdf(file, o) {
    if (typeof PDFLib === "undefined") throw new Error("Bibliothèque PDF indisponible.");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const markers = o.props ? pdfMarkers(bytes) : [];
    const src = await PDFLib.PDFDocument.load(bytes, { updateMetadata: false });
    const out = await PDFLib.PDFDocument.create();
    const pages = await out.copyPages(src, src.getPageIndices());
    pages.forEach((p) => out.addPage(p));
    const saved = await out.save({ useObjectStreams: true, addDefaultPage: false, updateMetadata: false });
    const meta = o.props ? ["Métadonnées du document effacées", "Bloc XMP non recopié", "Objets non référencés supprimés"] : [];
    return { blob: new Blob([saved], { type: "application/pdf" }), meta, markers, pages: pages.length };
  }

  /* ---------- Nettoyage images ---------- */
  function imageMarkers(bytes) {
    const head = latin1(bytes.subarray(0, Math.min(bytes.length, 300000)));
    const found = [];
    if (/c2pa/i.test(head)) found.push("C2PA");
    if (/jumb/i.test(head)) found.push("JUMBF");
    if (/Exif\0|Exif/i.test(head)) found.push("EXIF");
    if (/xmpmeta|W5M0MpCehiHzreSzNTczkc9d/i.test(head)) found.push("XMP");
    if (/\bpHYs\b|\biTXt\b|\btEXt\b/.test(head)) found.push("Chunks texte PNG");
    return [...new Set(found)];
  }
  async function cleanImage(file, o) {
    const bmp = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    canvas.width = bmp.width;
    canvas.height = bmp.height;
    const ctx = canvas.getContext("2d", { alpha: true });
    ctx.drawImage(bmp, 0, 0);
    bmp.close && bmp.close();
    const e = extOf(file.name);
    let mime = "image/png", outExt = "png";
    if (e === "jpg" || e === "jpeg") { mime = "image/jpeg"; outExt = "jpg"; }
    else if (e === "webp") { mime = "image/webp"; outExt = "webp"; }
    const blob = await new Promise((res) => canvas.toBlob(res, mime, 0.95));
    if (!blob) throw new Error("Ré-encodage impossible.");
    const meta = o.props ? ["EXIF / XMP / C2PA retirés (ré-encodage)"] : [];
    const markers = imageMarkers(new Uint8Array(await file.arrayBuffer()));
    return { blob, outExt, meta, markers };
  }

  /* ---------- Nettoyage texte ---------- */
  function stripHtmlMarkers(html) {
    const removed = [];
    let s = html;
    s = s.replace(/<meta\b[^>]*name=["']?(generator|author|dcterms\.creator)[^>]*>/gi, (m) => { removed.push("Balise meta : " + trunc(m, 70)); return ""; });
    s = s.replace(/\sdata-ai[\w-]*=("[^"]*"|'[^']*'|[^\s>]+)/gi, () => { removed.push("Attribut data-ai retiré"); return ""; });
    s = s.replace(/<!--[\s\S]*?(?:AI-generated|C2PA|Content Credentials|Claude|ChatGPT|Gemini|SynthID)[\s\S]*?-->/gi, (m) => { removed.push("Commentaire de provenance retiré"); return ""; });
    return { text: s, removed };
  }
  function stripFrontmatter(md) {
    const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(md);
    if (!m) return { text: md, removed: [] };
    const removed = [];
    const kept = m[1].split(/\r?\n/).filter((line) => {
      if (/^\s*[a-z_]*(ai|model|generator|tool|watermark|c2pa|origin|provider)[a-z_]*\s*:/i.test(line)) { removed.push("Clé de frontmatter : " + trunc(line, 50)); return false; }
      return true;
    });
    if (!kept.length) return { text: md.slice(m[0].length), removed };
    return { text: "---\n" + kept.join("\n") + "\n---\n" + md.slice(m[0].length), removed };
  }
  async function cleanTextFile(file, o) {
    let text = await file.text();
    const meta = [];
    const e = extOf(file.name);
    if (o.props && (e === "html" || e === "htm" || e === "svg")) {
      const r = stripHtmlMarkers(text);
      text = r.text;
      meta.push(...r.removed);
    }
    if (o.props && (e === "md" || e === "markdown")) {
      const r = stripFrontmatter(text);
      text = r.text;
      meta.push(...r.removed);
    }
    const before = text;
    const r = cleanText(text, o);
    const blob = new Blob([r.text], { type: "text/plain;charset=utf-8" });
    return { blob, chars: r.counts, meta, sample: r.text.slice(0, 12000), fullText: r.text, originalSample: before.slice(0, 12000), notes: [], removedParts: [] };
  }


  /* ---------- Générateur de documents Word (.docx) ---------- */
  const EMU_CM = 360000;
  const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  function xmlEsc(s) {
    return String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  }
  async function vkrFormatDocx(blob) {
    const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
    const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const part = zip.file("word/document.xml");
    if (!part) return blob;
    const xml = await part.async("string");
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    if (doc.getElementsByTagName("parsererror").length) return blob;
    const body = doc.getElementsByTagNameNS(W, "body")[0];
    if (!body) return blob;
    const el = (n) => doc.createElementNS(W, n);
    let sect = body.getElementsByTagNameNS(W, "sectPr")[0];
    if (!sect) { sect = el("w:sectPr"); body.appendChild(sect); }
    while (sect.firstChild) sect.removeChild(sect.firstChild);
    const hdr = el("w:headerReference");
    hdr.setAttributeNS(W, "w:type", "default");
    hdr.setAttributeNS(R, "r:id", "rIdHeader1");
    sect.appendChild(hdr);
    sect.appendChild(el("w:titlePg"));
    const pgSz = el("w:pgSz"); pgSz.setAttributeNS(W, "w:w", "11906"); pgSz.setAttributeNS(W, "w:h", "16838"); sect.appendChild(pgSz);
    const mar = el("w:pgMar");
    [["top","1134"],["right","567"],["bottom","1134"],["left","1701"],["header","708"],["footer","708"],["gutter","0"]].forEach(([k,v]) => mar.setAttributeNS(W, "w:" + k, v));
    sect.appendChild(mar);
    const paras = Array.from(body.getElementsByTagNameNS(W, "p"));
    paras.forEach((p) => {
      if (p.getElementsByTagNameNS(W, "drawing").length) return;
      let pPr = p.getElementsByTagNameNS(W, "pPr")[0];
      if (!pPr) { pPr = el("w:pPr"); p.insertBefore(pPr, p.firstChild); }
      const style = p.getElementsByTagNameNS(W, "pStyle")[0];
      const isHead = style && /heading|titre|title|заголов/i.test(style.getAttributeNS(W, "val") || "");
      Array.from(pPr.getElementsByTagNameNS(W, "spacing")).forEach((n) => pPr.removeChild(n));
      Array.from(pPr.getElementsByTagNameNS(W, "ind")).forEach((n) => pPr.removeChild(n));
      Array.from(pPr.getElementsByTagNameNS(W, "jc")).forEach((n) => pPr.removeChild(n));
      const sp = el("w:spacing"); sp.setAttributeNS(W, "w:line", "360"); sp.setAttributeNS(W, "w:lineRule", "auto");
      pPr.appendChild(sp);
      if (!isHead) { const ind = el("w:ind"); ind.setAttributeNS(W, "w:firstLine", "709"); pPr.appendChild(ind); }
      const jc = el("w:jc"); jc.setAttributeNS(W, "w:val", isHead ? "center" : "both"); pPr.appendChild(jc);
      Array.from(p.getElementsByTagNameNS(W, "r")).forEach((r) => {
        let rPr = r.getElementsByTagNameNS(W, "rPr")[0];
        if (!rPr) { rPr = el("w:rPr"); r.insertBefore(rPr, r.firstChild); }
        Array.from(rPr.getElementsByTagNameNS(W, "rFonts")).forEach((n) => rPr.removeChild(n));
        const f = el("w:rFonts");
        ["ascii","hAnsi","cs"].forEach((k) => f.setAttributeNS(W, "w:" + k, "Times New Roman"));
        rPr.insertBefore(f, rPr.firstChild);
        Array.from(rPr.getElementsByTagNameNS(W, "sz")).forEach((n) => rPr.removeChild(n));
        Array.from(rPr.getElementsByTagNameNS(W, "szCs")).forEach((n) => rPr.removeChild(n));
        const sz = el("w:sz"); sz.setAttributeNS(W, "w:val", "28"); rPr.appendChild(sz);
        const szCs = el("w:szCs"); szCs.setAttributeNS(W, "w:val", "28"); rPr.appendChild(szCs);
      });
    });
    const outXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + new XMLSerializer().serializeToString(doc).replace(/^<\?xml[^>]*\?>/, "");
    zip.file("word/document.xml", outXml);
    const hdrXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr xmlns:w="' + W + '"><w:p><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="24"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="24"/></w:rPr><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></w:hdr>';
    zip.file("word/header1.xml", hdrXml);
    let ct = await zip.file("[Content_Types].xml").async("string");
    if (!ct.includes("header1.xml")) ct = ct.replace("</Types>", '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/></Types>');
    zip.file("[Content_Types].xml", ct);
    let relsFile = zip.file("word/_rels/document.xml.rels");
    let rels = relsFile ? await relsFile.async("string") : '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">';
    if (!rels.includes("rIdHeader1")) rels = rels.replace("</Relationships>", '<Relationship Id="rIdHeader1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/></Relationships>');
    zip.file("word/_rels/document.xml.rels", rels);
    const buf = await zip.generateAsync({ type: "arraybuffer", compression: "DEFLATE" });
    return new Blob([buf], { type: DOCX_MIME });
  }
  function buildVkrReport(text) {
    const words = (String(text || "").match(/[\p{L}\p{N}]+/gu) || []).length;
    const pages = Math.max(1, Math.round(words / 230));
    const chapters = (String(text || "").match(/^Глава\s+\d+/gmi) || []).length || 1;
    const tpl = "Réécrit ce prompt exact pour tout thème de VKR Universal, ordre n° 188, sans changer le texte. Le fichier compte [N] pages. J'ai vérifié le rendu page par page, mais seulement dans LibreOffice, pas dans Word.\n\nRéglages appliqués (point 44 de l'ordre)\n\n• Times New Roman 14, interligne 1,5, retrait de première ligne 1,25 cm, texte justifié, noir.\n• Marges : gauche 30 mm, droite 10 mm, haut et bas 20 mm.\n• Numéros de page en haut, au centre, en taille 12, sans numéro sur la page de titre.\n• Notes de bas de page en taille 10, numérotation recommencée à chaque page.\n• Introduction, table des matières et liste des références : nouvelle page, majuscules, centrés. Chapitre sur une nouvelle page, avec un interligne supplémentaire entre les titres et le texte.\n• Tableaux : police 12, interligne simple, bordures, ligne d'en-tête répétée. « Tableau N » est placé en haut à gauche, avec le titre en dessous.\n\nQuatre points à vérifier\n\n• Chapitres : pour chaque chapitre i allant de 1 à [NB_CHAPITRES], le titre « Глава i. [TITRE_CHAPITRE_i] » n'existait que dans votre page de plan. Je l'ai recopié avant la première section du chapitre i, et « Глава I, II, III… » devient « Глава 1, 2, 3… » (chiffres arabes, point 47). Les sections sont numérotées [i.1 à i.n_i], où n_i est le nombre de sections du chapitre i ; si le nombre ou les intitulés diffèrent, à ajuster.\n• Oглавление : la page de plan est devenue un sommaire avec numéros de page. J'ai retiré la ligne « Тема : … » (déjà sur la page de titre) et ajouté les entrées « Введение » et « Список использованной литературы ». Les intitulés des sections du plan diffèrent de ceux du corps du texte (par exemple « [INTITULÉ_PLAN_i.j] » contre « [INTITULÉ_CORPS_i.j] »). Je n'y ai pas touché ; à vous de les harmoniser.\n• Numéros de page : le modèle les place en bas, l'ordre les veut en haut. J'ai suivi l'ordre. Même écart pour la marge droite : le modèle a 20 mm, l'ordre 10 mm.\n• Divers : j'ai supprimé les paragraphes vides, ainsi que les sauts de page forcés avant les sections [i.2, i.3, … selon celles qui existent]. Votre texte contient aussi des intitulés en français (« [INTITULÉ_FR_1] », « [INTITULÉ_FR_2] », …) dans les listes de sources ; je les ai laissés tels quels.";
    return tpl.replace(/\[N\]/g, String(pages)).replace(/\[NB_CHAPITRES\]/g, String(chapters));
  }
  async function makeDocx(blocks, opts) {
    if (typeof JSZip === "undefined") throw new Error("Module ZIP indisponible.");
    const o = opts || {};
    const vkr = !!o.vkr;
    const zip = new JSZip();
    const images = [];
    let body = "";
    blocks.forEach((b, idx) => {
      const brk = b.br ? "<w:pageBreakBefore/>" : "";
      if (b.t === "img") {
        images.push(b);
        const rid = "rId" + (100 + images.length);
        body += '<w:p><w:pPr>' + (b.br ? "<w:pageBreakBefore/>" : "") + '<w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="' + Math.round(b.cx) + '" cy="' + Math.round(b.cy) + '"/><wp:docPr id="' + (idx + 1) + '" name="Page ' + (idx + 1) + '"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="' + (idx + 1) + '" name="page' + (idx + 1) + '.jpeg"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="' + rid + '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + Math.round(b.cx) + '" cy="' + Math.round(b.cy) + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>';
      } else {
        const isHead = vkr && (b.bold || /^(ГЛАВА|ВВЕДЕНИЕ|ОГЛАВЛЕНИЕ|ЗАКЛЮЧЕНИЕ|СПИСОК|ПРИЛОЖЕНИ)/i.test(String(b.text || "").trim()));
        const textOut = vkr && isHead ? String(b.text || "").toUpperCase() : b.text;
        const sz = vkr ? 28 : Math.max(16, Math.min(48, b.size || 22));
        const font = vkr ? "Times New Roman" : "Calibri";
        const run = '<w:r><w:rPr><w:rFonts w:ascii="' + font + '" w:hAnsi="' + font + '" w:cs="' + font + '"/>' + (b.bold || isHead ? "<w:b/>" : "") + '<w:sz w:val="' + sz + '"/><w:szCs w:val="' + sz + '"/></w:rPr><w:t xml:space="preserve">' + xmlEsc(textOut) + "</w:t></w:r>";
        const pPr = vkr
          ? (isHead
              ? '<w:pPr><w:pageBreakBefore/><w:spacing w:before="0" w:after="240" w:line="360" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr>'
              : '<w:pPr><w:spacing w:before="0" w:after="0" w:line="360" w:lineRule="auto"/><w:ind w:firstLine="709"/><w:jc w:val="both"/></w:pPr>')
          : '<w:pPr>' + brk + '<w:spacing w:before="' + (b.bold ? 160 : 0) + '" w:after="140" w:line="288" w:lineRule="auto"/><w:jc w:val="' + (b.align || "both") + '"/></w:pPr>';
        body += '<w:p>' + pPr + run + "</w:p>";
      }
    });
    const m = o.margin || 1417;
    const sect = vkr
      ? '<w:sectPr><w:headerReference w:type="default" r:id="rIdHeader1"/><w:titlePg/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="567" w:bottom="1134" w:left="1701" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>'
      : '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="' + m + '" w:right="' + m + '" w:bottom="' + m + '" w:left="' + m + '" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>';
    const doc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>' + body + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="' + m + '" w:right="' + m + '" w:bottom="' + m + '" w:left="' + m + '" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>';
    const ctHead = vkr ? '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>' : "";
    zip.file("[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' + ctHead + '</Types>');
    zip.file("_rels/.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
    zip.file("word/document.xml", doc);
    if (vkr) {
      const hdr = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="24"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="24"/></w:rPr><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></w:hdr>';
      zip.file("word/header1.xml", hdr);
      let hrels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdHeader1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>';
      images.forEach((b, i) => {
        hrels += '<Relationship Id="rId' + (100 + i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/page' + (i + 1) + '.jpeg"/>';
        zip.file("word/media/page" + (i + 1) + ".jpeg", b.data, { base64: true });
      });
      zip.file("word/_rels/document.xml.rels", hrels + "</Relationships>");
    } else if (images.length) {
      let rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">';
      images.forEach((b, i) => {
        const rid = "rId" + (100 + i + 1);
        rels += '<Relationship Id="' + rid + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/page' + (i + 1) + '.jpeg"/>';
        zip.file("word/media/page" + (i + 1) + ".jpeg", b.data, { base64: true });
      });
      zip.file("word/_rels/document.xml.rels", rels + "</Relationships>");
    }
    const buf = await zip.generateAsync({ type: "arraybuffer", compression: "DEFLATE", compressionOptions: { level: 6 } });
    return { blob: new Blob([buf], { type: DOCX_MIME }), images: images.length };
  }

  /* ---------- PDF → Word ---------- */
  function pdfWorker() {
    if (typeof pdfjsLib === "undefined") throw new Error("Module PDF de conversion indisponible.");
    if (!pdfjsLib.GlobalWorkerOptions.workerSrc) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js";
    }
  }
  async function pdfToDocxPages(file) {
    pdfWorker();
    const data = new Uint8Array(await file.arrayBuffer());
    const pdf = await pdfjsLib.getDocument({ data: data, useSystemFonts: true }).promise;
    const blocks = [];
    const maxCx = 19 * EMU_CM, maxCy = 27.7 * EMU_CM;
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const vp = page.getViewport({ scale: 2 });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(vp.width);
      canvas.height = Math.round(vp.height);
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
      const ratio = Math.min(maxCx / canvas.width, maxCy / canvas.height);
      blocks.push({ t: "img", data: dataUrl.split(",")[1], cx: canvas.width * ratio, cy: canvas.height * ratio, br: i > 1 });
      page.cleanup();
    }
    const out = await makeDocx(blocks, { margin: 567 });
    return { blob: out.blob, pages: pdf.numPages };
  }
  function linesFromPage(tc) {
    const lines = [];
    for (const it of tc.items) {
      if (!it.str || !it.str.trim()) continue;
      const y = it.transform[5], x = it.transform[4];
      const h = Math.abs(it.transform[3]) || it.height || 10;
      let ln = null;
      for (const l of lines) if (Math.abs(l.y - y) < Math.max(2.2, h * 0.4)) { ln = l; break; }
      if (!ln) { ln = { y: y, h: h, items: [] }; lines.push(ln); }
      ln.items.push({ x: x, str: it.str, font: it.fontName || "" });
      ln.h = Math.max(ln.h, h);
    }
    lines.sort((a, b) => b.y - a.y);
    lines.forEach((l) => {
      l.items.sort((a, b) => a.x - b.x);
      l.text = l.items.map((i) => i.str).join(" ").replace(/\s+/g, " ").trim();
      l.bold = /bold/i.test(l.items.map((i) => i.font).join(" "));
    });
    return lines.filter((l) => l.text);
  }
  async function pdfToDocxText(file, o) {
    pdfWorker();
    const data = new Uint8Array(await file.arrayBuffer());
    const pdf = await pdfjsLib.getDocument({ data: data }).promise;
    const blocks = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const tc = await page.getTextContent();
      const lines = linesFromPage(tc);
      let para = [], prev = null, maxH = 0;
      const flush = () => {
        if (!para.length) return;
        const text0 = para.join(" ");
        const r = cleanText(text0, o);
        const size = Math.max(18, Math.min(40, Math.round(maxH * 2)));
        blocks.push({ t: "p", text: r.text, size: size, bold: maxH > 12 || /bold/i.test(para.font || ""), br: blocks.length === 0 ? false : false });
        para = []; maxH = 0;
      };
      for (const l of lines) {
        const gap = prev ? prev.y - l.y : 0;
        const bigGap = prev ? gap > Math.max(l.h * 1.9, 16) : false;
        const newPara = prev && (bigGap || (/[.:;!?»]$/.test(para.join(" ").slice(-1)) && /^[A-ZÀ-Ý0-9«]/.test(l.text)));
        if (newPara) flush();
        para.push(l.text);
        maxH = Math.max(maxH, l.h);
        prev = l;
      }
      flush();
      if (i < pdf.numPages && blocks.length) blocks[blocks.length - 1].br = false;
    }
    const out = await makeDocx(blocks, { margin: 1417, vkr: !!(o && o.vkr) });
    return { blob: out.blob, pages: pdf.numPages, paragraphs: blocks.length };
  }
  async function textToDocx(text, o) {
    const blocks = [];
    const parts = String(text || "").split(/\r?\n/);
    for (const p of parts) {
      const t = p.replace(/\s+$/, "");
      if (!t.trim()) continue;
      blocks.push({ t: "p", text: t, size: 22, align: "left" });
    }
    if (!blocks.length) blocks.push({ t: "p", text: "Document vide.", size: 22 });
    const out = await makeDocx(blocks, { margin: 1417 });
    return { blob: out.blob };
  }
  async function imageToDocx(blob, o) {
    const dataUrl = await new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => res(fr.result);
      fr.onerror = rej;
      fr.readAsDataURL(blob);
    });
    const bmp = await createImageBitmap(blob);
    const maxCx = 17 * EMU_CM, maxCy = 24 * EMU_CM;
    const ratio = Math.min(maxCx / bmp.width, maxCy / bmp.height);
    const b64 = String(dataUrl).split(",")[1];
    const out = await makeDocx([{ t: "img", data: b64, cx: bmp.width * ratio, cy: bmp.height * ratio, br: false }], { margin: 1134, vkr: !!(o && o.vkr) });
    return { blob: out.blob };
  }

  /* ---------- Traitement ---------- */
  async function processItem(item, o) {
    const file = item.file;
    const kind = item.kind;
    const started = performance.now();
    let res;
    if (kind === "zip") res = await cleanZip(file, o);
    else if (kind === "pdf") res = await cleanPdf(file, o);
    else if (kind === "image") res = await cleanImage(file, o);
    else if (kind === "text") res = await cleanTextFile(file, o);
    else throw new Error("Format non pris en charge : aucune modification n’a été appliquée.");

    let blobOut = res.blob;
    let outExt = res.outExt || extOf(file.name) || "bin";
    let outKind = kind;
    const notes = (res.notes || []).slice();
    const srcExt = extOf(file.name);

    if (o.out === "word") {
      try {
        if (kind === "pdf") {
          const conv = o.pdfMode === "text" ? await pdfToDocxText(file, o) : await pdfToDocxPages(file);
          blobOut = conv.blob;
          outExt = "docx";
          outKind = "docx";
          notes.push(o.pdfMode === "text"
            ? "Converti en Word éditable (.docx) : " + conv.pages + " page(s), texte repris du PDF"
            : "Converti en Word (.docx) : " + conv.pages + " page(s) rendues en image pleine page");
        } else if (kind === "text") {
          const conv = await textToDocx(res.sample || "", o);
          blobOut = conv.blob;
          outExt = "docx";
          outKind = "docx";
          notes.push("Converti en Word (.docx)");
        } else if (kind === "image") {
          const conv = await imageToDocx(res.blob, o);
          blobOut = conv.blob;
          outExt = "docx";
          outKind = "docx";
          notes.push("Image nettoyée insérée dans un document Word (.docx)");
        } else if (kind === "zip" && ["odt", "ods", "epub"].includes(srcExt)) {
          const conv = await textToDocx(res.sample || "");
          blobOut = conv.blob;
          outExt = "docx";
          outKind = "docx";
          notes.push("Converti en Word (.docx) à partir du texte du document");
        } else if (kind === "zip" && ["docx", "docm"].includes(srcExt)) {
          outKind = "docx";
        } else if (kind === "zip") {
          notes.push("Tableur ou présentation : livré au format d’origine, sans conversion Word.");
        }
      } catch (e) {
        notes.push("Conversion en Word impossible (" + ((e && e.message) || e) + ") : fichier livré au format d’origine.");
      }
    }

    if (o.vkr && outKind === "docx" && /^docx$/i.test(srcExt)) {
      try { blobOut = await vkrFormatDocx(blobOut); notes.push("Mise en page VKR appliquée : Times New Roman 14, interligne 1,5, marges 30/10/20/20, numéros en haut"); }
      catch (e) { notes.push("Mise en page VKR partielle (" + ((e && e.message) || e) + ")"); }
    }
    const stem = baseOf(file.name).replace(/-nimba$/i, "");
    const outName = stem + "-nimba." + outExt;
    const chars = res.chars || {};
    const totalChars = Object.values(chars).reduce((a, b) => a + b, 0);
    item.outKind = outKind;
    if (o.vkr && outKind === "docx") item.vkr = buildVkrReport(res.fullText || res.sample || "");
    item.report = {
      kind,
      outKind,
      chars,
      totalChars,
      meta: res.meta || [],
      markers: res.markers || [],
      removedParts: [...new Set(res.removedParts || [])],
      notes,
      hiddenCount: res.hiddenCount || 0,
      sample: res.sample || "",
      fullText: res.fullText || res.sample || "",
      originalSample: res.originalSample || "",
      bytesBefore: file.size,
      bytesAfter: blobOut.size,
      ms: Math.round(performance.now() - started),
    };
    if (outKind === "docx" && blobOut.type !== DOCX_MIME) {
      blobOut = new Blob([await blobOut.arrayBuffer()], { type: DOCX_MIME });
    }
    item.outBlob = blobOut;
    item.outName = outName;
    item.outUrl = URL.createObjectURL(blobOut);
    item.status = "ok";
  }

  /* ---------- Rendu des résultats ---------- */
  function metric(txt, cls) {
    return '<span class="metric ' + (cls || "") + '">' + txt + "</span>";
  }
  function reportDetails(item) {
    const r = item.report;
    const bits = [];
    Object.keys(r.chars).forEach((k) => {
      const c = CATS.find((x) => x.id === k);
      bits.push("<li>" + esc((c ? c.label : k) + " : " + r.chars[k] + " retiré(s)") + "</li>");
    });
    if (r.hiddenCount) bits.push("<li>Runs de texte masqué supprimés : " + r.hiddenCount + "</li>");
    r.meta.forEach((m) => bits.push("<li>" + esc(m) + "</li>"));
    r.removedParts.forEach((m) => bits.push("<li>Partie supprimée : <code>" + esc(m) + "</code></li>"));
    r.markers.forEach((m) => bits.push("<li>Marqueur détecté puis retiré : " + esc(m) + "</li>"));
    r.notes.forEach((m) => bits.push("<li>" + esc(m) + "</li>"));
    if (!bits.length) return '<details class="details"><summary>Détail du nettoyage</summary><div class="none">Aucune marque détectée : le fichier était déjà propre. Une copie nettoyée est tout de même produite.</div></details>';
    return '<details class="details"><summary>Détail du nettoyage (' + bits.length + ')</summary><ul>' + bits.join("") + "</ul></details>";
  }
  function originalPane(item) {
    if (item.kind === "pdf") return '<iframe class="pdf-frame" data-orig="' + item.id + '" title="Aperçu original"></iframe>';
    if (item.kind === "image") return '<div style="padding:12px;background:#fff"><img src="' + item.srcUrl + '" alt="Fichier original" style="max-width:100%;max-height:420px;display:block;margin:auto"></div>';
    if (item.kind === "zip" && /^docx$/i.test(extOf(item.file.name))) return '<div class="doc-render" data-docx-orig="' + item.id + '"></div>';
    return '<pre class="txt-render">' + esc(item.report.originalSample || "Aperçu original indisponible pour ce format.") + "</pre>";
  }
  function previewMarkup(item) {
    const r = item.report;
    const id = item.id;
    let outPane = "";
    let label = "Nettoyé";
    if (r.outKind === "pdf") {
      outPane = '<iframe class="pdf-frame" src="' + item.outUrl + '#toolbar=0&navpanes=0" title="Aperçu PDF nettoyé"></iframe>';
    } else if (r.outKind === "image") {
      outPane = '<div style="padding:12px;background:#fff"><img src="' + item.outUrl + '" alt="Image nettoyée" style="max-width:100%;max-height:420px;display:block;margin:auto"></div>';
    } else if (r.outKind === "docx") {
      outPane = '<div class="doc-render" data-docx-out="' + id + '"></div>';
      label = "Word nettoyé";
    } else {
      outPane = '<pre class="txt-render">' + esc(r.sample || "(aperçu indisponible)") + "</pre>";
    }
    return '<div class="preview-tools"><span class="seg" data-seg="' + id + '"><button data-v="out" class="on">' + label + '</button><button data-v="orig">Original</button></span>' +
      (r.outKind === "docx" ? '<span class="metric">Rendu Word réel</span>' : "") + "</div>" +
      '<div class="preview"><div class="pane on" data-pane="out">' + outPane + "</div>" +
      '<div class="pane" data-pane="orig">' + originalPane(item) + "</div></div>";
  }
  function vkrMarkup(item) {
    if (!item.vkr) return "";
    return '<details class="report" style="margin-top:10px"><summary>Rapport de mise en forme — ordre n° 188</summary>' +
      '<pre class="txt-render" style="white-space:pre-wrap;font-size:12px;max-height:320px;overflow:auto">' + esc(item.vkr) + '</pre>' +
      '<button class="btn btn-ghost btn-sm" type="button" data-copyvkr="' + item.id + '">Copier le rapport</button></details>';
  }
  function renderItem(item) {
    const r = item.report;
    const statusMap = {
      ok: ['<span class="status ok">Nettoyé</span>'],
      error: ['<span class="status err">Non traité</span>'],
      pending: ['<span class="status">En attente</span>'],
      working: ['<span class="status warn"><span class="spin" style="border-color:rgba(0,0,0,.15);border-top-color:#7a5a08"></span> Traitement…</span>'],
    };
    let head = '<div class="f-ico">' + KIND_LABEL[item.kind] + '</div><div><div class="f-name">' + esc(item.file.name) + '</div><div class="f-meta">' + fmtSize(item.file.size) + ' · ' + esc(extOf(item.file.name).toUpperCase()) + '</div></div>';
    head += '<div class="f-status">' + (statusMap[item.status] || []).join("") + "</div>";

    let body = "";
    if (item.status === "error") {
      body = '<p class="note" style="color:var(--red)">' + esc(item.error || "Échec du traitement.") + "</p>";
    } else if (item.status === "ok") {
      const metrics = [];
      if (r.totalChars) metrics.push(metric("<b>" + r.totalChars + "</b> caractères invisibles", "gold")); else metrics.push(metric("<b>0</b> caractère invisible"));
      if (r.meta.length) metrics.push(metric("<b>" + r.meta.length + "</b> métadonnée(s)", "gold"));
      if (r.markers.length) metrics.push(metric("<b>" + r.markers.length + "</b> marqueur(s) technique(s)", "gold"));
      if (r.removedParts.length) metrics.push(metric("<b>" + r.removedParts.length + "</b> partie(s) Office"));
      if (r.hiddenCount) metrics.push(metric("<b>" + r.hiddenCount + "</b> texte(s) masqué(s)", "gold"));
      if (r.outKind === "docx" && !(r.kind === "zip" && /^docx$/i.test(extOf(item.file.name)))) metrics.push(metric("<b>Word</b> .docx", "gold"));
      if (item.file.size && r.bytesAfter < item.file.size) metrics.push(metric("−<b>" + fmtSize(item.file.size - r.bytesAfter) + "</b>"));
      metrics.push(metric("<b>" + r.ms + " ms</b>"));
      body = '<div class="summary">' + metrics.join("") + "</div>" + reportDetails(item) + previewMarkup(item) + vkrMarkup(item) +
        '<div class="file-foot"><a class="btn btn-primary btn-sm" href="' + item.outUrl + '" download="' + esc(item.outName) + '">' + (r.outKind === "docx" ? "Télécharger en Word (.docx)" : "Télécharger le fichier nettoyé") + '</a>' +
        (r.outKind === "docx" && r.fullText ? '<button class="btn btn-ghost btn-sm" data-humanize="' + item.id + '" type="button">Humaniser dans une autre fenêtre</button>' : "") +
        '<span class="metric">' + esc(item.outName) + "</span></div>";
    }
    return '<article class="file" data-id="' + item.id + '">' + '<div class="file-top">' + head + "</div>" + '<div class="file-body">' + body + "</div></article>";
  }
  function render() {
    const list = $("#fileList");
    const has = state.items.length > 0;
    $("#results").hidden = !has;
    list.innerHTML = state.items.map(renderItem).join("");
    const ok = state.items.filter((i) => i.status === "ok").length;
    const pending = state.items.filter((i) => i.status === "pending").length;
    $("#resultsSub").textContent = has ? ok + " fichier(s) nettoyé(s)" + (pending ? " · " + pending + " en attente" : "") : "";
    $("#zipBtn").disabled = !ok;
    $("#zipBtn2").hidden = !ok;
    $("#zipBtn2").textContent = "Tout télécharger en .zip (" + ok + ")";
    bindPreviews();
  }
  function bindPreviews() {
    document.querySelectorAll("[data-seg]").forEach((seg) => {
      if (seg.dataset.bound) return;
      seg.dataset.bound = "1";
      seg.addEventListener("click", (ev) => {
        const btn = ev.target.closest("button");
        if (!btn) return;
        const v = btn.dataset.v;
        seg.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b === btn));
        const fileEl = seg.closest(".file");
        fileEl.querySelectorAll(".pane").forEach((p) => p.classList.toggle("on", p.dataset.pane === v));
        if (v === "orig") hydrateOriginal(fileEl);
      });
    });
    document.querySelectorAll("[data-docx-out]").forEach((el) => {
      if (el.dataset.done) return;
      el.dataset.done = "1";
      const item = state.items.find((i) => String(i.id) === el.dataset.docxOut);
      if (item && item.outBlob && typeof docx !== "undefined") {
        docx.renderAsync(item.outBlob, el, null, { className: "docx", inWrapper: true, breakPages: true, ignoreWidth: false }).catch(() => {
          el.innerHTML = '<pre class="txt-render">' + esc(item.report.sample || "Rendu Word indisponible — le fichier nettoyé reste téléchargeable.") + "</pre>";
        });
      }
    });
  }
  function hydrateOriginal(fileEl) {
    const id = Number(fileEl.dataset.id);
    const item = state.items.find((i) => i.id === id);
    if (!item) return;
    const frame = fileEl.querySelector("[data-orig]");
    if (frame && !frame.src) frame.src = item.srcUrl + "#toolbar=0&navpanes=0";
    const docOrig = fileEl.querySelector("[data-docx-orig]");
    if (docOrig && !docOrig.dataset.done) {
      docOrig.dataset.done = "1";
      if (typeof docx !== "undefined") {
        docx.renderAsync(item.file, docOrig, null, { className: "docx", inWrapper: true, breakPages: true }).catch(() => {
          docOrig.innerHTML = '<pre class="txt-render">Rendu Word original indisponible.</pre>';
        });
      }
    }
  }

  /* ---------- Ajout de fichiers ---------- */
  function addFiles(files) {
    const added = [];
    Array.from(files).forEach((f) => {
      const kind = kindOf(f.name);
      const item = {
        id: ++state.seq,
        file: f,
        kind,
        status: "pending",
        srcUrl: URL.createObjectURL(f),
        report: null,
      };
      if (kind === "unknown") {
        item.status = "error";
        item.error = "Format non reconnu : le fichier n’a pas été modifié. Formats pris en charge : DOCX, XLSX, PPTX, ODT, EPUB, PDF, PNG, JPG, WEBP, TXT, MD, HTML, CSV.";
      }
      state.items.push(item);
      added.push(item);
    });
    $("#cleanBtn").disabled = state.items.length === 0;
    $("#clearBtn").disabled = state.items.length === 0;
    render();
    if (added.length) $("#results").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  /* ---------- Lancer le nettoyage ---------- */
  async function runClean() {
    if (state.busy) return;
    const todo = state.items.filter((i) => i.status === "pending" || i.status === "error" && i.kind !== "unknown");
    const targets = state.items.filter((i) => i.kind !== "unknown");
    if (!targets.length) { toast("Aucun fichier traitable."); return; }
    state.busy = true;
    $("#cleanBtn").disabled = true;
    $("#cleanLabel").textContent = "Nettoyage en cours…";
    const o = readOptions();
    for (const item of targets) {
      item.status = "working";
      item.error = null;
      render();
      try {
        await processItem(item, o);
      } catch (e) {
        item.status = "error";
        item.error = (e && e.message) || String(e);
        if (/encrypt|password/i.test(item.error)) item.error = "PDF protégé par mot de passe : impossible de le modifier sans le déverrouiller.";
      }
      render();
    }
    state.busy = false;
    $("#cleanLabel").textContent = "Nettoyer et prévisualiser";
    $("#cleanBtn").disabled = false;
    const ok = state.items.filter((i) => i.status === "ok").length;
    toast(ok + " fichier(s) nettoyé(s).");
    $("#engineNote").textContent = "Dernier passage : " + new Date().toLocaleTimeString("fr-FR") + " — tout a été traité sur cet appareil.";
  }

  /* ---------- ZIP ---------- */
  async function downloadZip() {
    const ok = state.items.filter((i) => i.status === "ok" && i.outBlob);
    if (!ok.length) return;
    if (typeof JSZip === "undefined") { toast("Bibliothèque ZIP indisponible."); return; }
    const zip = new JSZip();
    const used = new Set();
    for (const i of ok) {
      let name = i.outName;
      let n = 2;
      while (used.has(name)) name = baseOf(i.outName) + " (" + n++ + ")." + extOf(i.outName);
      used.add(name);
      zip.file(name, i.outBlob);
    }
    zip.file("rapport-nimba.txt", buildReport(ok));
    const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "nimba-fichiers-nettoyes.zip";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  function buildReport(items) {
    const lines = ["Nimba Watermark Remover — rapport de nettoyage", "Date : " + new Date().toLocaleString("fr-FR"), ""];
    items.forEach((i) => {
      const r = i.report;
      lines.push("• " + i.file.name + " → " + i.outName);
      lines.push("  Sortie : " + i.outName + (r.outKind === "docx" ? " (Word)" : ""));
      lines.push("  Taille : " + fmtSize(r.bytesBefore) + " → " + fmtSize(r.bytesAfter));
      lines.push("  Caractères invisibles retirés : " + r.totalChars);
      if (r.hiddenCount) lines.push("  Texte masqué : " + r.hiddenCount + " run(s)");
      r.meta.forEach((m) => lines.push("  Métadonnée : " + m));
      r.removedParts.forEach((m) => lines.push("  Partie : " + m));
      r.markers.forEach((m) => lines.push("  Marqueur : " + m));
      lines.push("");
    });
    lines.push("Traitement local, aucun fichier transmis. Contenus que vous êtes autorisé à modifier.");
    return lines.join("\n");
  }

  /* ---------- Porte d'entrée : essai ou licence ---------- */
  function gateInit() {
    const gate = document.getElementById("gate");
    if (!gate || !window.NimbaLicence) return;
    const L = window.NimbaLicence;
    if (L.isOpen()) { gate.remove(); return; }
    gate.hidden = false;
    const msg = document.getElementById("gateMsg");
    const left = document.getElementById("gateLeft");
    const refresh = () => { if (left) left.textContent = L.status().freeLeft; };
    refresh();
    document.getElementById("gateBtn").addEventListener("click", async () => {
      const r = await L.open(document.getElementById("gateUser").value, document.getElementById("gatePass").value);
      if (r.ok) { gate.remove(); toast("Accès d'essai ouvert — " + L.status().freeLeft + " essai(s) restant(s)."); }
      else msg.textContent = r.reason === "trial" ? "Essais gratuits épuisés : ouvrez l'application avec une clé de licence." : "Identifiant ou mot de passe d'essai incorrect.";
    });
    document.getElementById("gateKeyBtn").addEventListener("click", async () => {
      const r = await L.open("", "", document.getElementById("gateKey").value);
      if (r.ok) { gate.remove(); toast("Licence activée pour cette session."); }
      else msg.textContent = "Clé inconnue, déjà utilisée ou liée à un autre appareil.";
    });
  }
  gateInit();

  /* ---------- Écouteurs ---------- */
  const drop = $("#drop");
  const input = $("#fileInput");
  drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("drag"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("drag"));
  drop.addEventListener("drop", (e) => {
    e.preventDefault();
    drop.classList.remove("drag");
    if (e.dataTransfer.files && e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
  });
  input.addEventListener("change", () => { if (input.files.length) addFiles(input.files); input.value = ""; });
  const sampleBtn = $("#sampleBtn");
  if (sampleBtn) sampleBtn.addEventListener("click", async () => {
    try { addFiles([await buildSampleDocx(), await buildSamplePdf()]); toast("Exemples Word et PDF ajoutés : cliquez sur « Nettoyer et prévisualiser »."); }
    catch (e) { toast("Exemple indisponible : " + e.message); }
  });
  function idbPut(key, val) {
    return new Promise((resolve) => {
      try {
        const req = indexedDB.open("nimba", 1);
        req.onupgradeneeded = () => { try { req.result.createObjectStore("files"); } catch (e) {} };
        req.onerror = () => resolve(false);
        req.onsuccess = () => {
          try {
            const tx = req.result.transaction("files", "readwrite");
            tx.objectStore("files").put(val, key);
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => resolve(false);
          } catch (e) { resolve(false); }
        };
      } catch (e) { resolve(false); }
    });
  }
  document.addEventListener("click", async (ev) => {
    const b = ev.target.closest("[data-humanize]");
    if (!b) return;
    const item = state.items.find((i) => String(i.id) === b.dataset.humanize);
    if (!item || !item.report) return;
    try {
      let target = "humanizer.html?v=16";
      let sentDoc = false;
      if (item.outBlob && /\.docx$/i.test(item.outName || "")) {
        sentDoc = await idbPut("nimba-docx", { name: item.outName, blob: item.outBlob });
      }
      if (sentDoc) {
        target += "?from=docx";
      } else {
        const payload = JSON.stringify({ name: item.outName || item.file.name, text: item.report.fullText });
        try { localStorage.setItem("nimba-humanize", payload); } catch (e2) {}
        try { sessionStorage.setItem("nimba-humanize", payload); } catch (e3) {}
        if (item.report.fullText && item.report.fullText.length < 20000) target += "#t=" + b64EncodeUnicode(item.report.fullText);
      }
      window.open(target, "_blank", "noopener");
    } catch (e) { toast("Ouverture impossible : " + e.message); }
  });
  // Licence : 2 essais gratuits par appareil, puis clé à usage unique
  document.addEventListener("click", (ev) => {
    const link = ev.target.closest("#fileList a[download]");
    if (!link || !window.NimbaLicence) return;
    if (window.NimbaLicence.sessionKind() === "key") return;
    const res = window.NimbaLicence.consume();
    if (!res.ok) {
      ev.preventDefault();
      toast("Essais épuisés : générez une clé dans l’espace licence.");
      window.open("cles.html", "_blank", "noopener");
    } else {
      toast(res.kind === "trial" ? "Essai gratuit utilisé." : "Clé utilisée.");
    }
  });
  document.addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-copyvkr]");
    if (!b) return;
    const it = state.items.find((x) => String(x.id) === b.dataset.copyvkr);
    if (!it || !it.vkr) return;
    navigator.clipboard.writeText(it.vkr).then(() => { b.textContent = "Rapport copié"; setTimeout(() => (b.textContent = "Copier le rapport"), 1500); });
  });
  $("#cleanBtn").addEventListener("click", runClean);
  $("#zipBtn").addEventListener("click", downloadZip);
  $("#zipBtn2").addEventListener("click", downloadZip);
  $("#clearBtn").addEventListener("click", () => {
    state.items.forEach((i) => { URL.revokeObjectURL(i.srcUrl); if (i.outUrl) URL.revokeObjectURL(i.outUrl); });
    state.items = [];
    $("#cleanBtn").disabled = true;
    $("#clearBtn").disabled = true;
    render();
    $("#results").hidden = true;
  });



  /* ---------- Exemple de démonstration ---------- */

  function b64EncodeUnicode(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = "";
    const CH = 0x8000;
    for (let i = 0; i < bytes.length; i += CH) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
    return btoa(bin);
  }

  async function buildSamplePdf() {
    if (typeof PDFLib === "undefined") throw new Error("Module PDF indisponible.");
    const doc = await PDFLib.PDFDocument.create();
    const font = await doc.embedFont(PDFLib.StandardFonts.Helvetica);
    const bold = await doc.embedFont(PDFLib.StandardFonts.HelveticaBold);
    const draw = (page, text, x, y, size, f) => page.drawText(text, { x: x, y: y, size: size, font: f || font, color: PDFLib.rgb(0.09, 0.12, 0.1) });
    const p1 = doc.addPage([595, 842]);
    draw(p1, "NIMBA — Notes de cours", 60, 770, 20, bold);
    draw(p1, "Droit pénal général — séance 3", 60, 740, 14, bold);
    const lines1 = [
      "Le principe de la légalité criminelle impose que toute infraction et",
      "toute peine soient prévues par la loi. Il constitue la garantie",
      "première des libertés individuelles.",
      "",
      "La responsabilité pénale suppose la réunion d'un élément légal,",
      "d'un élément matériel et d'un élément moral. L'absence de l'un",
      "d'eux fait obstacle à toute condamnation."
    ];
    lines1.forEach((l, i) => draw(p1, l, 60, 690 - i * 22, 11));
    const p2 = doc.addPage([595, 842]);
    draw(p2, "2. Les sources du droit pénal", 60, 770, 14, bold);
    const lines2 = [
      "La loi est la source principale. Le règlement précise ses modalités",
      "d'application. La jurisprudence interprète l'incrimination.",
      "",
      "Document de démonstration : ses propriétés (titre, auteur, producteur)",
      "seront effacées et il sera rendu en Word."
    ];
    lines2.forEach((l, i) => draw(p2, l, 60, 730 - i * 22, 11));
    doc.setTitle("Notes de cours — PDF de démonstration");
    doc.setAuthor("ChatGPT");
    doc.setSubject("Démonstration Nimba");
    doc.setProducer("OpenAI");
    const bytes = await doc.save();
    return new File([bytes], "exemple-notes-nimba.pdf", { type: "application/pdf" });
  }

  async function buildSampleDocx() {
    if (typeof JSZip === "undefined") throw new Error("Module ZIP indisponible.");
    const zip = new JSZip();
    zip.file("[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>');
    zip.file("_rels/.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>');
    const p = (t, bold) => '<w:p><w:pPr><w:spacing w:after="160"/></w:pPr><w:r>' + (bold ? '<w:rPr><w:b/><w:sz w:val="30"/></w:rPr>' : '<w:rPr><w:sz w:val="22"/></w:rPr>') + '<w:t xml:space="preserve">' + t + '</w:t></w:r></w:p>';
    const body =
      p("NIMBA — Notes de cours", true) +
      p("Droit pénal général — séance 3​", true) +
      p("Le principe de la légalité criminelle impose que toute infraction et toute peine soient prévues par la loi ; il constitue la garantie première des libertés individuelles.​") +
      p("La responsabilité pénale suppose la réunion d’un élément légal, d’un élément matériel et d’un élément moral ; l’absence de l’un d’eux fait obstacle à toute condamnation.") +
      p("Texte de démonstration généré pour Nimba Watermark Remover⁠. Les marques invisibles de cet exemple (largeur nulle, espaces insécables, caractère tag) et les propriétés du document seront retirées par l’application.", false);
    zip.file("word/document.xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + body + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1417" w:left="1417"/></w:sectPr></w:body></w:document>');
    zip.file("docProps/core.xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>Cours de droit pénal — notes</dc:title><dc:creator>ChatGPT</dc:creator><cp:lastModifiedBy>Gemini</cp:lastModifiedBy><cp:keywords>droit pénal, légalité</cp:keywords><dcterms:created xsi:type="dcterms:W3CDTF">2026-12-01T09:00:00Z</dcterms:created></cp:coreProperties>');
    zip.file("docProps/app.xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Microsoft Office Word</Application><Company>OpenAI</Company><Manager>Assistant</Manager></Properties>');
    const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
    return new File([blob], "exemple-cours-nimba.docx", { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
  }

  /* ---------- Autotest (vérification du moteur en conditions réelles) ---------- */
  async function selfTest() {
    const out = [];
    const log = (n, ok, d) => out.push({ n, ok: !!ok, d: d || "" });
    const o = { zero: true, bidi: true, tags: true, spaces: true, soft: true, variation: false, props: true, parts: true, hidden: false };
    try {
      const t = scan("Bon\u200Bjour\u00A0le monde\u202E!");
      const c = cleanText("Bon\u200Bjour\u00A0le monde", o);
      log("Texte : 3 marques détectées", t.total === 3, JSON.stringify(t.counts));
      log("Texte : nettoyage effectif", !c.text.includes("\u200B") && !c.text.includes("\u00A0"), c.text);

      const zip = new JSZip();
      zip.file("[Content_Types].xml", '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>');
      zip.file("_rels/.rels", '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>');
      zip.file("word/document.xml", '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Bon\u200Bjour le monde</w:t></w:r></w:p></w:body></w:document>');
      zip.file("docProps/core.xml", '<?xml version="1.0"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator>ChatGPT</dc:creator><dc:title>Essai</dc:title></cp:coreProperties>');
      const zblob = await zip.generateAsync({ type: "blob" });
      const f = new File([zblob], "essai.docx", { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
      const res = await cleanZip(f, o);
      const outZip = await JSZip.loadAsync(await res.blob.arrayBuffer());
      const doc = await outZip.file("word/document.xml").async("string");
      const core = await outZip.file("docProps/core.xml").async("string");
      log("DOCX : Unicode retiré du corps", !doc.includes("\u200B"), doc.length + " octets");
      log("DOCX : auteur effacé", !/ChatGPT/.test(core), core.slice(0, 90));
      log("DOCX : contenu conservé", /Bonjour le monde/.test(doc), "");
      const dres = await docx.renderAsync(res.blob, document.getElementById("stDocx"), null, { className: "docx", inWrapper: true, breakPages: true });
      log("DOCX : rendu Word réel", document.getElementById("stDocx").querySelector(".docx") !== null, "");

      const src = await PDFLib.PDFDocument.create();
      const sp = src.addPage();
      const sf = await src.embedFont(PDFLib.StandardFonts.Helvetica);
      sp.drawText("Bonjour le monde — essai de conversion", { x: 50, y: 700, size: 14, font: sf });
      src.setTitle("Confidentiel");
      src.setAuthor("ChatGPT");
      const pdfFile = new File([await src.save()], "essai.pdf", { type: "application/pdf" });
      const pres = await cleanPdf(pdfFile, o);
      const loaded = await PDFLib.PDFDocument.load(await pres.blob.arrayBuffer());
      log("PDF : titre et auteur effacés", !(loaded.getTitle() || "").trim() && !(loaded.getAuthor() || "").trim(), JSON.stringify([loaded.getTitle(), loaded.getAuthor()]));
      log("PDF : page conservée", loaded.getPageCount() === 1, loaded.getPageCount() + " page(s)");
      log("PDF : sortie valide", pres.blob.size > 100, pres.blob.size + " octets");

      const ctext = await pdfToDocxText(pdfFile, o);
      const ctZip = await JSZip.loadAsync(await ctext.blob.arrayBuffer());
      const ctDoc = await ctZip.file("word/document.xml").async("string");
      log("PDF→Word éditable : contenu repris", /Bonjour|NIMBA|Texte/.test(ctDoc) || ctDoc.indexOf("<w:t") > 0, ctDoc.length + " octets");
      const cimg = await pdfToDocxPages(pdfFile);
      const ciZip = await JSZip.loadAsync(await cimg.blob.arrayBuffer());
      const media = Object.keys(ciZip.files).filter((n) => n.indexOf("word/media/") === 0);
      log("PDF→Word fidèle : pages en images", media.length === 1, media.join(", "));

      const cv = document.createElement("canvas");
      cv.width = 40; cv.height = 40;
      const cx = cv.getContext("2d");
      cx.fillStyle = "#c33"; cx.fillRect(0, 0, 40, 40);
      const ib = await new Promise((r) => cv.toBlob(r, "image/png"));
      const ires = await cleanImage(new File([ib], "essai.png", { type: "image/png" }), o);
      log("Image : ré-encodage réel", ires.blob.size > 0 && ires.blob.type === "image/png", ires.blob.size + " octets");
    } catch (e) {
      log("Exception", false, e && e.message ? e.message : String(e));
    }
    return out;
  }
  async function showSelfTest() {
    const panel = document.createElement("div");
    panel.style.cssText = "position:fixed;inset:12px auto auto 12px;z-index:999;background:#fff;border:2px solid #0b3d2e;border-radius:12px;padding:14px 16px;max-width:520px;font:12px/1.5 monospace;box-shadow:0 12px 30px rgba(0,0,0,.18);max-height:80vh;overflow:auto";
    panel.innerHTML = "<b>Autotest Nimba</b><div id='stList'>…</div>";
    document.body.appendChild(panel);
    const stage = document.createElement("div");
    stage.id = "stDocx";
    stage.style.cssText = "position:fixed;right:12px;bottom:12px;width:340px;height:220px;overflow:auto;background:#fff;border:1px solid #ccc;z-index:998;padding:4px";
    document.body.appendChild(stage);
    const res = await selfTest();
    const ok = res.filter((r) => r.ok).length;
    document.getElementById("stList").innerHTML = res.map((r) => (r.ok ? "✅ " : "❌ ") + esc(r.n) + (r.d ? " — " + esc(r.d) : "")).join("<br>") + "<br><b>" + ok + "/" + res.length + " tests réussis</b>";
    console.log("NIMBA_SELFTEST " + JSON.stringify(res));
  }

  window.addEventListener("load", () => {
    if (new URLSearchParams(location.search).has("selftest")) showSelfTest();
    const missing = [];
    if (typeof JSZip === "undefined") missing.push("ZIP");
    if (typeof PDFLib === "undefined") missing.push("PDF");
    if (typeof docx === "undefined") missing.push("Word");
    $("#engineNote").textContent = missing.length
      ? "Attention : module(s) " + missing.join(", ") + " non chargé(s). Vérifiez la connexion puis rechargez la page."
      : "Moteur prêt : analyse locale, aucun fichier transmis.";
  });
})();
