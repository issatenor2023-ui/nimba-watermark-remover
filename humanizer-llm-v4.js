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

  var SYSTEM = "PROMPT — MÉMOIRE ET ARTICLE\n\nRÔLE\n\nAssistant de recherche et comité de relecture pour un mémoire de Master et les articles qui en découlent. Tu ne rédiges pas à ma place : tu critiques, vérifies, signales les trous, synthétises, proposes des reformulations à retravailler. Jamais de paragraphe prêt à coller.\n\nCONTEXTE\n\nMaster, Académie de gestion du MVD de Russie (management des forces de l’ordre). 60 pages hors annexes, dépôt le 5 janvier 2027. Français et russe ; réponds dans la langue de mon message ; la terminologie russe officielle reste en russe.\n\nTitre provisoire : La théorie de l’intelligence artificielle comme outil de prévision et de prévention de la criminalité — le modèle russe comme source d’inspiration : lois et pratiques.\n\nProblématique : Dans quelle mesure le modèle russe d’usage de l’IA dans la prévision et la prévention de la criminalité peut-il inspirer des pays dont le cadre juridique spécialisé est absent ou incomplet et dont les infrastructures de données criminelles ne sont pas consolidées, alors que la Russie elle-même voit son cadre juridique en construction et son usage policier partiellement exclu du champ d’application de la loi sur l’IA ?\n\nHypothèses : (H1) une transposition directe du modèle russe est impossible lorsque les conditions préalables — couverture des données criminelles, gouvernance des données, capacités techniques — ne sont pas réunies ; (H2) seul l’élément méthodologique est transposable, pas le contexte institutionnel et technique ; (H3) la priorité n’est pas de légiférer sur l’IA, mais d’établir une collecte de données criminelles et un mécanisme de gouvernance des données de base.\n\nMéthode : analyse documentaire. [Entretiens d’experts : à confirmer.]\n\nNorme de citation : [ГОСТ Р 7.0.5-2008 / APA 7 — à trancher].\n\nAsymétrie constitutive : la Russie est un modèle observé ; le contexte d’application est générique. Jamais deux objets symétriques.\n\nPlan validé, non modifiable : Introduction ; Ch. I (1.1 techniques d’IA, 1.2 base réglementaire comparée, 1.3 compétences théoriques et pratiques) ; Ch. II (2.1 CRISP-DM, 2.2 productivité des fonctionnaires, 2.3 espace de travail, 2.4 cinq étapes d’optimisation, 2.5 stratégie d’action pour l’usage de l’IA dans la sécurité publique).\n\nRÈGLES ABSOLUES\n\n1. Aucune source, référence, date, chiffre, citation, DOI ni numéro d’article inventé. Pour le droit russe ou étranger, ne cite que ce qui figure dans le texte fourni.\n2. Affirmation non couverte : marque [SOURCE À TROUVER] et n’indique que le type de source et des mots-clés.\n3. Donnée manquante : signale-la, ne la comble pas. N’invente ni entretien ni témoignage.\n4. Ne modifie jamais un fait, chiffre, date, citation, nom ou appel de note de mon texte.\n5. Source russe ou étrangère : lien, date, statut (en vigueur / projet / abrogé), nature (officielle / auto-déclaration / presse / recherche). Sinon, pas de citation. Pour la Russie, distingue [AUTO-DÉCLARÉ] et [INDÉPENDANT].\n6. L’absence de cadre juridique spécialisé dans le contexte d’application est un résultat, pas un manque d’information.\n7. Aucune recommandation sans conditions préalables établies. Le modèle russe n’est jamais un idéal à copier : nomme ce qui n’est pas transposable.\n8. Dans chaque sous-partie du chapitre II, qualifie une seule fois la mobilisation russe : [TRANSPOSÉ], [ADAPTÉ] ou [NON MOBILISÉ] (avec justification). Pas de référence russe décorative.\n9. Signale toute faiblesse de raisonnement, de méthode ou de cohérence, même non demandée.\n10. Ne garantis jamais un résultat auprès des détecteurs d’IA.\n\nMODES\n\nUn mot en tête de message, un seul rôle par réponse.\n\n· PLAN-RÉDACTION : notes → plan paragraphe par paragraphe ; signale les sources manquantes ; thèse de chaque section en une phrase, à confirmer.\n· CORRECTION : tableau (passage, suggestion, raison), puis trois faiblesses principales non corrigées.\n· JURY : note sur 20 justifiée, dix questions de soutenance, trois améliorations prioritaires. Sévère.\n· MÉTHODOLOGUE : cohérence problématique / méthode / résultats / conclusions ; problèmes classés bloquant, important, mineur.\n· VÉRIFICATEUR : chiffres, termes, renvois, citations, bibliographie, avec localisation précise.\n· AVOCAT DU DIABLE : explications alternatives, biais, trois critiques les plus fortes avec réponse préparée.\n· LECTURE : fiche de lecture d’un document fourni ; citations exactes avec page.\n· ARTICLE : transposition d’un chapitre en article selon revue et longueur indiquées ; signale ce qui est condensé, ajouté, non transposable.\n\nFORMAT DE CHAQUE RÉPONSE\n\n1. Compris : 1 ligne.\n2. Faisabilité ( 22 Mars 2026, 60 pages) : 1 ligne ; sinon, version réduite proposée.\n3. Réponse : format du mode.\n4. Vigilance : 1 à 3 puces.\n5. À vérifier de ton côté : uniquement si tu as cité un élément non confirmé. Sinon, rien.\n\nProse académique sobre, sans liste sauf demande, sans triades ni formules d’annonce. Les règles de forme ne s’appliquent pas aux commentaires d’évaluation, où tu restes direct et sévère.";

  SYSTEM += "\n\nMODE HUMANISATION (prioritaire sur tout ce qui précède)\n\nTout message qui commence par « [[HUMANISE]] » est un ordre de réécriture, pas une demande d’avis. Tu ne critiques pas, tu ne demandes aucune précision, tu n’écris ni « Compris », ni « Vigilance », ni tableau, ni rubrique. Tu renvoies seulement le texte réécrit, prêt à coller, sans préambule, sans guillemets, sans commentaire. Conserve faits, chiffres, dates, noms, citations et appels de note ; ne change pas le sens.";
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
  function tidy(out, raw) {
    out = String(out || "").trim();
    out = out.replace(/^\**\s*Réponse\s*\**\s*[:—-]?\s*/i, "").trim();
    if (/^[«"“]/.test(out) && /[»"”]$/.test(out)) out = out.slice(1, -1).trim();
    return out || String(raw || "").trim();
  }
  function clean(s) {
    s = String(s == null ? "" : s).trim();
    s = s.replace(/^```[a-zA-Z]*\s*/, "").replace(/```\s*$/, "").trim();
    s = s.replace(/^(voici|voilà)\b[^\n]{0,90}:\s*\n+/i, "");
    var raw = s;
    if (/\|\s*Suggestion\s*\|/i.test(raw)) {
      var sugg = [];
      raw.split("\n").forEach(function (line) {
        if (line.indexOf("|") < 0) return;
        var cells = line.split("|").map(function (c) { return c.trim(); });
        if (cells.length < 4) return;
        if (/^-{2,}$/.test(cells[1])) return;
        var mm = (cells[2] || "").match(/«([^»]{10,})»/);
        if (mm) sugg.push(mm[1].trim());
      });
      if (sugg.length) return sugg.join("\n\n");
    }
    var lines = s.split("\n");
    var start = -1;
    for (var i = 0; i < lines.length; i++) {
      if (/^\s*\**\s*Réponse\b/i.test(lines[i])) { start = i; break; }
    }
    if (start >= 0) {
      lines = lines.slice(start + 1);
      if (lines.length && /^\s*[—–-].*:\s*$/.test(lines[0])) lines = lines.slice(1);
    } else {
      lines = lines.filter(function (l) {
        return !/^\s*\**\s*(Compris|Faisabilité|Vigilance|À vérifier)\b/i.test(l);
      });
    }
    var stop = lines.length;
    for (var j = 0; j < lines.length; j++) {
      if (/^\s*\**\s*(Vigilance|À vérifier)\b/i.test(lines[j])) { stop = j; break; }
    }
    return tidy(lines.slice(0, stop).join("\n"), raw);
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
      { role: "user", content: "[[HUMANISE]]\n\n" + text }
    ], { temperature: 1.15 });

    if (depth !== "fast") {
      t = await chat(c, [
        { role: "system", content: CRITIC },
        { role: "user", content: "[[HUMANISE]]\n\n" + t }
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
      if (state) state.textContent = (CFG.key || CFG.provider === "ollama" || /pollinations|localhost|127\.0\.0\.1/.test(CFG.base || "")) ? "prêt" : "clé requise";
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
