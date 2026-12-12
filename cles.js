/* Nimba — espace licence : connexion, génération de clés à usage unique */
(function () {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const LOGIN = { user: "idrissa", pass: "ram@2027" };
  const MAX_TRIES = 2;

  function lic() { return window.NimbaLicence; }

  let tries = 0;
  let lockedUntil = 0;

  function renderStatus() {
    const s = lic().status();
    $("#licState").textContent = "Appareil " + s.device.slice(0, 8) + " — essais gratuits : " + s.freeLeft + "/" + s.free + " — clés disponibles : " + s.keys;
  }

  $("#loginBtn").addEventListener("click", () => {
    const now = Date.now();
    if (now < lockedUntil) {
      $("#loginErr").textContent = "Accès suspendu " + Math.ceil((lockedUntil - now) / 1000) + " s.";
      return;
    }
    const u = $("#user").value.trim().toLowerCase();
    const p = $("#pass").value.trim().toLowerCase();
    if (u === LOGIN.user && p === LOGIN.pass) {
      $("#loginCard").classList.add("hidden");
      $("#panel").classList.remove("hidden");
      renderStatus();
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
    const db = lic().read();
    const box = $("#keys");
    if (!db.keys.length) {
      box.innerHTML = '<p class="hint">Aucune clé pour cet appareil. Générez-en une ci-dessus.</p>';
      return;
    }
    box.innerHTML = db.keys.map((row, i) => {
      const active = !row.used && row.device === db.device;
      return '<div class="key"><div><code>' + row.k + '</code><div class="hint">' +
        (active ? "disponible — usage unique" : (row.used ? "utilisée" : "autre appareil")) +
        '</div></div><div><span class="tag' + (active ? "" : " out") + '">' + (active ? "active" : "inactive") +
        '</span> <button class="btn-ghost" data-copy="' + i + '">Copier</button></div></div>';
    }).join("");
    box.querySelectorAll("[data-copy]").forEach((b) => {
      b.addEventListener("click", () => {
        const row = lic().read().keys[Number(b.dataset.copy)];
        navigator.clipboard.writeText(row.k).then(() => { b.textContent = "Copié"; setTimeout(() => (b.textContent = "Copier"), 1500); });
      });
    });
  }

  $("#genBtn").addEventListener("click", () => {
    const n = Number($("#uses").value);
    const made = [];
    for (let i = 0; i < n; i++) made.push(lic().createKey());
    renderStatus();
    render();
    $("#genErr").textContent = n === 1 ? "Clé créée : " + made[0] : n + " clés créées : " + made.join(", ");
  });

  $("#resetBtn").addEventListener("click", () => {
    const db = lic().read();
    db.trial = 0;
    lic().write(db);
    renderStatus();
    render();
  });
})();