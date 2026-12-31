/* Prototype Lab, viewer side. Loaded by index.html, configured by brief.js: LAB({ title, task, sizes, versions }) */
window.LAB = (brief) => {
  "use strict";
  const LANG = (brief.lang || navigator.language || "en").toLowerCase().startsWith("es") ? "es" : "en";
  const T = {
    en: { all: "Side by side", play: "Play the task", again: "Restart", slow: "Slow", together: "Same input", note: "Pin a note", choose: "Choose", chosen: "Chosen", none: "None of these", send: "Send", sent: "Sent", copied: "Copied. Paste it in the chat", copy: "Copy", more: "Anything else?", say: "What about it?", actions: (n) => (n === 1 ? "1 action" : `${n} actions`), notes: (n) => (n === 1 ? "1 note" : `${n} notes`), start: "Start", size: "Size", moment: "Moment", remove: "Remove", gone: "Could not send. Copy it instead" },
    es: { all: "Lado a lado", play: "Hacer la tarea", again: "Reiniciar", slow: "Lento", together: "Mismo control", note: "Dejar una nota", choose: "Elegir", chosen: "Elegida", none: "Ninguna", send: "Enviar", sent: "Enviado", copied: "Copiado. Pegalo en el chat", copy: "Copiar", more: "¿Algo más?", say: "¿Qué pasa acá?", actions: (n) => (n === 1 ? "1 acción" : `${n} acciones`), notes: (n) => (n === 1 ? "1 nota" : `${n} notas`), start: "Inicio", size: "Tamaño", moment: "Momento", remove: "Quitar", gone: "No se pudo enviar. Copialo" },
  }[LANG];
  document.documentElement.lang = LANG;
  document.title = brief.title;

  const make = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const button = (cls, text, run) => { const b = make("button", cls, text); b.type = "button"; b.onclick = run; return b; };
  const sizes = Object.entries(brief.sizes || { Desktop: [1280, 800] });
  const key = "prototype-lab:" + location.pathname + ":" + brief.title;
  const saved = (() => { try { return JSON.parse(localStorage.getItem(key)) || {}; } catch { return {}; } })();
  const state = { view: "all", size: sizes[0][0], moment: null, pick: saved.pick ?? null, notes: saved.notes || [], more: saved.more || "", picking: false, slow: false, together: false };
  const keep = () => { try { localStorage.setItem(key, JSON.stringify({ pick: state.pick, notes: state.notes, more: state.more })); } catch { /* sandboxed page: keep it in memory */ } };
  const letter = (i) => String.fromCharCode(65 + i);

  /* Versions. Frames never move in the document, or they would reload. */
  const top = make("header", "top"), stage = make("main", "stage"), foot = make("footer", "foot");
  const versions = brief.versions.map((v, i) => {
    const box = make("section", "version"), head = make("div", "head"), frame = make("iframe", "frame"), pins = make("div", "pins"), screen = make("div", "screen");
    const name = button("name", "", () => show(state.view === v.id ? "all" : v.id));
    name.append(make("b", "", letter(i)), make("span", "", v.name), make("i", "grow"));
    const bet = make("p", "bet", v.bet || ""), count = make("span", "count"), choose = button("choose", T.choose, () => { state.pick = state.pick === v.id ? null : v.id; keep(); draw(); });
    choose.setAttribute("aria-label", `${T.choose} ${letter(i)}. ${v.name}`);
    head.append(name, count, choose, bet); frame.title = v.name; screen.onclick = () => box.classList.contains("mini") && show(v.id); screen.append(frame, pins); box.append(screen, head); stage.append(box);
    return { ...v, i, letter: letter(i), box, head, frame, pins, screen, label: name, count, choose, moments: [], ready: false, measured: null };
  });
  const load = (v) => { v.ready = false; v.measured = null; v.count.textContent = ""; if (window.LAB_FILES) v.frame.srcdoc = window.LAB_FILES[v.id]; else v.frame.src = `${v.id}/index.html`; };
  const tell = (v, type, data) => v.frame.contentWindow?.postMessage({ lab: 1, type, ...data }, "*");
  const tellAll = (type, data) => versions.forEach((v) => tell(v, type, data));

  /* A played task needs the focus. Give it back when it ends, and stop it when a note starts. */
  let back = null, left = new Set();
  function giveBack() { left.clear(); if (document.activeElement?.tagName === "IFRAME") back?.focus({ preventScroll: true }); }

  /* Top bar */
  const title = make("h1", "", brief.title), ask = make("p", "ask", brief.task || "");
  const momentRow = make("div", "moments"), tools = make("div", "tools");
  momentRow.setAttribute("role", "group"); momentRow.setAttribute("aria-label", T.moment);
  const allButton = button("tool", T.all, () => show("all")), playButton = button("tool", T.play, () => { back = document.activeElement; left = new Set(versions.filter((v) => v.task)); tellAll("play"); }), againButton = button("tool", T.again, () => versions.forEach(load));
  const slowButton = button("tool", T.slow, () => { state.slow = !state.slow; tellAll("rate", { value: state.slow ? 0.25 : 1 }); draw(); });
  const togetherButton = button("tool", T.together, () => { state.together = !state.together; tellAll("copy", { on: state.together }); draw(); });
  const noteButton = button("tool", T.note, () => pickMode(!state.picking));
  const sizeRow = make("span", "sizes");
  sizeRow.setAttribute("role", "group"); sizeRow.setAttribute("aria-label", T.size);
  if (sizes.length > 1) for (const [name] of sizes) sizeRow.append(Object.assign(button("tool", name, () => { state.size = name; draw(); }), { value: name }));
  tools.append(sizeRow, allButton, playButton, slowButton, togetherButton, againButton, noteButton);
  const words = make("div", "words"); words.append(title, ask); top.append(words, momentRow, tools);

  /* Foot: the choice */
  const sum = make("p", "sum"), more = make("input", "more"), none = button("tool", T.none, () => { state.pick = state.pick === "none" ? null : "none"; keep(); draw(); }), sendButton = button("send", T.send, send);
  more.placeholder = T.more; more.setAttribute("aria-label", T.more); more.value = state.more;
  more.oninput = () => { state.more = more.value; keep(); draw(); };
  sum.setAttribute("aria-live", "polite"); foot.append(sum, more, none, sendButton);
  document.body.append(top, stage, foot);

  /* Place every version with a transform, so a change of view travels and can be interrupted */
  function place() {
    const [w, h] = Object.fromEntries(sizes)[state.size], W = stage.clientWidth, narrow = W < 720, gap = narrow ? 20 : 28;
    const HEAD = Math.max(...versions.map((v) => v.head.offsetHeight), 56) + 12;
    const H = Math.max(stage.parentElement.clientHeight - top.offsetHeight - foot.offsetHeight, 260), n = versions.length;
    const one = versions.find((v) => v.id === state.view);
    let boxes, tall = 0;
    if (!one) {
      let best = { score: 0 };
      for (let cols = 1; cols <= (narrow ? 1 : n); cols++) {
        const rows = Math.ceil(n / cols), scale = Math.min((W - gap * (cols + 1)) / cols / w, narrow ? 9 : (H - gap - rows * (HEAD + gap / 2)) / rows / h, 1), score = cols * rows === n ? scale : scale * 0.85;
        if (score > best.score) best = { score, scale, cols, rows };
      }
      const { scale, cols, rows } = best, left = (W - cols * w * scale - (cols - 1) * gap) / 2, up = narrow ? 8 : Math.max(8, (H - rows * (h * scale + HEAD) - (rows - 1) * gap) / 2);
      boxes = versions.map((_, i) => ({ x: left + (i % cols) * (w * scale + gap), y: up + Math.floor(i / cols) * (h * scale + HEAD + gap), scale }));
      tall = narrow ? up + rows * (h * scale + HEAD + gap) : 0;
    } else {
      const rail = narrow ? 0 : Math.min(200, W * 0.14), scale = Math.min((W - rail - gap * (rail ? 3 : 2)) / w, narrow ? 9 : (H - HEAD - 16) / h, 1);
      const small = rail / w, x = rail ? (W - rail - gap - w * scale) / 2 : (W - w * scale) / 2; let row = 0;
      boxes = versions.map((v) => (v === one ? { x: Math.max(gap, x), y: 8, scale } : { x: W - rail - gap, y: 8 + row++ * (h * small + 52), scale: small || 0.01, mini: true, hide: !rail }));
      tall = narrow ? h * scale + HEAD + gap : 0;
    }
    stage.style.height = tall ? `${tall}px` : `${H}px`;
    versions.forEach((v, i) => {
      const b = boxes[i];
      v.box.style.transform = `translate(${b.x}px,${b.y}px)`;
      v.box.style.width = `${w * b.scale}px`;
      v.screen.style.cssText = `width:${w}px;height:${h}px;transform:scale(${b.scale});--flat:${1 / b.scale}`;
      v.head.style.transform = `translateY(${h * b.scale + 10}px)`;
      v.box.classList.toggle("mini", !!b.mini); v.box.classList.toggle("hide", !!b.hide);
      v.frame.inert = !!b.mini; v.frame.tabIndex = b.mini ? -1 : 0;
    });
  }
  function show(view) { state.view = view; if (!window.LAB_FILES) history.replaceState(null, "", view === "all" ? location.pathname + location.search : "#" + view); draw(); }

  /* Notes */
  let writing = null;
  function pickMode(on) { state.picking = on; if (left.size) { tellAll("stop"); giveBack(); } tellAll("pick", { on }); draw(); }
  function drawPins(v) {
    v.pins.replaceChildren(...state.notes.filter((n) => n.version === v.id && n.moment === state.moment).map((n) => {
      const pin = button("pin", String(state.notes.indexOf(n) + 1), () => write(n)); pin.style.left = n.x * 100 + "%"; pin.style.top = n.y * 100 + "%"; pin.title = n.text; pin.setAttribute("aria-label", `${n.on}: ${n.text}`); return pin;
    }));
  }
  function write(note) {
    writing?.remove();
    const v = versions.find((x) => x.id === note.version), r = v.screen.getBoundingClientRect(), form = make("form", "write"), field = make("textarea"), back = document.activeElement;
    field.value = note.text || ""; field.rows = 2; field.placeholder = T.say; field.setAttribute("aria-label", `${T.say} ${note.on}`);
    const close = () => { form.remove(); writing = null; keep(); draw(); back?.focus?.(); };
    const save = () => { note.text = field.value.trim(); if (!note.text) state.notes = state.notes.filter((n) => n !== note); else if (!state.notes.includes(note)) state.notes.push(note); close(); };
    form.onsubmit = (e) => { e.preventDefault(); save(); };
    field.onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); save(); } if (e.key === "Escape") { e.stopPropagation(); close(); } };
    form.append(field); if (state.notes.includes(note)) form.append(button("tool", T.remove, () => { field.value = ""; save(); })); form.append(Object.assign(make("button", "tool strong", "OK"), { type: "submit" }));
    form.style.left = Math.min(Math.max(12, r.left + note.x * r.width), innerWidth - 292) + "px"; form.style.top = Math.min(r.top + note.y * r.height + 16, innerHeight - 130) + "px";
    document.body.append(form); writing = form; field.focus();
  }

  /* The answer */
  function answer() {
    const pick = versions.find((v) => v.id === state.pick), line = (n) => `- ${n.on}${n.moment ? ` (in "${n.moment}")` : ""}: ${n.text}  [${n.path}]`;
    const out = [`Prototype Lab: ${brief.title}`, `Choice: ${pick ? `${pick.letter}. ${pick.name} (${pick.id})` : state.pick === "none" ? "none of these" : "not yet"}`];
    for (const v of [...versions].sort((a, b) => (b === pick) - (a === pick))) { const own = state.notes.filter((n) => n.version === v.id); if (own.length) out.push("", v === pick ? `Change in ${v.letter}. ${v.name}:` : `${pick ? "Bring from" : "About"} ${v.letter}. ${v.name}:`, ...own.map(line)); }
    if (state.more.trim()) out.push("", `Also: ${state.more.trim()}`);
    const measured = versions.filter((v) => v.measured); if (measured.length) out.push("", `Actions to finish the task: ${measured.map((v) => `${v.letter} ${v.measured}`).join(", ")}`);
    return out.join("\n");
  }
  async function send() {
    const text = answer(); let said = T.copied;
    if (window.LAB_SEND) { try { const r = await fetch("/choice", { method: "POST", body: text }); if (!r.ok) throw 0; said = T.sent; } catch { said = T.gone; } }
    else { try { await navigator.clipboard.writeText(text); } catch { const t = make("textarea"); t.value = text; document.body.append(t); t.select(); document.execCommand("copy"); t.remove(); } }
    sendButton.textContent = said; setTimeout(() => (sendButton.textContent = window.LAB_SEND ? T.send : T.copy), 2600);
    dispatchEvent(new CustomEvent("lab-choice", { detail: { text, pick: state.pick } }));
  }
  if (!window.LAB_SEND) sendButton.textContent = T.copy;

  function draw() {
    const names = [...new Set(versions.flatMap((v) => v.moments))];
    if (momentRow.dataset.names !== names.join("|")) {
      momentRow.dataset.names = names.join("|");
      momentRow.replaceChildren(...names.map((name) => Object.assign(button("moment", name, () => { state.moment = name; tellAll("moment", { name }); versions.forEach((v) => { v.measured = null; v.count.textContent = ""; }); draw(); }), { value: name })));
    }
    for (const b of momentRow.children) b.setAttribute("aria-pressed", b.value === state.moment);
    for (const b of sizeRow.children) b.setAttribute("aria-pressed", b.value === state.size);
    playButton.hidden = !versions.some((v) => v.task); togetherButton.hidden = versions.filter((v) => v.loop).length < 2; allButton.hidden = state.view === "all";
    slowButton.setAttribute("aria-pressed", state.slow); togetherButton.setAttribute("aria-pressed", state.together); noteButton.setAttribute("aria-pressed", state.picking);
    for (const v of versions) {
      const on = state.pick === v.id; v.box.classList.toggle("on", on); v.box.classList.toggle("big", state.view === v.id); v.choose.textContent = on ? T.chosen : T.choose; v.choose.setAttribute("aria-pressed", on);
      v.label.setAttribute("aria-expanded", state.view === v.id); drawPins(v);
    }
    const pick = versions.find((v) => v.id === state.pick), any = pick || state.pick === "none" || state.notes.length || state.more.trim();
    none.setAttribute("aria-pressed", state.pick === "none");
    sum.textContent = [pick ? `${pick.letter}. ${pick.name}` : state.pick === "none" ? T.none : "", state.notes.length ? T.notes(state.notes.length) : ""].filter(Boolean).join(" · ");
    sendButton.disabled = !any; place();
  }

  addEventListener("message", (e) => {
    const m = e.data, v = m?.lab === 1 && versions.find((x) => x.frame.contentWindow === e.source); if (!v) return;
    if (m.type === "ready") { Object.assign(v, { ready: true, moments: m.moments, task: m.task, loop: m.loop }); state.moment ??= m.moments[0] ?? null; if (state.slow) tell(v, "rate", { value: 0.25 }); tell(v, "copy", { on: state.together }); if (state.moment && !checking) tell(v, "moment", { name: state.moment }); draw(); }
    if (m.type === "done") { v.measured = m.actions; v.count.textContent = T.actions(m.actions); }
    if (m.type === "count" && !m.actions) { v.measured = null; v.count.textContent = ""; }
    if (m.type === "input" && state.together) versions.forEach((x) => x !== v && tell(x, "input", { input: m.input }));
    if (m.type === "picked") { pickMode(false); write({ version: v.id, moment: state.moment, on: m.on, path: m.path, x: m.x, y: m.y, text: "" }); }
    if (m.type === "unpick") pickMode(false);
    if (m.type === "key") shortcut(m.key);
    if (m.type === "played" && left.delete(v) && !left.size) giveBack();
    if (m.type === "error") (v.errors ||= []).push(m.text);
    waiting.forEach((w) => w(v, m));
  });
  addEventListener("keydown", (e) => {
    if (!e.target.closest?.("input,textarea") && !e.ctrlKey && !e.metaKey && !e.altKey) shortcut(e.key);
  });
  function shortcut(key) {
    if (key === "Escape") { if (state.picking) pickMode(false); else show("all"); }
    const v = versions[Number(key) - 1]; if (v) show(v.id); if (key === "0") show("all");
  }

  /* index.html#check: go through every version, size and moment, and play every task */
  const waiting = new Set(); let checking = location.hash === "#check";
  const next = (v, type, ms) => new Promise((ok) => { const w = (from, m) => { if (from === v && m.type === type) { waiting.delete(w); clearTimeout(t); ok(m); } }, t = setTimeout(() => { waiting.delete(w); ok(null); }, ms); waiting.add(w); });
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  async function check() {
    const report = make("pre", "report", "checking…"); report.id = "report"; document.body.append(report);
    const say = [], bad = (v, text) => { const l = `${v.letter}. ${v.name}: ${text}`; if (!say.includes(l)) say.push(l); };
    await Promise.all(versions.map(async (v) => { if (!v.ready) await next(v, "ready", 6000); if (!v.ready) bad(v, "never loaded. Does it include ../_lab/lab.js, and is its script free of errors?"); }));
    const first = versions.find((v) => v.moments.length);
    const live = versions.filter((v) => v.ready);
    for (const v of live) for (const name of first?.moments || []) if (!v.moments.includes(name)) bad(v, `has no moment "${name}"`);
    const fresh = new Map();
    for (const [name] of sizes) {
      state.size = name; draw(); await pause(500);
      await Promise.all(live.map(async (v) => {
        for (const pass of name === sizes[0][0] ? [0, 1] : [0]) for (const m of pass ? [...v.moments].reverse() : v.moments.length ? v.moments : [null]) {
          if (m) tell(v, "moment", { name: m }); await pause(450);
          const got = next(v, "looked", 3000); tell(v, "look"); const r = await got; if (!r) { bad(v, `stopped answering in "${m}"`); return; }
          r.errors.forEach((t) => bad(v, `error: ${t}`)); r.found.forEach((t) => bad(v, `${name}${m ? `, "${m}"` : ""}: ${t}`));
          const id = v.id + m; if (!pass && !fresh.has(id)) fresh.set(id, r.text); else if (pass && !v.loop && fresh.get(id) !== r.text) bad(v, `"${m}" looks different depending on what came before. Set the whole state in it`);
        }
      }));
    }
    state.size = sizes[0][0]; draw();
    const played = await Promise.all(live.map(async (v) => { if (!v.task) { bad(v, "has no lab.task"); return null; } const again = next(v, "ready", 6000); load(v); await again; await pause(200); const got = next(v, "played", 30000); tell(v, "play", { fast: true }); const r = await got; if (!r?.ok) bad(v, `task: ${r?.text || "did not finish in 30 s"}`); return r; }));
    played.forEach((a, i) => played.slice(i + 1).forEach((b, j) => { if (a?.ok && b?.ok && a.moves.map((m) => m.split(" ")[0]).join() === b.moves.map((m) => m.split(" ")[0]).join()) say.push(`${live[i].letter} and ${live[i + 1 + j].letter} ask for the same moves (${a.moves.map((m) => m.split(" ")[0]).join(", ")}). Are they two versions or one with another layout?`); }));
    const facts = live.map((v, i) => played[i]?.ok ? `${v.letter}. ${v.name}: ${played[i].actions === 1 ? "1 action" : `${played[i].actions} actions`} (${played[i].moves.join(" > ")})` : "").filter(Boolean);
    report.textContent = [say.length ? `${say.length} to look at` : "READY", ...say.map((l) => "- " + l), "", ...facts].join("\n"); document.title = say.length ? `CHECK: ${say.length}` : "CHECK: ready"; checking = false;
  }

  versions.forEach(load); addEventListener("resize", place); new ResizeObserver(place).observe(top); draw();
  document.fonts?.ready.then(place); requestAnimationFrame(() => requestAnimationFrame(() => document.body.classList.add("moving")));
  const from = versions.find((v) => "#" + v.id === location.hash); if (from) show(from.id); if (checking) check();
};
