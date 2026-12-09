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

  async function addShared(o) {
    const row = clean(o);
    if (!row.drew && !row.feel && !row.evidence && !row.now_notice) return null;
    if (!shared) {
      const saved = Object.assign({ id: "local-" + Date.now(), created_at: new Date().toISOString() }, row);
      const all = load(K.demo, []); all.push(saved); save(K.demo, all);
      return saved;
    }
    const res = await fetch(url + "/rest/v1/observations", {
      method: "POST", headers: headers({ Prefer: "return=representation" }), body: JSON.stringify(row)
    });
    if (!res.ok) throw new Error("Could not share your observation (" + res.status + ")");
    return (await res.json())[0];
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

  window.BTLStore = { shared, listShared, addShared, notebook, prefs };
})();
