/* Nimba — licence locale : 2 essais gratuits, puis clés à usage unique liées à l'appareil */
(function () {
  "use strict";
  const STORE = "nimba-licence";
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
  window.NimbaLicence = { status: status, consume: consume, createKey: createKey, read: read, write: write, FREE: FREE };
})();