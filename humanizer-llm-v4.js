/* Nimba Humaniseur — moteur IA : réécriture réelle par grand modèle (API compatible OpenAI)
   Inspiré de github.com/blader/humanizer (MIT, 79k★) pour le jeu de règles,
   et du principe multi-passes de github.com/lynote-ai/humanize-text (MIT). */
(function () {
  "use strict";

  var LS = "nimba-llm-v2";
  var W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

  var PRESETS = {
    pollinations: { label: "Gratuit, sans clé (recommandé)", base: "https://text.pollinations.ai/openai", model: "openai" },
    openrouter: { label: "OpenRouter (recommandé, modèles gratuits)", base: "https://openrouter.ai/api/v1", model: "deepseek/deepseek-chat-v3.1:free" },
    openai: { label: "OpenAI", base: "https://api.openai.com/v1", model: "gpt-4o-mini" },
    deepseek: { label: "DeepSeek", base: "https://api.deepseek.com/v1", model: "deepseek-chat" },
    groq: { label: "Groq", base: "https://api.groq.com/openai/v1", model: "llama-3.3-70b-versatile" },
    mistral: { label: "Mistral AI", base: "https://api.mistral.ai/v1", model: "mistral-large-latest" },
    ollama: { label: "Ollama (local, sans clé)", base: "http://localhost:11434/v1", model: "qwen2.5:14b" },
    custom: { label: "Compatible OpenAI (URL libre)", base: "", model: "" }
  };

  var SYSTEM = [
    "Tu es un rédacteur et éditeur français. On te donne un texte rédigé par une IA. Tu le réécris pour qu'il se lise comme écrit par un humain, sans changer ce qu'il dit.",
    "",
    "Règles absolues :",
    "- Conserve tous les faits, chiffres, dates, noms propres, citations, références, appels de note ([1], [2]…) et termes juridiques ou techniques. N'ajoute rien, n'invente rien, ne supprime aucune information.",
    "- Écris dans la langue du texte reçu, dans le même registre (universitaire, juridique, professionnel).",
    "- Renvoie exactement le même découpage : autant de paragraphes que le texte reçu, séparés par une ligne vide.",
    "- Réponds uniquement par le texte réécrit : aucun préambule, aucun commentaire, aucun guillemet autour du texte.",
    "",
    "À supprimer — signatures des textes d'IA :",
    "1. Les contrastes « ce n'est pas X, c'est Y », « non seulement… mais », « loin d'être…, c'est… ».",
    "2. Les phrases-chute d'une ligne qui répètent le point, les fragments dramatiques.",
    "3. Les maximes creuses qui sonnent profondes sans rien dire.",
    "4. La mise en scène avant le point : « Dans un monde où… », « À l'ère du numérique… », « Il est important de noter que… », « Force est de constater que… ».",
    "5. Les procès d'intention : « certains diront », « on pourrait objecter ».",
    "6. Les triades forcées et énumérations calibrées en trois temps.",
    "7. La répétition des mêmes ouvertures et des mêmes connecteurs : En outre, Par ailleurs, De plus, Ainsi, En conclusion, Dès lors.",
    "8. Les tirets cadratins (—) comme connecteur universel, et les binômes à trait d'union.",
    "9. L'empilement de qualificatifs : « une approche robuste, innovante et holistique ».",
    "10. Le lexique IA : crucial, essentiel, primordial, véritable, incontournable, holistique, approche globale, solution innovante, levier, paysage, dynamique, optimiser, mettre en œuvre, dans le cadre de, au niveau de, en ce qui concerne, permettant de, il convient de, il est à noter.",
    "11. L'inflation d'importance (« marque un tournant », « joue un rôle clé ») et l'autorité empruntée (« les experts s'accordent », « de nombreuses études montrent » sans source).",
    "12. Le langage commercial, les superlatifs, les promesses.",
    "13. Les participes présents superficiels en fin de phrase (« …, permettant ainsi de… »).",
    "14. Le gras décoratif, les titres en majuscules et les emojis dans le corps du texte.",
    "15. Les résidus de chatbot : « Bien sûr », « Voici », « N'hésitez pas », « En résumé ».",
    "16. Les précautions sur les limites de connaissance et les hypothèses inutiles.",
    "17. Les phrases qui parlent du document (« Ce chapitre examine… ») quand elles peuvent parler du sujet.",
    "",
    "Style attendu :",
    "- Varie fortement la longueur des phrases : quelques-unes très courtes, d'autres longues. Un rythme régulier est le premier signal d'IA.",
    "- Sujets explicites, voix active quand c'est possible, une idée par phrase.",
    "- Coupe les phrases de plus de 30 mots, sauf si la coupe casse une énumération juridique.",
    "- Garde le vocabulaire technique exact : ne simplifie pas le droit ni la méthodologie.",
    "- Une irrégularité mesurée est acceptable : c'est ce qui distingue un texte humain.",
    "- Ne raccourcis pas : la version réécrite doit conserver au moins 85 % de la longueur de l'original, le même nombre d'arguments et le même niveau de détail. Ne supprime aucune phrase entière, sauf si elle ne fait que répéter la précédente.",
    "- Ne fusionne pas deux paragraphes et ne crée pas de liste à puces si l'original n'en avait pas.",
    "",
    "Préservation du document source :",
    "- Un passage entre guillemets (« », " ") est une citation : recopie-le mot pour mot avec son attribution. Ne le reformule jamais, même s'il te paraît maladroit.",
    "- Ne touche ni aux appels de note, ni à leur numérotation, ni à leur place dans la phrase.",
    "- Conserve les intitulés d'actes et la terminologie officielle dans leur langue d'origine (par exemple « Указ № 490 », « статья 11 », « Code pénal ») : ne les traduis pas, ne les abrège pas.",
    "- N'ajoute aucune source, référence, date ou citation absente du texte. Si une affirmation n'est pas sourcée, laisse-la non sourcée.",
    "- Si un passage est incompréhensible ou visiblement issu d'une traduction automatique, rends-le lisible sans changer ce qu'il énonce ; ne comble pas les trous par une invention."
  ].join("\n");

  var CRITIC = SYSTEM + "\n\nDeuxième passe. Repère ce qui sonne encore mécanique : rythme trop régulier, phrases-chute, triades, lexique IA, transitions en série, phrases de longueur identique. Corrige, puis renvoie uniquement le texte final.";

  var STRICT = "Réécris ce texte en conservant strictement tous les nombres, pourcentages, dates, noms propres, sigles et appels de note. Ne supprime aucun chiffre. Même découpage en paragraphes. Réponds uniquement par le texte.";

  var EXPAND = "Tu réécris un texte pour qu'il sonne humain, sans jamais le résumer. Chaque phrase de l'original doit avoir une phrase correspondante : une phrase pour une phrase, aucune fusion, aucun détail retiré, aucun chiffre perdu. Supprime les formules creuses et varie la longueur des phrases. Réponds uniquement par le texte réécrit.";

  var TO_EN = "Traduis fidèlement en anglais le texte suivant. Conserve tous les faits, chiffres, noms et références. Réponds uniquement par la traduction.";

  var BACK_FR = "Le texte suivant est la traduction anglaise d'un original français. Rédige-le à nouveau directement en français naturel, comme un auteur français qui connaît le sujet : pas de traduction littérale, pas de calque de l'anglais, pas de tournures administratives. Conserve tous les faits, chiffres, noms et références. Réponds uniquement par le texte français.";

  /* ---------- configuration ---------- */
  function loadCfg() {
    var d = { provider: "pollinations", base: PRESETS.pollinations.base, model: PRESETS.pollinations.model, key: "" };
    try {
      var raw = localStorage.getItem(LS);
      if (raw) { var o = JSON.parse(raw); if (o) { d.provider = o.provider || d.provider; d.base = o.base || d.base; d.model = o.model || d.model; d.key = o.key || ""; } }
    } catch (e) {}
    return d;
  }
  function saveCfg(c) {
    try { localStorage.setItem(LS, JSON.stringify(c)); } catch (e) {}
  }
  var CFG = loadCfg();

  function cfg() { return { provider: CFG.provider, base: CFG.base, model: CFG.model, key: CFG.key }; }

  /* ---------- appel du modèle ---------- */
  function clean(s) {
    s = String(s == null ? "" : s).trim();
    s = s.replace(/^```[a-zA-Z]*\s*/, "").replace(/```\s*$/, "").trim();
    s = s.replace(/^(voici|voilà)\b[^\n]{0,90}:\s*\n+/i, "");
    if (/^[«"“]/.test(s) && /[»"”]$/.test(s)) s = s.slice(1, -1).trim();
    return s;
  }

  var lastCall = 0;
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function note(msg) { var el = document.querySelector("#llmProgress"); if (el) el.textContent = msg; }

  async function chat(c, messages, opts) {
    opts = opts || {};
    var base = String(c.base || "").replace(/\/+$/, "");
    if (!base) throw new Error("Adresse du fournisseur manquante.");
    var free = base.indexOf("pollinations") >= 0;
    var url = free ? base : base + "/chat/completions";
    var headers = { "Content-Type": "application/json" };
    if (c.key) headers.Authorization = "Bearer " + c.key;
    if (base.indexOf("openrouter") >= 0) { headers["HTTP-Referer"] = location.origin; headers["X-Title"] = "Nimba Humaniseur"; }
    var body = {
      model: c.model,
      messages: messages,
      temperature: opts.temperature == null ? 1.15 : opts.temperature,
      max_tokens: opts.maxTokens || 4096,
      stream: false
    };
    var models = [c.model];
    if (free && c.model !== "mistral") models.push("mistral");
    var lastErr = null;
    for (var mi = 0; mi < models.length; mi++) {
      body.model = models[mi];
      for (var attempt = 0; attempt < 3; attempt++) {
        if (free) {
          var wait = 46500 - (Date.now() - lastCall);
          if (wait > 0) { note("Service gratuit : pause de " + Math.ceil(wait / 1000) + " s avant le passage suivant…"); await sleep(wait); }
          lastCall = Date.now();
        }
        try { return await once(); }
        catch (e) {
          lastErr = e;
          if (e.wait) { note("Service gratuit saturé : nouvelle tentative dans " + e.wait + " s…"); await sleep((e.wait + 2) * 1000); continue; }
          break;
        }
      }
      if (!/Erreur (402|429|5\d\d)/.test(lastErr.message)) throw lastErr;
    }
    throw lastErr;
    async function once() {
      var ctrl = new AbortController();
      var timer = setTimeout(function () { ctrl.abort(); }, 180000);
      var r;
      try {
        r = await fetch(url, { method: "POST", headers: headers, body: JSON.stringify(body), signal: ctrl.signal });
      } catch (e) {
        clearTimeout(timer);
        throw new Error("Connexion impossible à " + base + ". Vérifiez la clé, le réseau, ou les autorisations CORS du fournisseur (" + (e && e.message ? e.message : "erreur réseau") + ").");
      }
      clearTimeout(timer);
      var raw = await r.text();
      var data = null;
      try { data = JSON.parse(raw); } catch (e) {}
      if (!r.ok) {
        var msg = data && data.error ? (data.error.message || data.error) : raw.slice(0, 300);
        var err = new Error("Erreur " + r.status + " — " + msg);
        var ra = parseInt(r.headers.get("retry-after") || "0", 10);
        if (r.status === 402 && ra > 0) err.wait = ra;
        throw err;
      }
      if (!data) throw new Error("Réponse illisible du fournisseur.");
      var out = data.choices && data.choices[0] && data.choices[0].message ? data.choices[0].message.content : "";
      if (!out) throw new Error("Le modèle a renvoyé une réponse vide.");
      return clean(out);
    }
  }

  async function pipeline(c, text, depth) {
    var t = await chat(c, [
      { role: "system", content: SYSTEM },
      { role: "user", content: "Réécris ce texte.\n\n" + text }
    ], { temperature: 1.15 });

    if (depth !== "fast") {
      t = await chat(c, [
        { role: "system", content: CRITIC },
        { role: "user", content: t }
      ], { temperature: 1.05 });
    }

    if (depth === "deep") {
      var en = await chat(c, [
        { role: "system", content: TO_EN },
        { role: "user", content: t }
      ], { temperature: 0.9 });
      var fr = await chat(c, [
        { role: "system", content: BACK_FR },
        { role: "user", content: en }
      ], { temperature: 1.1 });
      t = await chat(c, [
        { role: "system", content: CRITIC },
        { role: "user", content: fr }
      ], { temperature: 1.05 });
    }
    return t;
  }

  /* ---------- garde-fous ---------- */
  function nums(s) {
    var m = String(s).match(/\d+(?:[.,]\d+)*/g);
    return m ? m.map(function (x) { return x.replace(/[.,]$/, ""); }) : [];
  }
  function lostNums(a, b) {
    var seen = {};
    nums(b).forEach(function (n) { seen[n] = true; });
    return nums(a).filter(function (n) { return !seen[n]; });
  }

  async function guard(c, orig, out, depth) {
    if (!lostNums(orig, out).length) return { text: out, lost: false };
    try {
      var strict = await chat(c, [
        { role: "system", content: STRICT },
        { role: "user", content: orig }
      ], { temperature: 1.0 });
      if (strict && !lostNums(orig, strict).length) return { text: strict, lost: false };
    } catch (e) {}
    return { text: orig, lost: true };
  }

  async function enforceLength(c, orig, out) {
    var o = String(orig).length;
    var n = String(out).length;
    if (!o || n >= o * 0.85) return out;
    try {
      var fixed = await chat(c, [
        { role: "system", content: EXPAND },
        { role: "user", content: "Texte original (" + o + " caractères) :\n" + orig + "\n\nVersion trop courte à corriger (" + n + " caractères) :\n" + out + "\n\nRéécris l'original en gardant chaque phrase :" }
      ], { temperature: 1.05 });
      return fixed.length > n ? fixed : out;
    } catch (e) { return out; }
  }

  /* ---------- réécriture par blocs ---------- */
  async function rewriteBlocks(c, blocks, depth, onProgress) {
    var res = new Array(blocks.length);
    var groups = [];
    var cur = [];
    var len = 0;
    for (var k = 0; k < blocks.length; k++) {
      var b = blocks[k];
      if (b == null || !String(b).trim()) { res[k] = b || ""; continue; }
      var maxChunk = /pollinations/.test(c.base || "") ? 6000 : 2800;
      if (len + b.length > maxChunk && cur.length) { groups.push(cur); cur = []; len = 0; }
      cur.push(k);
      len += b.length + 2;
    }
    if (cur.length) groups.push(cur);

    var done = 0;
    var reverted = 0;
    for (var g = 0; g < groups.length; g++) {
      var ids = groups[g];
      var joined = ids.map(function (x) { return blocks[x]; }).join("\n\n");
      var out = await pipeline(c, joined, depth);
      var parts = out.split(/\n{2,}/).map(function (s) { return s.trim(); }).filter(function (s) { return s.length; });

      if (parts.length !== ids.length) {
        for (var j = 0; j < ids.length; j++) {
          var one = await pipeline(c, blocks[ids[j]], depth);
          one = await enforceLength(c, blocks[ids[j]], one);
          var gr = await guard(c, blocks[ids[j]], one, depth);
          res[ids[j]] = gr.text;
          if (gr.lost) reverted++;
          done++;
          if (onProgress) onProgress(done, blocks.length);
        }
        continue;
      }
      for (var j2 = 0; j2 < ids.length; j2++) {
        var part = await enforceLength(c, blocks[ids[j2]], parts[j2]);
        var gr2 = await guard(c, blocks[ids[j2]], part, depth);
        res[ids[j2]] = gr2.text;
        if (gr2.lost) reverted++;
      }
      done += ids.length;
      if (onProgress) onProgress(done, blocks.length);
    }
    return { blocks: res, reverted: reverted };
  }

  /* ---------- texte brut ---------- */
  async function humanizeText(text, depth, onProgress) {
    var c = cfg();
    var blocks = String(text).split(/\n+/);
    var r = await rewriteBlocks(c, blocks, depth || "standard", onProgress);
    return { text: r.blocks.join("\n\n").trim(), reverted: r.reverted, blocks: blocks.length };
  }

  /* ---------- document Word ---------- */
  function collectSegments(xml) {
    var doc = new DOMParser().parseFromString(xml, "application/xml");
    if (doc.getElementsByTagName("parsererror").length) throw new Error("Document Word illisible.");
    var unsafe = ["drawing", "pict", "object", "fldChar", "instrText", "sdt", "tab", "br", "hyperlink"];
    var paras = Array.prototype.slice.call(doc.getElementsByTagNameNS(W_NS, "p"));
    var jobs = [];
    var notes = 0;
    paras.forEach(function (p) {
      var refs = p.getElementsByTagNameNS(W_NS, "footnoteReference").length + p.getElementsByTagNameNS(W_NS, "endnoteReference").length;
      notes += refs;
      for (var i = 0; i < unsafe.length; i++) {
        if (p.getElementsByTagNameNS(W_NS, unsafe[i]).length) return;
      }
      var style = p.getElementsByTagNameNS(W_NS, "pStyle")[0];
      var styleVal = style ? (style.getAttributeNS(W_NS, "val") || "") : "";
      if (/heading|titre|title|заголов/i.test(styleVal)) return;
      var runs = Array.prototype.slice.call(p.getElementsByTagNameNS(W_NS, "r"));
      var seg = [];
      var push = function () {
        if (!seg.length) return;
        var text = seg.map(function (r) {
          return Array.prototype.slice.call(r.getElementsByTagNameNS(W_NS, "t")).map(function (t) { return t.textContent; }).join("");
        }).join("");
        var t = text.trim();
        var w = t.split(/\s+/).length;
        var prose = w >= 6 || /[.!?…]$/.test(t);
        if (t && prose && !/^(tableau|figure|graphique|annexe|source|liste des)\b/i.test(t)) jobs.push({ runs: seg.slice(), text: text });
        seg = [];
      };
      runs.forEach(function (r) {
        var rRefs = r.getElementsByTagNameNS(W_NS, "footnoteReference").length + r.getElementsByTagNameNS(W_NS, "endnoteReference").length;
        if (rRefs) { push(); return; }
        seg.push(r);
      });
      push();
    });
    return { doc: doc, jobs: jobs, notes: notes };
  }

  async function humanizeDocx(xml, depth, onProgress) {
    var c = cfg();
    var got = collectSegments(xml);
    var jobs = got.jobs;
    var blocks = jobs.map(function (j) { return j.text; });
    var r = await rewriteBlocks(c, blocks, depth || "standard", onProgress);

    var changed = 0;
    jobs.forEach(function (job, i) {
      var next = r.blocks[i];
      if (next == null || next === job.text) return;
      var firstTs = Array.prototype.slice.call(job.runs[0].getElementsByTagNameNS(W_NS, "t"));
      if (!firstTs.length) return;
      firstTs[0].textContent = next;
      firstTs[0].setAttribute("xml:space", "preserve");
      firstTs.slice(1).forEach(function (t) { t.textContent = ""; });
      job.runs.slice(1).forEach(function (run) {
        Array.prototype.slice.call(run.getElementsByTagNameNS(W_NS, "t")).forEach(function (t) { t.textContent = ""; });
      });
      changed++;
    });

    return {
      xml: new XMLSerializer().serializeToString(got.doc),
      changed: changed,
      notes: got.notes,
      reverted: r.reverted
    };
  }

  /* ---------- test de connexion ---------- */
  async function probe() {
    var c = cfg();
    var out = await chat(c, [
      { role: "system", content: "Réponds uniquement par OK." },
      { role: "user", content: "Test." }
    ], { temperature: 0, maxTokens: 8 });
    return out.slice(0, 20) || "OK";
  }

  /* ---------- interface ---------- */
  function bind() {
    var sel = document.querySelector("#provider");
    var key = document.querySelector("#apikey");
    var model = document.querySelector("#model");
    var base = document.querySelector("#apibase");
    var state = document.querySelector("#llmState");
    var test = document.querySelector("#llmTest");
    if (!sel || sel.dataset.bound) return;
    sel.dataset.bound = "1";

    Object.keys(PRESETS).forEach(function (k) {
      var o = document.createElement("option");
      o.value = k;
      o.textContent = PRESETS[k].label;
      sel.appendChild(o);
    });

    function paint() {
      sel.value = CFG.provider;
      if (key) key.value = CFG.key || "";
      if (model) model.value = CFG.model || "";
      if (base) { base.value = CFG.base || ""; base.style.display = CFG.provider === "custom" ? "" : "none"; }
      if (state) state.textContent = CFG.key || CFG.provider === "ollama" ? "prêt" : "clé requise";
    }
    paint();

    sel.addEventListener("change", function () {
      var p = PRESETS[sel.value] || PRESETS.custom;
      CFG.provider = sel.value;
      CFG.base = p.base;
      CFG.model = p.model;
      saveCfg(CFG);
      paint();
    });
    if (key) key.addEventListener("input", function () { CFG.key = key.value.trim(); saveCfg(CFG); if (state) state.textContent = CFG.key ? "clé enregistrée" : "clé requise"; });
    if (model) model.addEventListener("input", function () { CFG.model = model.value.trim(); saveCfg(CFG); });
    if (base) base.addEventListener("input", function () { CFG.base = base.value.trim(); saveCfg(CFG); });

    if (test) test.addEventListener("click", async function () {
      if (state) state.textContent = "test…";
      try {
        var r = await probe();
        if (state) state.textContent = "connecté (" + r + ")";
      } catch (e) {
        if (state) state.textContent = "échec : " + (e.message || "erreur");
      }
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind);
  else bind();

  window.NimbaLLM = {
    PRESETS: PRESETS,
    config: cfg,
    save: function () { saveCfg(CFG); },
    probe: probe,
    humanizeText: humanizeText,
    humanizeDocx: humanizeDocx
  };
})();
