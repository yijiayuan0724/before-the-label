/*
  Sound: soft click sounds and calm background piano.
  Everything is synthesized in the browser with the Web Audio API,
  so there are no audio files and no licensing to worry about.
  Music is off until the visitor turns it on (browsers block autoplay);
  click sounds are on by default and can be turned off. Both choices are
  remembered in this browser.
*/
(function () {
  const KEY = "btl-sound";
  const saved = JSON.parse(localStorage.getItem(KEY) || "{}");
  const state = { music: false, clicks: saved.clicks !== false };
  // Music always starts off; we only remember that the visitor liked it.
  const wantedMusic = saved.music === true;

  let ctx = null, master = null, musicBus = null, clickBus = null, reverb = null;
  let timer = null, step = 0, nextTime = 0;

  function save() { localStorage.setItem(KEY, JSON.stringify({ music: state.music, clicks: state.clicks })); }

  function impulse(seconds, decay) {
    const rate = ctx.sampleRate, len = Math.floor(rate * seconds);
    const buf = ctx.createBuffer(2, len, rate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }

  function ensure() {
    if (ctx) { if (ctx.state === "suspended") ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
    reverb = ctx.createConvolver(); reverb.buffer = impulse(3.2, 2.6);
    const wet = ctx.createGain(); wet.gain.value = 0.45;
    reverb.connect(wet); wet.connect(master);
    musicBus = ctx.createGain(); musicBus.gain.value = 0;
    const tone = ctx.createBiquadFilter(); tone.type = "lowpass"; tone.frequency.value = 2600;
    musicBus.connect(tone); tone.connect(master); tone.connect(reverb);
    clickBus = ctx.createGain(); clickBus.gain.value = 0.22; clickBus.connect(master);
    return true;
  }

  const hz = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

  // A soft, felt-piano-like note: a few sine partials with a gentle attack and long decay.
  function note(midi, t, vel, len) {
    const f = hz(midi);
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(vel, t + 0.012);
    out.gain.exponentialRampToValueAtTime(vel * 0.35, t + 0.5);
    out.gain.exponentialRampToValueAtTime(0.0001, t + len);
    out.connect(musicBus);
    [[1, 1], [2, 0.32], [3, 0.12], [4, 0.05]].forEach(([mult, amp]) => {
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.value = f * mult;
      o.detune.value = (Math.random() - 0.5) * 4;
      const g = ctx.createGain(); g.gain.value = amp;
      o.connect(g); g.connect(out);
      o.start(t); o.stop(t + len + 0.05);
    });
  }

  // Slow jazz-tinged progression (bass note + voicing), one chord every two bars.
  const CHORDS = [
    { bass: 41, v: [57, 60, 64, 67] },   // Fmaj9
    { bass: 40, v: [55, 59, 62, 66] },   // Em7(9)
    { bass: 38, v: [53, 57, 60, 64] },   // Dm9
    { bass: 43, v: [53, 57, 60, 65] },   // G9sus
    { bass: 36, v: [52, 55, 59, 62] },   // Cmaj9
    { bass: 45, v: [55, 60, 64, 67] },   // Am9
    { bass: 38, v: [53, 57, 60, 64] },   // Dm9
    { bass: 43, v: [53, 59, 62, 65] }    // G7
  ];
  const BEAT = 0.75;          // seconds per beat (80 bpm)
  const BEATS_PER_CHORD = 8;

  function scheduleBeat(t) {
    const chord = CHORDS[Math.floor(step / BEATS_PER_CHORD) % CHORDS.length];
    const beat = step % BEATS_PER_CHORD;
    const human = () => (Math.random() - 0.5) * 0.04;
    if (beat === 0) {
      note(chord.bass, t, 0.16, 6);
      chord.v.forEach((m, i) => note(m, t + 0.03 * i + human(), 0.06, 5));
    } else if (beat === 4) {
      note(chord.bass + 12, t + human(), 0.07, 3.5);
    }
    // Sparse melody: a few notes from the chord an octave up, not on every beat.
    if (beat % 2 === 1 && Math.random() < 0.55) {
      const m = chord.v[Math.floor(Math.random() * chord.v.length)] + 12;
      note(m, t + human(), 0.05 + Math.random() * 0.03, 3);
    }
    step++;
  }

  function tick() {
    while (nextTime < ctx.currentTime + 0.4) { scheduleBeat(nextTime); nextTime += BEAT; }
  }

  function startMusic() {
    if (!ensure()) return;
    state.music = true; save(); render();
    musicBus.gain.cancelScheduledValues(ctx.currentTime);
    musicBus.gain.setTargetAtTime(0.55, ctx.currentTime, 1.2);
    if (!timer) { nextTime = ctx.currentTime + 0.1; timer = setInterval(tick, 100); tick(); }
  }

  function stopMusic() {
    state.music = false; save(); render();
    if (!ctx) return;
    musicBus.gain.cancelScheduledValues(ctx.currentTime);
    musicBus.gain.setTargetAtTime(0, ctx.currentTime, 0.4);
    clearInterval(timer); timer = null;
  }

  // A quiet wooden "tok".
  function click(kind) {
    if (!state.clicks || !ensure()) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator(), g = ctx.createGain();
    const f = kind === "soft" ? 660 : 990;
    o.type = "sine";
    o.frequency.setValueAtTime(f * 1.6, t);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.03);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    o.connect(g); g.connect(clickBus);
    o.start(t); o.stop(t + 0.14);
  }

  // ----- controls in the header -----
  let musicBtn, clickBtn;
  function render() {
    if (!musicBtn) return;
    musicBtn.setAttribute("aria-pressed", String(state.music));
    musicBtn.querySelector("span").textContent = state.music ? "Music on" : "Music off";
    clickBtn.setAttribute("aria-pressed", String(state.clicks));
    clickBtn.querySelector("span").textContent = state.clicks ? "Clicks on" : "Clicks off";
  }

  function mount() {
    const top = document.querySelector(".top");
    if (!top) return;
    const box = document.createElement("div");
    box.className = "sound";
    box.setAttribute("role", "group");
    box.setAttribute("aria-label", "Sound");
    box.innerHTML =
      '<button type="button" class="sound-btn" data-sound="music" aria-pressed="false" title="Calm piano in the background"><i aria-hidden="true">♪</i><span>Music off</span></button>' +
      '<button type="button" class="sound-btn" data-sound="clicks" aria-pressed="true" title="Soft sounds when you click"><i aria-hidden="true">•</i><span>Clicks on</span></button>';
    top.appendChild(box);
    musicBtn = box.querySelector('[data-sound="music"]');
    clickBtn = box.querySelector('[data-sound="clicks"]');
    musicBtn.addEventListener("click", () => (state.music ? stopMusic() : startMusic()));
    clickBtn.addEventListener("click", () => { state.clicks = !state.clicks; save(); render(); if (state.clicks) click(); });
    render();
    if (wantedMusic) musicBtn.classList.add("sound-hint");
  }

  // Soft click on any button, link or choice (but not the sound buttons themselves).
  document.addEventListener("click", (e) => {
    const el = e.target.closest("button, a, [role=radio], [role=button], input[type=checkbox], input[type=radio]");
    if (!el || el.closest(".sound")) return;
    click(el.matches("a") ? "soft" : "normal");
  }, true);

  // Pause the music while the tab is hidden.
  document.addEventListener("visibilitychange", () => {
    if (!ctx || !state.music) return;
    if (document.hidden) ctx.suspend(); else ctx.resume();
  });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount); else mount();
})();
