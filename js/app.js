/* Before the Label: interface
   Pages: opening · gallery · artwork flow · notebook · about
   Flow (adapted from Visual Thinking Strategies):
     look → choose → respond → reveal (depends on mode) → again → compare
*/
(function () {
  "use strict";

  const ART = window.ARTWORKS;
  const Store = window.BTLStore;
  const main = document.getElementById("main");
  const live = document.getElementById("live");
  const labelBtn = document.getElementById("labelBtn");
  const drawer = document.getElementById("drawer");

  const MODES = {
    looking: { name: "Just Looking", blurb: "Only you and the artwork. Your crops and words go into your notebook. No one else's answers, and no label unless you ask for it." },
    shared: { name: "Shared Eyes", blurb: "After you respond, see an inbox of first impressions from other visitors. Each one is a detail and a sentence. No likes, no ranking." },
    label: { name: "The Label", blurb: "The museum information is with you from the start: title, artist, date, label and context, then a few details experts point to." }
  };
  const STEPS = [
    ["look", "Look"], ["choose", "Choose a detail"], ["respond", "Respond"],
    ["reveal", "Reveal"], ["again", "Look again"]
  ];
  const STEP_ORDER = ["look", "choose", "respond", "reveal", "again", "compare"];
  const QUESTIONS = [
    ["drew", "What drew you to this detail?"],
    ["feel", "How does it make you feel?"],
    ["evidence", "What do you see that makes you say that?"]
  ];

  // ---------- small helpers ----------
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === "class") el.className = v;
      else if (k === "text") el.textContent = v;
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat(Infinity)) {
      if (kid == null || kid === false) continue;
      el.appendChild(typeof kid === "string" ? document.createTextNode(kid) : kid);
    }
    return el;
  }
  const byId = (id) => ART.find((a) => a.id === id);
  const indexOf = (id) => ART.findIndex((a) => a.id === id);
  const say = (msg) => { live.textContent = ""; setTimeout(() => (live.textContent = msg), 30); };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function ago(iso) {
    const s = (Date.now() - new Date(iso).getTime()) / 1000;
    if (s < 60) return "just now";
    if (s < 3600) return Math.floor(s / 60) + " min ago";
    if (s < 86400) return Math.floor(s / 3600) + " h ago";
    const d = Math.floor(s / 86400);
    return d === 1 ? "yesterday" : d + " days ago";
  }

  // A detail of an artwork, drawn from the full image with CSS.
  function crop(art, r, cls) {
    const ratio = (r.w * art.w) / (r.h * art.h);
    const px = r.w >= 0.999 ? 0 : (r.x / (1 - r.w)) * 100;
    const py = r.h >= 0.999 ? 0 : (r.y / (1 - r.h)) * 100;
    return h("div", {
      class: "crop " + (cls || ""), role: "img",
      "aria-label": "A detail from the artwork",
      style: {
        aspectRatio: String(ratio),
        backgroundImage: "url(" + art.image + ")",
        backgroundSize: 100 / r.w + "% " + 100 / r.h + "%",
        backgroundPosition: px + "% " + py + "%"
      }
    });
  }

  // ---------- state ----------
  let prefs = Store.prefs.get();
  let mode = prefs.mode || "shared";
  const work = {}; // per artwork, in memory (drafts are mirrored to the notebook)
  function W(id) {
    if (!work[id]) {
      const saved = Store.notebook.get(id) || {};
      work[id] = {
        step: saved.again ? "compare" : saved.first ? "reveal" : "look",
        first: Object.assign({ share: true }, saved.first || {}),
        again: Object.assign({ share: true }, saved.again || {}),
        qIndex: saved.first && saved.first.done ? 3 : 0
      };
      work[id].reached = STEP_ORDER.indexOf(work[id].step);
    }
    return work[id];
  }
  function persist(id) {
    const s = W(id);
    Store.notebook.put(id, { first: s.first, again: s.again, updated: new Date().toISOString() });
  }
  function markSeen(id) {
    prefs = Store.prefs.get();
    if (!prefs.seen.includes(id)) { prefs.seen.push(id); Store.prefs.set({ seen: prefs.seen }); }
  }

  // Keep the shared inbox in step with this visitor's own answers:
  // add, update or remove their shared copy. Returns what happened.
  async function syncShared(id, s, phase) {
    const o = phase === "again" ? s.again : s.first;
    const keys = phase === "again" ? ["now_notice"] : ["drew", "feel", "evidence"];
    const hasWords = keys.some((k) => (o[k] || "").trim());
    const name = s.first.anon ? null : s.first.name;
    let result = "none";
    if (o.sharedId) {
      if (!o.editKey) return "locked";
      if (!hasWords || o.share === false) {
        await Store.deleteShared(o.sharedId, o.editKey);
        o.sharedId = null; o.editKey = null; result = "removed";
      } else {
        await Store.editShared(o.sharedId, o.editKey, Object.assign({}, o, { name: name }));
        result = "updated";
      }
    } else if (o.share !== false && hasWords && o.w) {
      const row = await Store.addShared(Object.assign({ artwork_id: id, phase: phase }, o, { name: name }));
      if (row) { o.sharedId = row.id; o.editKey = row.editKey || null; result = "shared"; }
    }
    persist(id);
    return result;
  }

  // ---------- mode switch ----------
  const modeBtns = document.querySelectorAll("[data-mode]");
  function setMode(m, announce) {
    mode = m;
    Store.prefs.set({ mode: m });
    modeBtns.forEach((b) => b.setAttribute("aria-checked", String(b.dataset.mode === m)));
    if (announce) say("Mode: " + MODES[m].name);
  }
  modeBtns.forEach((b) => b.addEventListener("click", () => {
    setMode(b.dataset.mode, true);
    // Re-render only what depends on the mode. Nothing typed is lost:
    // every keystroke is already kept in state.
    if (current.page === "artwork") render();
    if (current.page === "opening") render();
  }));
  setMode(mode, false);

  // ---------- label drawer ----------
  function tombstone(art) {
    return h("dl", { class: "tomb" },
      h("dt", { class: "tomb-artist" }, art.artist), h("dd", { class: "tomb-bio" }, art.artistBio),
      h("dt", { class: "tomb-title" }, h("em", null, art.title), ", " + art.date),
      h("dd", null, art.medium), h("dd", null, art.dimensions),
      h("dd", null, art.collection), h("dd", { class: "tomb-credit" }, art.credit)
    );
  }
  function sourcesList(art) {
    return h("div", { class: "sources" },
      h("p", { class: "eyebrow" }, "Sources"),
      h("ul", null, art.sources.map((s) => h("li", null, h("a", { href: s.url, target: "_blank", rel: "noopener" }, s.label)))),
      h("p", { class: "rights" }, art.rights),
      h("p", { class: "drafted" }, "Label and context drafted for this site from the sources above.")
    );
  }
  function openDrawer(art) {
    const body = drawer.querySelector(".drawer-body");
    body.replaceChildren(
      h("p", { class: "eyebrow" }, "The label"),
      tombstone(art),
      h("div", { class: "label-text" }, art.label.map((p) => h("p", null, p))),
      h("p", { class: "eyebrow" }, "Context"),
      h("div", { class: "context-text" }, art.context.map((p) => h("p", null, p))),
      sourcesList(art)
    );
    drawer.hidden = false;
    labelBtn.setAttribute("aria-expanded", "true");
    drawer.querySelector(".drawer-close").focus();
  }
  function closeDrawer() {
    if (drawer.hidden) return;
    drawer.hidden = true;
    labelBtn.setAttribute("aria-expanded", "false");
    labelBtn.focus();
  }
  labelBtn.addEventListener("click", () => {
    if (!drawer.hidden) return closeDrawer();
    if (current.page === "artwork") openDrawer(byId(current.id));
  });
  drawer.querySelector(".drawer-close").addEventListener("click", closeDrawer);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeDrawer(); });

  // ---------- router ----------
  let current = { page: "opening" };
  let timers = [];
  function clearTimers() { timers.forEach(clearInterval); timers = []; }

  function route() {
    const parts = (location.hash || "#/").slice(2).split("/");
    if (parts[0] === "gallery") current = { page: "gallery" };
    else if (parts[0] === "a" && byId(parts[1])) current = { page: "artwork", id: parts[1] };
    else if (parts[0] === "notebook") current = { page: "notebook" };
    else if (parts[0] === "about") current = { page: "about" };
    else current = { page: "opening" };
    render(true);
  }
  window.addEventListener("hashchange", route);

  function render(newPage) {
    clearTimers();
    drawer.hidden = true;
    labelBtn.hidden = current.page !== "artwork";
    labelBtn.setAttribute("aria-expanded", "false");
    document.querySelectorAll("[data-nav]").forEach((a) =>
      a.toggleAttribute("aria-current", a.dataset.nav === current.page));
    document.body.dataset.page = current.page;
    const views = { opening: viewOpening, gallery: viewGallery, artwork: viewArtwork, notebook: viewNotebook, about: viewAbout };
    main.replaceChildren(views[current.page]());
    if (newPage) { window.scrollTo(0, 0); main.focus({ preventScroll: true }); }
  }

  // ---------- 1. opening ----------
  function modeChooser() {
    return h("div", { class: "mode-cards", role: "radiogroup", "aria-label": "Choose how to look" },
      Object.keys(MODES).map((m) => h("button", {
        type: "button", role: "radio", class: "mode-card", "aria-checked": String(m === mode),
        onclick: () => { setMode(m, true); render(); }
      }, h("span", { class: "mode-name" }, MODES[m].name), h("span", { class: "mode-blurb" }, MODES[m].blurb)))
    );
  }
  function viewOpening() {
    return h("section", { class: "opening" },
      h("p", { class: "eyebrow" }, "An exhibition in ten works"),
      h("h1", { class: "display" }, "Before", h("br"), h("em", null, "the"), " Label"),
      h("p", { class: "invite" }, "A shared space for looking at art. Take all the time you need."),
      h("p", { class: "idea" }, "Look first, and read the label after. Choose the detail that caught your eye, put a first impression into words, and only then decide what else you want to know."),
      h("h2", { class: "small-head" }, "How would you like to look?"),
      modeChooser(),
      h("p", { class: "hint" }, "You can switch modes at any time, top right. The label is always one click away."),
      h("a", { class: "btn primary big", href: "#/gallery" }, "Start")
    );
  }

  // ---------- 2. gallery ----------
  function viewGallery() {
    const seen = Store.prefs.get().seen;
    return h("section", { class: "gallery" },
      h("header", { class: "page-head" },
        h("p", { class: "eyebrow" }, "Gallery"),
        h("h1", null, "Choose a work"),
        h("p", { class: "lede" }, "No titles, no names, yet. Pick whichever one you want to spend time with.")
      ),
      h("ol", { class: "wall" }, ART.map((a, i) => {
        const isSeen = seen.includes(a.id);
        return h("li", null, h("a", {
          class: "frame-link" + (isSeen ? " seen" : ""), href: "#/a/" + a.id,
          "aria-label": "Work " + (i + 1) + (isSeen ? ", already looked at" : "")
        },
          h("span", { class: "frame" }, h("img", { src: a.image, alt: "", loading: "lazy", width: a.w, height: a.h })),
          h("span", { class: "plate" }, "No. " + (i + 1), isSeen ? h("span", { class: "seen-mark", title: "Looked at" }, " · seen") : null)
        ));
      }))
    );
  }

  // ---------- 3. artwork flow ----------
  function viewArtwork() {
    const art = byId(current.id);
    const s = W(art.id);
    const n = indexOf(art.id) + 1;
    const stepIndex = STEPS.findIndex(([k]) => k === s.step);
    const progress = h("ol", { class: "steps", "aria-label": "Steps. Select a step you have already reached to go back to it." },
      STEPS.map(([k, name], i) => {
        const canGo = k !== s.step && i <= s.reached && (k !== "respond" || s.first.w);
        return h("li", {
          class: (i < stepIndex || s.step === "compare" ? "done" : "") + (k === s.step ? " now" : ""),
          "aria-current": k === s.step ? "step" : null
        }, canGo ? h("button", { type: "button", class: "step-go", onclick: () => go(art, k) }, name) : name);
      }));
    const head = h("div", { class: "flow-head" },
      h("a", { class: "back", href: "#/gallery" }, "← Gallery"),
      h("span", { class: "work-no" }, "No. " + n),
      progress
    );
    const body = {
      look: stepLook, choose: stepChoose, respond: stepRespond,
      reveal: stepReveal, again: stepAgain, compare: stepCompare
    }[s.step](art, s);
    // In The Label mode the museum information is there from the first step.
    if (mode === "label" && s.step !== "reveal" && s.step !== "compare") {
      const col = body.querySelector(".prompt");
      if (col) col.prepend(labelPeek(art));
    }
    return h("section", { class: "flow step-" + s.step }, head, body);
  }
  function labelPeek(art) {
    return h("details", { class: "label-peek", open: true },
      h("summary", null, h("span", { class: "eyebrow" }, "The Label")),
      h("div", { class: "wall-label" }, tombstone(art), h("div", { class: "label-text" }, art.label.map((p) => h("p", null, p)))),
      h("details", { class: "peek-context" }, h("summary", null, "Context"),
        h("div", { class: "context-text" }, art.context.map((p) => h("p", null, p)))));
  }
  function go(art, step) {
    const s = W(art.id);
    s.step = step;
    s.reached = Math.max(s.reached, STEP_ORDER.indexOf(step));
    render(); window.scrollTo(0, 0);
  }

  // -- Look: whole image, zoomable
  function stepLook(art) {
    const img = h("img", { src: art.image, alt: art.alt, draggable: "false" });
    const pane = h("div", { class: "zoom", tabindex: "0", "aria-label": "Artwork viewer. Use plus and minus to zoom, arrow keys to move." }, img);
    let z = 1, tx = 0, ty = 0;
    const apply = () => {
      const r = pane.getBoundingClientRect();
      const maxX = (r.width * (z - 1)) / 2, maxY = (r.height * (z - 1)) / 2;
      tx = clamp(tx, -maxX, maxX); ty = clamp(ty, -maxY, maxY);
      img.style.transform = "translate(" + tx + "px," + ty + "px) scale(" + z + ")";
      pane.classList.toggle("zoomed", z > 1);
    };
    const zoomTo = (nz) => { z = clamp(nz, 1, 6); if (z === 1) { tx = 0; ty = 0; } apply(); };
    pane.addEventListener("wheel", (e) => { e.preventDefault(); zoomTo(z * (e.deltaY < 0 ? 1.15 : 1 / 1.15)); }, { passive: false });
    let drag = null;
    pane.addEventListener("pointerdown", (e) => { if (z > 1) { drag = { x: e.clientX - tx, y: e.clientY - ty }; pane.setPointerCapture(e.pointerId); } });
    pane.addEventListener("pointermove", (e) => { if (drag) { tx = e.clientX - drag.x; ty = e.clientY - drag.y; apply(); } });
    pane.addEventListener("pointerup", () => (drag = null));
    pane.addEventListener("dblclick", () => zoomTo(z > 1 ? 1 : 2.5));
    pane.addEventListener("keydown", (e) => {
      const k = e.key;
      if (k === "+" || k === "=") zoomTo(z * 1.25);
      else if (k === "-") zoomTo(z / 1.25);
      else if (k === "0") zoomTo(1);
      else if (k.startsWith("Arrow")) {
        const d = 40;
        if (k === "ArrowLeft") tx += d; if (k === "ArrowRight") tx -= d;
        if (k === "ArrowUp") ty += d; if (k === "ArrowDown") ty -= d;
        apply();
      } else return;
      e.preventDefault();
    });
    const views = art.views ? h("div", { class: "other-views" },
      h("p", { class: "eyebrow" }, "Other views"),
      h("div", { class: "views-row" }, art.views.map((v) => h("figure", null,
        h("img", { src: v.image, alt: v.caption + " view of the same object" }), h("figcaption", null, v.caption))))
    ) : null;
    return h("div", { class: "stage-wrap" },
      h("div", { class: "stage" }, pane,
        h("div", { class: "zoom-ctl" },
          h("button", { type: "button", "aria-label": "Zoom in", onclick: () => zoomTo(z * 1.4) }, "+"),
          h("button", { type: "button", "aria-label": "Zoom out", onclick: () => zoomTo(z / 1.4) }, "−"),
          h("button", { type: "button", "aria-label": "Fit to screen", onclick: () => zoomTo(1) }, "Fit"))),
      h("div", { class: "prompt" },
        h("p", { class: "eyebrow" }, "Look"),
        h("h1", { class: "q" }, "Take a moment. What do you notice first?"),
        h("p", { class: "hint" }, "There is no timer. Zoom in with the buttons, the scroll wheel, or a double click, and drag to move around."),
        views,
        h("button", { type: "button", class: "btn primary", onclick: () => go(art, "choose") }, "I've found something →"))
    );
  }

  // -- Crop selector (used for the first detail and for "look again")
  function selector(art, rect, onChange) {
    const img = h("img", { src: art.image, alt: art.alt, draggable: "false" });
    const box = h("div", { class: "sel-box", hidden: true }, h("span", { class: "sel-handle", "aria-hidden": "true" }));
    const stage = h("div", {
      class: "sel-stage", tabindex: "0", role: "application",
      "aria-label": "Choose a detail. Click or tap a spot to place a frame. With the keyboard: Enter places a frame in the centre, arrow keys move it, Shift with arrows resizes it, Enter confirms."
    }, img, box);
    const ratio = art.w / art.h;
    let r = rect && rect.w ? { x: rect.x, y: rect.y, w: rect.w, h: rect.h } : null;

    function draw() {
      if (!r) { box.hidden = true; return; }
      box.hidden = false;
      Object.assign(box.style, { left: r.x * 100 + "%", top: r.y * 100 + "%", width: r.w * 100 + "%", height: r.h * 100 + "%" });
    }
    function fix() {
      r.w = clamp(r.w, 0.04, 1); r.h = clamp(r.h, 0.04, 1);
      r.x = clamp(r.x, 0, 1 - r.w); r.y = clamp(r.y, 0, 1 - r.h);
    }
    function place(cx, cy) {
      const side = 0.24; // fraction of the shorter side
      const w = ratio >= 1 ? side / ratio : side, hh = ratio >= 1 ? side : side * ratio;
      r = { x: cx - w / 2, y: cy - hh / 2, w: w, h: hh };
      fix(); draw(); onChange(Object.assign({}, r));
    }
    const pt = (e) => {
      const b = stage.getBoundingClientRect();
      return { x: (e.clientX - b.left) / b.width, y: (e.clientY - b.top) / b.height };
    };
    let mode = null, start = null, orig = null;
    stage.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      const p = pt(e);
      if (e.target.classList.contains("sel-handle")) mode = "resize";
      else if (r && e.target === box) mode = "move";
      else { place(p.x, p.y); mode = "move"; }
      start = p; orig = Object.assign({}, r);
      stage.setPointerCapture(e.pointerId);
      stage.focus({ preventScroll: true });
    });
    stage.addEventListener("pointermove", (e) => {
      if (!mode) return;
      const p = pt(e);
      if (mode === "move") { r.x = orig.x + (p.x - start.x); r.y = orig.y + (p.y - start.y); }
      else { r.w = orig.w + (p.x - start.x); r.h = orig.h + (p.y - start.y); }
      fix(); draw();
    });
    const end = () => { if (mode) { mode = null; onChange(Object.assign({}, r)); } };
    stage.addEventListener("pointerup", end);
    stage.addEventListener("pointercancel", end);
    stage.addEventListener("keydown", (e) => {
      const k = e.key;
      if (k === "Enter" || k === " ") {
        e.preventDefault();
        if (!r) { place(0.5, 0.5); say("Frame placed in the centre. Use arrow keys to move it."); }
        else stage.dispatchEvent(new CustomEvent("confirm", { bubbles: true }));
        return;
      }
      if (!k.startsWith("Arrow") || !r) return;
      e.preventDefault();
      const d = 0.02;
      const dx = k === "ArrowLeft" ? -d : k === "ArrowRight" ? d : 0;
      const dy = k === "ArrowUp" ? -d : k === "ArrowDown" ? d : 0;
      if (e.shiftKey) { r.w += dx; r.h += dy; } else { r.x += dx; r.y += dy; }
      fix(); draw(); onChange(Object.assign({}, r));
    });
    draw();
    return stage;
  }

  function chooseLayout(art, rect, onRect, side) {
    const preview = h("div", { class: "preview" });
    const showPreview = (rr) => preview.replaceChildren(rr && rr.w ? crop(art, rr, "big") : h("p", { class: "empty-crop" }, "Your detail will appear here."));
    const stage = selector(art, rect, (rr) => { onRect(rr); showPreview(rr); });
    showPreview(rect);
    return { el: h("div", { class: "stage-wrap" }, h("div", { class: "stage light" }, stage), h("div", { class: "prompt" }, side(preview))), stage: stage };
  }

  // -- Choose a detail
  function stepChoose(art, s) {
    const next = h("button", { type: "button", class: "btn primary", disabled: !s.first.w, onclick: () => go(art, "respond") }, "Use this detail →");
    const lay = chooseLayout(art, s.first, (rr) => { Object.assign(s.first, rr); next.disabled = false; persist(art.id); }, (preview) => [
      h("p", { class: "eyebrow" }, "Choose a detail"),
      h("h1", { class: "q" }, "Click or tap the spot you noticed first."),
      h("p", { class: "hint" }, "A frame appears. Drag it to move it, and pull its corner to change its size. Keyboard: Enter to place, arrows to move, Shift + arrows to resize, Enter to confirm."),
      preview, next,
      h("button", { type: "button", class: "btn quiet", onclick: () => go(art, "look") }, "← Back to looking")
    ]);
    lay.stage.addEventListener("confirm", () => { if (s.first.w) go(art, "respond"); });
    return lay.el;
  }

  // -- Respond: three questions, one after another, each skippable
  function stepRespond(art, s) {
    const f = s.first;
    const list = h("div", { class: "questions" });
    const finish = h("div", { class: "finish" });

    function field(key, label, i) {
      const ta = h("textarea", { id: "q-" + key, rows: "3", maxlength: "600", placeholder: "In your own words…" });
      ta.value = f[key] || "";
      ta.addEventListener("input", () => { f[key] = ta.value; persist(art.id); });
      const isLast = i === QUESTIONS.length - 1;
      const advance = () => { if (s.qIndex <= i) { s.qIndex = i + 1; build(); } };
      return h("div", { class: "qblock" },
        h("label", { for: "q-" + key, class: "qlabel" }, h("span", { class: "qnum" }, String(i + 1)), label),
        ta,
        s.qIndex === i ? h("div", { class: "row" },
          h("button", { type: "button", class: "btn", onclick: advance }, isLast ? "Done" : "Next question"),
          h("button", { type: "button", class: "btn quiet", onclick: () => { f[key] = ""; ta.value = ""; persist(art.id); advance(); } }, "Skip")
        ) : null);
    }
    function build() {
      list.replaceChildren(...QUESTIONS.slice(0, Math.min(s.qIndex + 1, 3)).map(([k, q], i) => field(k, q, i)));
      finish.replaceChildren();
      if (s.qIndex >= 3) finish.appendChild(finishBlock());
      const tas = list.querySelectorAll("textarea");
      if (tas.length && s.qIndex < 3) tas[tas.length - 1].focus();
    }
    function finishBlock() {
      const name = h("input", { type: "text", id: "nm", maxlength: "40", placeholder: "optional", autocomplete: "off" });
      name.value = f.name || "";
      name.addEventListener("input", () => { f.name = name.value; persist(art.id); });
      const anon = h("input", { type: "checkbox", id: "anon" });
      anon.checked = !!f.anon;
      anon.addEventListener("change", () => { f.anon = anon.checked; persist(art.id); });
      const share = h("input", { type: "checkbox", id: "share" });
      share.checked = f.share !== false;
      share.addEventListener("change", () => { f.share = share.checked; persist(art.id); });
      const status = h("p", { class: "status", role: "status" });
      const save = h("button", { type: "button", class: "btn primary" }, "Save and continue →");
      save.addEventListener("click", async () => {
        f.done = true; f.at = f.at || new Date().toISOString();
        persist(art.id); markSeen(art.id);
        {
          save.disabled = true; status.textContent = "Saving…";
          try {
            await syncShared(art.id, s, "first");
          } catch (err) {
            status.textContent = "Couldn't share it right now (" + err.message + "). It is still saved in your notebook.";
            save.disabled = false; save.textContent = "Continue anyway →";
            save.onclick = () => go(art, "reveal");
            return;
          }
        }
        go(art, "reveal");
      });
      return h("div", { class: "finish-in" },
        h("div", { class: "row field" }, h("label", { for: "nm" }, "Your name or initials"), name),
        h("div", { class: "row check" }, anon, h("label", { for: "anon" }, "Stay anonymous. Show me as \u201cA visitor\u201d in the shared inbox, even if I typed a name.")),
        h("div", { class: "row check" }, share, h("label", { for: "share" }, "Add my detail and words to the shared inbox, so other visitors can see them. You can edit or delete them later in My Notebook.")),
        save, status);
    }
    build();
    return h("div", { class: "stage-wrap respond" },
      h("div", { class: "detail-col" }, h("p", { class: "eyebrow" }, "Your detail"), crop(art, f, "big"),
        h("button", { type: "button", class: "btn quiet", onclick: () => go(art, "choose") }, "← Choose a different detail")),
      h("div", { class: "prompt" }, h("p", { class: "eyebrow" }, "Respond"),
        h("p", { class: "hint" }, "Answer as much or as little as you like. Every question can be skipped."),
        list, finish));
  }

  // -- Reveal (depends on mode)
  function myCard(art, o, phase) {
    const lines = phase === "again"
      ? [["What I notice now", o.now_notice]]
      : QUESTIONS.map(([k, q]) => [q, o[k]]);
    return h("article", { class: "obs mine" },
      crop(art, o),
      h("div", { class: "obs-text" },
        lines.filter(([, v]) => (v || "").trim()).map(([q, v]) => h("p", null, h("span", { class: "obs-q" }, q), h("span", { class: "voice" }, v))),
        lines.every(([, v]) => !(v || "").trim()) ? h("p", { class: "muted" }, "(No words, just the detail.)") : null));
  }

  function stepReveal(art, s) {
    const next = h("div", { class: "row end" },
      h("button", { type: "button", class: "btn quiet", onclick: () => go(art, "respond") }, "← Back to my answers"),
      h("button", { type: "button", class: "btn primary", onclick: () => go(art, "again") }, "Look again →"));
    let content;
    if (mode === "looking") content = revealLooking(art, s);
    else if (mode === "shared") content = revealShared(art, s);
    else content = revealLabel(art, s);
    return h("div", { class: "reveal" }, content, next);
  }

  function revealLooking(art, s) {
    return h("div", { class: "stage-wrap" },
      h("div", { class: "stage light" }, h("img", { class: "plain", src: art.image, alt: art.alt })),
      h("div", { class: "prompt" },
        h("p", { class: "eyebrow" }, "Just Looking"),
        h("h1", { class: "q" }, "Your observation"),
        myCard(art, s.first, "first"),
        h("p", { class: "hint" }, "Saved in your notebook. Other visitors' views and the label stay out of the way in this mode. Switch modes at the top right, or open the Label button, whenever you want them.")));
  }

  function markersLayer(art, rows, onPick) {
    const layer = h("div", { class: "marks" });
    rows.forEach((r, i) => {
      const dot = h("button", {
        type: "button", class: "dot" + (r.phase === "again" ? " again" : ""),
        style: { left: (r.x + r.w / 2) * 100 + "%", top: (r.y + r.h / 2) * 100 + "%" },
        "aria-label": "Show observation " + (i + 1), onclick: () => onPick(i)
      });
      layer.appendChild(dot);
    });
    return layer;
  }

  function revealShared(art, s) {
    const hl = h("div", { class: "hl", hidden: true });
    let marks = h("div", { class: "marks" });
    const pic = h("div", { class: "pic" }, h("img", { class: "plain", src: art.image, alt: art.alt }), marks, hl);
    const list = h("ol", { class: "inbox", "aria-label": "Inbox of first impressions" });
    const status = h("p", { class: "status", role: "status" }, "Loading other visitors' observations…");
    let rows = [], picked = null;

    function show(i) {
      picked = rows[i] ? rows[i].id : null;
      const r = rows[i]; if (!r) return;
      Object.assign(hl.style, { left: r.x * 100 + "%", top: r.y * 100 + "%", width: r.w * 100 + "%", height: r.h * 100 + "%" });
      hl.hidden = false;
      list.querySelectorAll(".obs").forEach((el, j) => el.classList.toggle("picked", j === i));
      pic.scrollIntoView({ block: "nearest", behavior: "smooth" });
      say("Showing where this detail sits in the whole work.");
    }
    function draw() {
      const nm = markersLayer(art, rows, (i) => { show(i); const el = list.children[i]; if (el) el.scrollIntoView({ block: "nearest", behavior: "smooth" }); });
      marks.replaceWith(nm); marks = nm;
      list.replaceChildren(...rows.map((r, i) => {
        const mine = r.id !== "me" && (r.id === s.first.sharedId || r.id === s.again.sharedId);
        const words = r.phase === "again"
          ? [["What I notice now", r.now_notice]]
          : QUESTIONS.map(([k, q]) => [q, r[k]]);
        return h("li", null, h("button", { type: "button", class: "obs" + (mine ? " mine" : "") + (r.id === picked ? " picked" : ""), onclick: () => show(i) },
          crop(art, r),
          h("span", { class: "obs-text" },
            words.filter(([, v]) => v).map(([q, v]) => h("span", { class: "obs-line" }, h("span", { class: "obs-q" }, q), h("span", { class: "voice" }, v))),
            h("span", { class: "obs-meta" }, (r.name ? r.name : "A visitor") + (mine ? " (you)" : "") + " · " + (r.phase === "again" ? "looked again" : "first look") + " · " + ago(r.created_at)))));
      }));
      status.textContent = rows.length ? rows.length + (rows.length === 1 ? " observation" : " observations") + ", newest first. Select one to see where it sits in the work."
        : "No one has shared an observation of this work yet. Yours can be the first.";
    }
    async function load() {
      try {
        rows = await Store.listShared(art.id);
        // If this visitor chose not to share, still show their own at the top, marked as private.
        if (!s.first.sharedId && s.first.done) rows = [Object.assign({ id: "me", created_at: s.first.at || new Date().toISOString(), phase: "first", name: "You (not shared, only you can see this)" }, s.first)].concat(rows);
        draw();
      } catch (err) { status.textContent = "Couldn't load the inbox right now. " + err.message; }
    }
    load();
    timers.push(setInterval(load, 20000));
    return h("div", { class: "stage-wrap shared" },
      h("div", { class: "stage light sticky" }, pic),
      h("div", { class: "prompt" },
        h("p", { class: "eyebrow" }, "Shared Eyes"),
        h("h1", { class: "q" }, "How others saw it"),
        h("p", { class: "hint" }, "An inbox of first impressions, in the order they arrived. No likes, no ranking. Dots on the work mark every detail people chose."),
        status, list));
  }

  function revealLabel(art) {
    const pop = h("div", { class: "hot-pop", hidden: true, role: "status" });
    const pic = h("div", { class: "pic" }, h("img", { class: "plain", src: art.image, alt: art.alt }));
    const items = h("ol", { class: "hot-list" });
    art.hotspots.forEach((hs, i) => {
      const pick = () => {
        pic.querySelectorAll(".hot").forEach((b, j) => b.classList.toggle("on", j === i));
        items.querySelectorAll("li").forEach((li, j) => li.classList.toggle("on", j === i));
        pop.replaceChildren(h("strong", null, (i + 1) + ". " + hs.title), h("span", null, hs.text));
        pop.hidden = false;
      };
      pic.appendChild(h("button", { type: "button", class: "hot", style: { left: hs.x * 100 + "%", top: hs.y * 100 + "%" }, "aria-label": "Detail " + (i + 1) + ": " + hs.title, onclick: pick }, String(i + 1)));
      items.appendChild(h("li", null, h("button", { type: "button", class: "hot-item", onclick: pick }, h("span", { class: "hot-n" }, String(i + 1)), h("span", null, h("strong", null, hs.title), h("span", null, hs.text)))));
    });
    return h("div", { class: "stage-wrap label-mode" },
      h("div", { class: "stage light sticky" }, pic, pop),
      h("div", { class: "prompt" },
        h("p", { class: "eyebrow" }, "The Label"),
        h("div", { class: "wall-label" }, tombstone(art), h("div", { class: "label-text" }, art.label.map((p) => h("p", null, p)))),
        h("h2", { class: "small-head" }, "Context"),
        h("div", { class: "context-text" }, art.context.map((p) => h("p", null, p))),
        h("h2", { class: "small-head" }, "Details to look for"),
        items,
        sourcesList(art)));
  }

  // -- Look again
  function stepAgain(art, s) {
    const a = s.again;
    const ta = h("textarea", { id: "now", rows: "4", maxlength: "600", placeholder: "In your own words…" });
    ta.value = a.now_notice || "";
    ta.addEventListener("input", () => { a.now_notice = ta.value; persist(art.id); });
    const share = h("input", { type: "checkbox", id: "share2" });
    share.checked = a.share !== false;
    share.addEventListener("change", () => { a.share = share.checked; persist(art.id); });
    const status = h("p", { class: "status", role: "status" });
    const save = h("button", { type: "button", class: "btn primary" }, "Save and compare →");
    save.addEventListener("click", async () => {
      a.done = true; a.at = a.at || new Date().toISOString(); persist(art.id); markSeen(art.id);
      save.disabled = true; status.textContent = "Saving…";
      try { await syncShared(art.id, s, "again"); }
      catch (err) { status.textContent = "Couldn't share it right now. It is saved in your notebook."; }
      go(art, "compare");
    });
    const lay = chooseLayout(art, a, (rr) => { Object.assign(a, rr); persist(art.id); }, (preview) => [
      h("p", { class: "eyebrow" }, "Look again"),
      h("h1", { class: "q" }, "What do you notice now?"),
      h("p", { class: "hint" }, "Choose another detail, or the same one again, and say what you see now."),
      preview,
      h("label", { for: "now", class: "qlabel" }, "What do you notice now?"), ta,
      h("div", { class: "row check" }, share, h("label", { for: "share2" }, "Add this to the shared inbox too.")),
      save, status,
      h("button", { type: "button", class: "btn quiet", onclick: () => go(art, "reveal") }, "← Back to the reveal")
    ]);
    return lay.el;
  }

  // -- Compare: before and after, side by side
  function stepCompare(art, s) {
    const f = s.first, a = s.again;
    const pic = h("div", { class: "pic" }, h("img", { class: "plain", src: art.image, alt: art.alt }));
    if (f.w) pic.appendChild(h("div", { class: "hl first", style: { left: f.x * 100 + "%", top: f.y * 100 + "%", width: f.w * 100 + "%", height: f.h * 100 + "%" } }, h("span", null, "1")));
    if (a.w) pic.appendChild(h("div", { class: "hl again", style: { left: a.x * 100 + "%", top: a.y * 100 + "%", width: a.w * 100 + "%", height: a.h * 100 + "%" } }, h("span", null, "2")));
    return h("div", { class: "compare" },
      h("header", { class: "page-head center" },
        h("p", { class: "eyebrow" }, "Before and after the label"),
        h("h1", null, "Two ways you looked at ", h("em", null, art.title)),
        h("p", { class: "lede" }, art.artist + ", " + art.date)),
      h("div", { class: "pair" },
        h("div", { class: "half" }, h("p", { class: "eyebrow" }, "1 · First look"), f.w ? myCard(art, f, "first") : h("p", { class: "muted" }, "No first detail.")),
        h("div", { class: "half" }, h("p", { class: "eyebrow" }, "2 · Now"), a.w || a.now_notice ? (a.w ? myCard(art, a, "again") : h("p", { class: "voice" }, a.now_notice)) : h("p", { class: "muted" }, "You skipped looking again. That's fine too."))),
      h("div", { class: "stage light center-pic" }, pic),
      h("div", { class: "row center" },
        h("a", { class: "btn primary", href: "#/gallery" }, "Back to the gallery"),
        h("a", { class: "btn", href: "#/notebook" }, "Open my notebook"),
        h("button", { type: "button", class: "btn quiet", onclick: () => go(art, "again") }, "← Back to looking again"),
        h("button", { type: "button", class: "btn quiet", onclick: () => go(art, "reveal") }, "See the reveal again")));
  }

  // ---------- 5. notebook ----------
  function viewNotebook() {
    const all = Store.notebook.all();
    const ids = ART.map((a) => a.id).filter((id) => all[id] && (all[id].first && all[id].first.w));
    return h("section", { class: "notebook" },
      h("header", { class: "page-head" },
        h("p", { class: "eyebrow" }, "My Notebook"),
        h("h1", null, "An archive of looking"),
        h("p", { class: "lede" }, "Every detail you chose and every word you wrote, kept in this browser.")),
      ids.length ? h("ol", { class: "nb-list" }, ids.map((id) => nbEntry(id))
      ) : h("div", { class: "empty" }, h("p", null, "Your notebook is empty for now."), h("a", { class: "btn primary", href: "#/gallery" }, "Go to the gallery")),
      ids.length < ART.length && ids.length ? h("p", { class: "center" }, h("a", { class: "btn", href: "#/gallery" }, "Keep looking: " + (ART.length - ids.length) + " works left")) : null);
  }

  // One work in the notebook: read, edit or delete.
  function nbEntry(id) {
    const art = byId(id);
    const st = W(id);
    const li = h("li", { class: "nb-entry" });
    const status = h("p", { class: "status", role: "status" });
    const isShared = () => !!(st.first.sharedId || st.again.sharedId);
    const locked = () => (st.first.sharedId && !st.first.editKey) || (st.again.sharedId && !st.again.editKey);

    function head(actions) {
      return h("div", { class: "nb-head" },
        h("img", { src: art.image, alt: "" }),
        h("div", null, h("h2", null, h("em", null, art.title)), h("p", { class: "muted" }, art.artist + ", " + art.date),
          h("div", { class: "row nb-actions" }, actions)));
    }
    function readView() {
      const e = st;
      const sharedNote = isShared()
        ? h("p", { class: "muted nb-note" }, "Shared in the inbox" + (st.first.anon ? ", anonymously" : st.first.name ? " as \u201c" + st.first.name + "\u201d" : ", anonymously") + ".")
        : null;
      li.replaceChildren(
        head([
          h("a", { href: "#/a/" + id, class: "btn quiet" }, "Return to this work →"),
          h("button", { type: "button", class: "btn quiet", onclick: editView }, "Edit"),
          h("button", { type: "button", class: "btn quiet danger", onclick: remove }, "Delete")]),
        sharedNote,
        h("div", { class: "pair" },
          h("div", { class: "half" }, h("p", { class: "eyebrow" }, "First look"), myCard(art, e.first, "first")),
          e.again && (e.again.w || e.again.now_notice) ? h("div", { class: "half" }, h("p", { class: "eyebrow" }, "Looking again"), e.again.w ? myCard(art, e.again, "again") : h("p", { class: "voice" }, e.again.now_notice)) : null),
        status);
    }
    function editView() {
      const draft = { first: Object.assign({}, st.first), again: Object.assign({}, st.again) };
      const area = (o, k, label) => {
        const ta = h("textarea", { id: "nb-" + id + "-" + k, rows: "3", maxlength: "600", placeholder: "In your own words…" });
        ta.value = o[k] || "";
        ta.addEventListener("input", () => (o[k] = ta.value));
        return h("div", { class: "qblock" }, h("label", { for: ta.id, class: "qlabel" }, label), ta);
      };
      const name = h("input", { type: "text", id: "nb-" + id + "-nm", maxlength: "40", placeholder: "optional", autocomplete: "off" });
      name.value = draft.first.name || "";
      name.addEventListener("input", () => (draft.first.name = name.value));
      const anon = h("input", { type: "checkbox", id: "nb-" + id + "-anon" });
      anon.checked = !!draft.first.anon;
      anon.addEventListener("change", () => (draft.first.anon = anon.checked));
      const share = h("input", { type: "checkbox", id: "nb-" + id + "-share" });
      share.checked = isShared() || draft.first.share !== false && !draft.first.done;
      const hasAgain = !!(st.again.w || st.again.now_notice);
      const saveBtn = h("button", { type: "button", class: "btn primary" }, "Save changes");
      saveBtn.addEventListener("click", async () => {
        saveBtn.disabled = true; status.textContent = "Saving…";
        Object.assign(st.first, draft.first, { share: share.checked });
        Object.assign(st.again, draft.again, { share: share.checked });
        persist(id);
        let msg = "Saved in your notebook.";
        try {
          const r1 = await syncShared(id, st, "first");
          const r2 = hasAgain ? await syncShared(id, st, "again") : "none";
          const rs = [r1, r2];
          if (rs.includes("locked")) msg = "Saved in your notebook. The copy in the shared inbox was shared before editing was possible, so it stays as it was.";
          else if (rs.includes("removed") && !isShared()) msg = "Saved, and removed from the shared inbox.";
          else if (rs.includes("updated") || rs.includes("shared")) msg = "Saved, and updated in the shared inbox.";
        } catch (err) {
          msg = "Saved in your notebook, but the shared inbox couldn't be updated right now " + err.message + ".";
        }
        readView(); status.textContent = msg;
      });
      li.replaceChildren(
        head([h("span", { class: "eyebrow" }, "Editing")]),
        h("div", { class: "nb-edit" },
          h("div", { class: "nb-edit-detail" }, crop(art, st.first, "big"),
            h("p", { class: "hint" }, "To choose a different detail, return to this work and use the steps at the top.")),
          h("div", null,
            h("p", { class: "eyebrow" }, "First look"),
            QUESTIONS.map(([k, q]) => area(draft.first, k, q)),
            hasAgain ? [h("p", { class: "eyebrow" }, "Looking again"), area(draft.again, "now_notice", "What do you notice now?")] : null,
            h("div", { class: "row field" }, h("label", { for: name.id }, "Your name or initials"), name),
            h("div", { class: "row check" }, anon, h("label", { for: anon.id }, "Stay anonymous in the shared inbox.")),
            h("div", { class: "row check" }, share, h("label", { for: share.id }, "Keep this in the shared inbox. Untick to remove it from there.")),
            h("div", { class: "row" }, saveBtn,
              h("button", { type: "button", class: "btn quiet", onclick: () => { readView(); } }, "Cancel")),
            status)));
      li.querySelector("textarea").focus();
    }
    async function remove() {
      const q = isShared()
        ? "Delete everything you wrote about this work? It will also be removed from the shared inbox. This can't be undone."
        : "Delete everything you wrote about this work? This can't be undone.";
      if (!window.confirm(q)) return;
      let note = "";
      for (const o of [st.first, st.again]) {
        if (!o.sharedId) continue;
        if (!o.editKey) { note = " One shared copy was shared before deleting was possible, so it stays in the inbox."; continue; }
        try { await Store.deleteShared(o.sharedId, o.editKey); }
        catch (err) { note = " The shared inbox couldn't be reached, so a shared copy may still be there."; }
      }
      Store.notebook.clear(id);
      delete work[id];
      const p = Store.prefs.get();
      Store.prefs.set({ seen: p.seen.filter((x) => x !== id) });
      render();
      say("Deleted." + note);
      if (note) window.alert("Deleted from your notebook." + note);
    }
    readView();
    return li;
  }

  // ---------- 6. about ----------
  function viewAbout() {
    const ref = (name, url, what) => h("li", null, h("a", { href: url, target: "_blank", rel: "noopener" }, name), " · " + what);
    return h("section", { class: "about" },
      h("header", { class: "page-head" },
        h("p", { class: "eyebrow" }, "About"),
        h("h1", null, "Where care goes"),
        h("p", { class: "lede" }, "Before the Label is a final project for The Internet of Care, by Cecilia Yuan.")),
      h("div", { class: "cols" },
        h("div", null,
          h("p", null, "The internet asks for our attention constantly, and often spends it on what can be counted. This project asks for a slower kind of attention: to one artwork at a time, and to what ordinary viewers notice in it."),
          h("p", null, "It is made for college students who are curious about art but feel they need expert knowledge before they can say anything. Here, the first step is personal: choose the detail that caught your eye and put it into your own words. Museum knowledge is still here, and the label is always one click away, but your own looking comes first."),
          h("h2", { class: "small-head" }, "How care is built in"),
          h("ul", { class: "plain-list" },
            h("li", null, "No timer and no score. Every question can be skipped."),
            h("li", null, "No likes and no ranking. The shared inbox lists observations in the order they arrived."),
            h("li", null, "A detail is never cut off from its context. Selecting an observation shows where it sits in the whole work."),
            h("li", null, "Visitor voices and museum information are set differently, so one is never mistaken for the other."),
            h("li", null, "You choose what to share. Your notebook stays in your own browser."))),
        h("div", null,
          h("h2", { class: "small-head" }, "What is stored"),
          h("p", null, "If you choose to share, the site stores the position of your detail, your answers, the time, and a name only if you type one. There are no accounts. Observations can be hidden by the site's author if they are inappropriate. Your notebook, mode and progress stay in this browser only. You can edit or delete anything you wrote, including what you shared, from My Notebook, and you can choose to stay anonymous."),
          h("h2", { class: "small-head" }, "References"),
          h("ul", { class: "plain-list" },
            ref("Visual Thinking Strategies", "https://vtshome.org/", "open questions, and \"What do you see that makes you say that?\""),
            ref("Google Arts & Culture", "https://artsandculture.google.com/story/hAXhy-4s3wl8KA?hl=en", "zooming into the details of artworks"),
            ref("Cursor Park, Christopher Shank", "https://cursors.place/", "shared presence at a slower pace")),
          h("h2", { class: "small-head" }, "Sound"),
          h("p", null, "The background piano and the soft click sounds are generated live in your browser for this site, so no recordings are used. Music stays off until you turn it on, top right."))),
      h("h2", { class: "small-head" }, "The works"),
      h("ol", { class: "credits" }, ART.map((a) => h("li", null,
        h("p", null, h("strong", null, a.artist), ", ", h("em", null, a.title), ", " + a.date + ". " + a.medium + ". " + a.collection + ". " + a.credit + "."),
        h("p", { class: "muted" }, a.rights + " ", a.sources.map((s, i) => [i ? " · " : "", h("a", { href: s.url, target: "_blank", rel: "noopener" }, s.label)]))))),
      h("p", { class: "muted" }, "Labels, context and details were drafted for this site from the museums' published pages linked above. No museum affiliation or partnership is claimed. Images are used for non-commercial educational purposes."));
  }

  // ---------- start ----------
  if (!Store.shared) document.getElementById("demo").hidden = false;
  route();
})();
