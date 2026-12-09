/*
  Store: shared observations (Supabase) + this visitor's own notebook.

  Shared: with supabaseUrl and supabaseAnonKey filled in config.js, everyone's
  observations are stored in one Supabase table and every visitor sees them.
  Without them the site runs in DEMO mode: the "shared" inbox only holds what
  was written in this browser, and a banner says so.

  Notebook: each visitor's own observations, and their mode / seen artworks,
  are always kept in this browser (localStorage), whether or not they share.
*/
(function () {
  "use strict";
  const cfg = window.BTL_CONFIG || {};
  const url = (cfg.supabaseUrl || "").replace(/\/+$/, "");
  const key = cfg.supabaseAnonKey || "";
  const shared = Boolean(url && key);

  const K = { demo: "btl-demo-shared", notes: "btl-notebook", prefs: "btl-prefs" };

  function load(k, fallback) {
    try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? fallback : v; }
    catch (e) { return fallback; }
  }
  function save(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage blocked */ }
  }
  function headers(extra) {
    // New publishable keys (sb_publishable_...) go only in the apikey header;
    // legacy anon keys are JWTs (eyJ...) and may also be sent as a Bearer token.
    const base = { apikey: key, "Content-Type": "application/json" };
    if (key.startsWith("eyJ")) base.Authorization = "Bearer " + key;
    return Object.assign(base, extra || {});
  }
  const r4 = (n) => Math.round(Number(n) * 10000) / 10000;
  const txt = (s, n) => { s = (s || "").trim(); return s ? s.slice(0, n) : null; };

  function clean(o) {
    return {
      artwork_id: o.artwork_id,
      phase: o.phase === "again" ? "again" : "first",
      x: r4(o.x), y: r4(o.y), w: r4(o.w), h: r4(o.h),
      drew: txt(o.drew, 600), feel: txt(o.feel, 600), evidence: txt(o.evidence, 600),
      now_notice: txt(o.now_notice, 600), name: txt(o.name, 40)
    };
  }

  async function listShared(artworkId) {
    if (!shared) {
      return load(K.demo, []).filter((r) => r.artwork_id === artworkId)
        .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
    }
    const q = url + "/rest/v1/observations?select=id,created_at,artwork_id,phase,x,y,w,h,drew,feel,evidence,now_notice,name" +
      "&artwork_id=eq." + encodeURIComponent(artworkId) + "&order=created_at.desc&limit=200";
    const res = await fetch(q, { headers: headers() });
    if (!res.ok) throw new Error("Could not load observations (" + res.status + ")");
    return res.json();
  }

  const newKey = () => (crypto.randomUUID ? crypto.randomUUID()
    : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16)));

  // Returns the new row plus editKey: the secret that lets this browser edit or
  // delete it later (null if the database is not set up for editing yet).
  async function addShared(o) {
    const row = clean(o);
    if (!row.drew && !row.feel && !row.evidence && !row.now_notice) return null;
    if (!shared) {
      const saved = Object.assign({ id: "local-" + Date.now(), created_at: new Date().toISOString() }, row);
      const all = load(K.demo, []); all.push(saved); save(K.demo, all);
      saved.editKey = "local";
      return saved;
    }
    const post = (body) => fetch(url + "/rest/v1/observations?select=id,created_at", {
      method: "POST", headers: headers({ Prefer: "return=representation" }), body: JSON.stringify(body)
    });
    const editKey = newKey();
    let res = await post(Object.assign({ edit_key: editKey }, row));
    let keyed = true;
    if (!res.ok && (res.status === 400 || res.status === 401 || res.status === 403)) {
      // Database not updated for editing yet: share without an edit key.
      res = await post(row); keyed = false;
    }
    if (!res.ok) throw new Error("Could not share your observation (" + res.status + ")");
    const out = (await res.json())[0];
    if (out) out.editKey = keyed ? editKey : null;
    return out;
  }

  async function rpc(fn, args) {
    const res = await fetch(url + "/rest/v1/rpc/" + fn, { method: "POST", headers: headers(), body: JSON.stringify(args) });
    if (!res.ok) throw new Error("(" + res.status + ")");
    return res.json();
  }

  // Edit this visitor's own shared observation. Resolves true if it changed.
  async function editShared(id, editKey, o) {
    if (!id || !editKey) return false;
    const row = clean(Object.assign({ x: 0, y: 0, w: 1, h: 1 }, o));
    if (!shared) {
      const all = load(K.demo, []); const r = all.find((x) => x.id === id);
      if (!r) return false;
      ["drew", "feel", "evidence", "now_notice", "name"].forEach((k) => (r[k] = row[k]));
      save(K.demo, all); return true;
    }
    return rpc("edit_observation", { p_id: id, p_key: editKey, p_drew: row.drew, p_feel: row.feel, p_evidence: row.evidence, p_now_notice: row.now_notice, p_name: row.name });
  }

  async function deleteShared(id, editKey) {
    if (!id || !editKey) return false;
    if (!shared) { save(K.demo, load(K.demo, []).filter((x) => x.id !== id)); return true; }
    return rpc("delete_observation", { p_id: id, p_key: editKey });
  }

  // ---- personal notebook: { [artworkId]: { first: {...}, again: {...}, sharedIds: [] } }
  const notebook = {
    all: () => load(K.notes, {}),
    get: (id) => load(K.notes, {})[id] || null,
    put(id, entry) { const all = load(K.notes, {}); all[id] = Object.assign(all[id] || {}, entry); save(K.notes, all); },
    clear(id) { const all = load(K.notes, {}); delete all[id]; save(K.notes, all); }
  };
  const prefs = {
    get: () => load(K.prefs, { mode: null, seen: [] }),
    set(p) { save(K.prefs, Object.assign(prefs.get(), p)); }
  };

  window.BTLStore = { shared, listShared, addShared, editShared, deleteShared, notebook, prefs };
})();
