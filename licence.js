/* Nimba — licence locale : 2 essais gratuits, puis clés à usage unique liées à l'appareil */
(function () {
  "use strict";
  const STORE = "nimba-licence";
  const H_TRIAL = "a5ff8b9483f8356aa71d158b3c2dfd3a79b98a13709c19fe8a8db8078f7c1717";
  async function sha256(s) {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(s)));
    return Array.from(new Uint8Array(buf)).map((x) => x.toString(16).padStart(2, "0")).join("");
  }
  const FREE = 2;

  function uuid() {
    try { if (crypto && crypto.randomUUID) return crypto.randomUUID(); } catch (e) {}
    return "dev-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
  }
  function read() {
    try {
      const raw = localStorage.getItem(STORE);
      if (raw) {
        const db = JSON.parse(raw);
        if (db && db.device && Array.isArray(db.keys)) return db;
      }
    } catch (e) {}
    const db = { device: uuid(), trial: 0, keys: [] };
    write(db);
    return db;
  }
  function write(db) { try { localStorage.setItem(STORE, JSON.stringify(db)); } catch (e) {} }

  function status() {
    const db = read();
    const usable = db.keys.filter((k) => !k.used && k.device === db.device).length;
    return { device: db.device, free: FREE, used: db.trial, freeLeft: Math.max(0, FREE - db.trial), keys: usable };
  }
  function consume() {
    const db = read();
    if (db.trial < FREE) {
      db.trial++;
      write(db);
      return { ok: true, kind: "trial", left: FREE - db.trial };
    }
    const key = db.keys.find((k) => !k.used && k.device === db.device);
    if (key) {
      key.used = 1;
      key.usedAt = new Date().toISOString();
      write(db);
      return { ok: true, kind: "key", key: key.k };
    }
    return { ok: false };
  }
  function createKey() {
    const db = read();
    const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const part = () => Array.from({ length: 4 }, () => A[Math.floor(Math.random() * A.length)]).join("");
    const k = "NIMBA-" + part() + "-" + part();
    db.keys.unshift({ k: k, used: 0, device: db.device, created: new Date().toISOString() });
    write(db);
    return k;
  }
  function sessionKind() { try { return sessionStorage.getItem("nimba-open") || ""; } catch (e) { return ""; } }
  async function open(user, pass, key) {
    const db = read();
    if (key) {
      const code = String(key).trim().toUpperCase();
      const row = db.keys.find((r) => r.k === code && !r.used && r.device === db.device);
      if (!row) return { ok: false, reason: "key" };
      row.used = 1;
      row.usedAt = new Date().toISOString();
      write(db);
      try { sessionStorage.setItem("nimba-open", "key"); } catch (e) {}
      return { ok: true, kind: "key" };
    }
    const u = String(user || "").trim().toLowerCase();
    const p = await sha256(String(pass || ""));
    if (u === "essaie" && p === H_TRIAL) {
      if (db.trial < FREE) {
        try { sessionStorage.setItem("nimba-open", "trial"); } catch (e) {}
        return { ok: true, kind: "trial", left: FREE - db.trial };
      }
      return { ok: false, reason: "trial" };
    }
    return { ok: false, reason: "login" };
  }
  function isOpen() { return !!sessionKind(); }
  window.NimbaLicence = { status: status, consume: consume, createKey: createKey, read: read, write: write, FREE: FREE, open: open, isOpen: isOpen, sessionKind: sessionKind, sha256: sha256 };
})();