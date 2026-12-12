/* Nimba — espace des clés d'essai (local, sans serveur) */
(function () {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const STORE = "nimba-keys";
  const LOGIN = { user: "idrissa", pass: "ram@2027" };
  const MAX_TRIES = 2;

  function load() {
    try {
      const raw = localStorage.getItem(STORE);
      if (raw) return JSON.parse(raw);
    } catch (e) {}
    const seed = {
      keys: [
        { k: "NIMBA-A2K7-9QP4", uses: 2, used: 0 },
        { k: "NIMBA-B8M3-4RT6", uses: 3, used: 0 }
      ]
    };
    try { localStorage.setItem(STORE, JSON.stringify(seed)); } catch (e) {}
    return seed;
  }
  function save(db) { try { localStorage.setItem(STORE, JSON.stringify(db)); } catch (e) {} }

  function randomKey() {
    const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const part = () => Array.from({ length: 4 }, () => A[Math.floor(Math.random() * A.length)]).join("");
    return "NIMBA-" + part() + "-" + part();
  }

  let tries = 0;
  let lockedUntil = 0;

  $("#loginBtn").addEventListener("click", () => {
    const now = Date.now();
    if (now < lockedUntil) {
      $("#loginErr").textContent = "Accès suspendu " + Math.ceil((lockedUntil - now) / 1000) + " s.";
      return;
    }
    const u = $("#user").value.trim().toLowerCase();
    const p = $("#pass").value;
    if (u === LOGIN.user && p.trim().toLowerCase() === LOGIN.pass) {
      $("#loginCard").classList.add("hidden");
      $("#panel").classList.remove("hidden");
      render();
      return;
    }
    tries++;
    if (tries >= MAX_TRIES) {
      lockedUntil = now + 30000;
      $("#loginErr").textContent = "Identifiants incorrects. Deuxième tentative échouée : accès suspendu 30 secondes.";
    } else {
      $("#loginErr").textContent = "Identifiants incorrects. Il reste " + (MAX_TRIES - tries) + " tentative.";
    }
  });

  function render() {
    const db = load();
    const box = $("#keys");
    box.innerHTML = db.keys.map((row, i) => {
      const left = Math.max(0, row.uses - row.used);
      return '<div class="key"><div><code>' + row.k + '</code><div class="hint">' +
        (left > 0 ? left + " essai(s) restant(s) sur " + row.uses : "clé épuisée") +
        '</div></div><div><span class="tag' + (left ? "" : " out") + '">' + (left ? "active" : "épuisée") +
        '</span> <button class="btn-ghost" data-copy="' + i + '">Copier</button></div></div>';
    }).join("");
    box.querySelectorAll("[data-copy]").forEach((b) => {
      b.addEventListener("click", () => {
        const row = load().keys[Number(b.dataset.copy)];
        navigator.clipboard.writeText(row.k).then(() => { b.textContent = "Copié"; setTimeout(() => (b.textContent = "Copier"), 1500); });
      });
    });
  }

  $("#genBtn").addEventListener("click", () => {
    const uses = Number($("#uses").value);
    const db = load();
    const k = randomKey();
    db.keys.unshift({ k: k, uses: uses, used: 0 });
    save(db);
    render();
    $("#genErr").textContent = "Clé créée : " + k;
  });

  $("#resetBtn").addEventListener("click", () => {
    const db = load();
    db.keys.forEach((r) => (r.used = 0));
    save(db);
    render();
  });

  load();
})();