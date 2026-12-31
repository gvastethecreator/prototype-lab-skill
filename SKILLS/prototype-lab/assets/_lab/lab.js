/* Prototype Lab, version side. Include it first in every version: <script src="../_lab/lab.js"></script>
   lab.moment(name, fn)   a named state; fn sets the whole state, whatever came before
   lab.task(async (hand) => {…})   the shortest way to finish the shared task
   lab.done()             call it from the real code when the task is really finished
   lab.loop({ step(input), draw() })   60 steps a second, for games and motion
   lab.random()           same numbers in every version after each restart */
(() => {
  "use strict";
  const inLab = window.parent !== window;
  const moments = new Map();
  const errors = [];
  let task = null, loop = null, rate = 1, moment = null, playing = 0, running = false, finished = false;
  let actions = 0, firstAt = 0, lastTyped = 0, lastWheel = 0, moves = [], seed = 1;

  const post = (type, data = {}) => inLab && parent.postMessage({ lab: 1, type, ...data }, "*");
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const fail = (text) => { errors.push(String(text)); post("error", { text: String(text) }); };
  addEventListener("error", (e) => fail(e.message || `could not load ${e.target?.src || e.target?.href || "a file"}`), true);
  addEventListener("unhandledrejection", (e) => fail(e.reason?.message || e.reason));

  /* What a person would call this element */
  function nameOf(el) {
    if (!el || el === document.body || el === document.documentElement) return "the page";
    const own = (n) => (n.getAttribute?.("aria-label") || n.getAttribute?.("alt") || n.getAttribute?.("title") || n.placeholder || n.innerText || "").replace(/\s+/g, " ").trim();
    let text = own(el), at = el;
    while (!text && at.parentElement && at.parentElement !== document.body) text = own((at = at.parentElement));
    if (el.tagName === "CANVAS") text = own(el) || "canvas";
    return text ? (text.length > 48 ? text.slice(0, 47) + "…" : text) : el.tagName.toLowerCase();
  }
  function pathOf(el) {
    const out = [];
    for (let n = el; n && n !== document.body && n.nodeType === 1 && out.length < 4; n = n.parentElement) {
      if (n.id) { out.unshift("#" + n.id); break; }
      out.unshift(n.tagName.toLowerCase() + [...n.classList].slice(0, 2).map((c) => "." + c).join(""));
    }
    return out.join(" > ");
  }

  /* Count what a person does: clicks and drags, keys, one run of typing, one scroll */
  const editable = (el) => el?.matches?.("input:not([type=checkbox],[type=radio],[type=range],[type=button]), textarea, [contenteditable]:not([contenteditable=false])");
  function act(verb, target) {
    if (finished) return;
    if (!actions) firstAt = performance.now();
    actions++;
    moves.push(`${verb} ${nameOf(target)}`);
    post("count", { actions });
  }
  let down = null;
  addEventListener("pointerdown", (e) => { if (picking || finished) return; act(e.button === 2 ? "right-click" : "click", e.target); down = { x: e.clientX, y: e.clientY, at: moves.length - 1, from: nameOf(e.target) }; }, true);
  addEventListener("pointerup", (e) => {
    const d = down; down = null; if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) < 16 || !moves[d.at]?.startsWith("click ")) return;
    const to = nameOf(document.elementFromPoint(e.clientX, e.clientY)); moves[d.at] = to === d.from ? `drag ${d.from}` : `drag ${d.from} to ${to}`;
  }, true);
  addEventListener("wheel", (e) => { const now = performance.now(); if (now - lastWheel > 600) act("scroll", e.target); lastWheel = now; }, { capture: true, passive: true });
  /* While a task plays, the reader's own shortcuts still belong to the page around */
  addEventListener("keydown", (e) => { if (running && e.isTrusted && /^(\d|Escape)$/.test(e.key)) { e.preventDefault(); e.stopImmediatePropagation(); post("key", { key: e.key }); } }, true);
  addEventListener("keydown", (e) => {
    if (e.repeat || ["Shift", "Control", "Alt", "Meta"].includes(e.key)) return;
    const typing = editable(e.target) && (e.key.length === 1 || e.key === "Backspace") && !e.ctrlKey && !e.metaKey;
    if (typing) { if (moves.length && lastTyped === moves.length) return; act("type in", e.target); lastTyped = moves.length; }
    else act(`press ${e.key === " " ? "Space" : e.key} on`, e.target);
  }, true);
  function clearCount() { actions = 0; moves = []; finished = false; down = null; lastTyped = 0; firstAt = 0; post("count", { actions: 0 }); }

  /* The hand that plays a task. Versions play at once, and a browser lets only one frame keep the focus,
     so the hand remembers its own field and the version never hears that another one took the focus. */
  let dot = null, speed = 1, field = null, leaving = false;
  const nativeBlur = HTMLElement.prototype.blur;
  HTMLElement.prototype.blur = function () { leaving = true; nativeBlur.call(this); leaving = false; };
  addEventListener("focusin", (e) => { field = e.target; }, true);
  for (const type of ["blur", "focusout"]) addEventListener(type, (e) => { if (e.target === window) return; if (running && !e.relatedTarget && !leaving) e.stopImmediatePropagation(); else if (e.target === field) field = null; }, true);
  const focused = () => { const el = document.activeElement; return el && el !== document.body ? el : field?.isConnected ? field : document.body; };
  function find(what) {
    if (what instanceof Element) return what;
    const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden"; };
    if (!what.startsWith("text=")) return [...document.querySelectorAll(what)].find(shown);
    const text = what.slice(5).toLowerCase();
    const hits = [...document.querySelectorAll("body *")].filter((el) => shown(el) && nameOf(el).toLowerCase().includes(text) && !["SCRIPT", "STYLE"].includes(el.tagName));
    return hits.filter((el) => !hits.some((other) => other !== el && el.contains(other))).sort((a, b) => nameOf(a).length - nameOf(b).length)[0];
  }
  async function target(what, run) {
    for (let i = 0; i < 40; i++) {
      if (run !== playing) throw stop;
      const el = find(what);
      if (el) { el.scrollIntoView({ block: "nearest", inline: "nearest" }); return el; }
      await wait(50);
    }
    throw new Error(`the task could not find ${typeof what === "string" ? what : "an element"}`);
  }
  const stop = Symbol("stopped");
  /* Wait for what is still travelling, or the hand would land where it was */
  async function still(el) {
    const moving = document.getAnimations().filter((a) => a.effect?.target?.contains?.(el) && a.effect.getComputedTiming().endTime < 3000 && a.playState !== "paused");
    await Promise.race([Promise.allSettled(moving.map((a) => a.finished)), wait(2000)]);
    let was = ""; for (let i = 0; i < 40; i++) { const r = el.getBoundingClientRect(), now = `${r.x|0},${r.y|0},${r.width|0}`; if (now === was) return; was = now; await wait(50); }
  }
  function middle(el, at) { const r = el.getBoundingClientRect(); return { x: r.left + r.width * (at?.[0] ?? 0.5), y: r.top + r.height * (at?.[1] ?? 0.5) }; }
  async function glide(p) {
    if (!dot) {
      dot = document.createElement("div");
      dot.setAttribute("aria-hidden", "true");
      dot.style.cssText = "position:fixed;left:-11px;top:-11px;width:22px;height:22px;border-radius:50%;background:#fff;mix-blend-mode:difference;pointer-events:none;z-index:2147483647;opacity:0;transition:transform .32s cubic-bezier(.3,.7,.2,1),opacity .15s,scale .12s";
      dot.style.transform = `translate(${innerWidth / 2}px,${innerHeight / 2}px)`;
      document.documentElement.append(dot);
      dot.getBoundingClientRect();
    }
    dot.style.transitionDuration = `${0.32 / speed}s,.15s,.12s`;
    dot.style.opacity = 1;
    dot.style.transform = `translate(${p.x}px,${p.y}px)`;
    await wait(360 / speed);
  }
  function send(el, type, p, more = {}) {
    const init = { bubbles: true, cancelable: true, composed: true, clientX: p.x, clientY: p.y, pointerId: 1, isPrimary: true, pointerType: "mouse", button: 0, view: window, ...more };
    return el.dispatchEvent(type.startsWith("pointer") ? new PointerEvent(type, init) : new MouseEvent(type, init));
  }
  const press = (el, p, more) => { send(el, "pointermove", p, more); send(el, "pointerover", p, more); send(el, "mouseover", p, more); send(el, "pointerdown", p, { buttons: 1, ...more }); send(el, "mousedown", p, { buttons: 1, ...more }); };
  const release = (el, p, more) => { send(el, "pointerup", p, more); send(el, "mouseup", p, more); };
  const keyInit = (key, more) => ({ key, code: { " ": "Space" }[key] || (/^[a-z]$/i.test(key) ? "Key" + key.toUpperCase() : /^\d$/.test(key) ? "Digit" + key : key), bubbles: true, cancelable: true, composed: true, ...more });
  const nativeCapture = Element.prototype.setPointerCapture;
  Element.prototype.setPointerCapture = function (id) { try { nativeCapture.call(this, id); } catch { /* a played pointer has nothing to capture */ } };

  function handFor(run) {
    const live = () => { if (run !== playing) throw stop; };
    const hand = {
      wait: async (ms) => { await wait(ms / speed); live(); },
      async click(what, { button = "left", at } = {}) {
        const el = await target(what, run); await still(el); const p = middle(el, at); await glide(p); live();
        const more = button === "right" ? { button: 2, buttons: 2 } : {};
        dot.style.scale = 0.6; press(el, p, more);
        const next = el.closest("input,textarea,select,button,a,[tabindex],[contenteditable]");
        if (next) next.focus({ preventScroll: true }); else if (field?.isConnected) { field.focus({ preventScroll: true }); field?.blur(); }
        await wait(90 / speed); dot.style.scale = 1; release(el, p, more);
        if (button === "right") send(el, "contextmenu", p, more); else el.click ? el.click() : send(el, "click", p);
        await wait(160 / speed); live();
      },
      async hover(what) { const el = await target(what, run); await still(el); const p = middle(el); await glide(p); live(); for (const t of ["pointerover", "pointerenter", "mouseover", "mouseenter", "pointermove", "mousemove"]) send(el, t, p); await wait(160 / speed); live(); },
      async type(text) {
        for (let i = 0; i < 40 && !editable(focused()); i++) { await wait(50); live(); }
        const el = focused(); if (!editable(el)) throw new Error("the task typed, but no field was focused");
        for (const ch of text) {
          el.dispatchEvent(new KeyboardEvent("keydown", keyInit(ch)));
          if ("value" in el) { const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value").set; set.call(el, el.value + ch); } else el.textContent += ch;
          el.dispatchEvent(new InputEvent("input", { bubbles: true, data: ch, inputType: "insertText" }));
          el.dispatchEvent(new KeyboardEvent("keyup", keyInit(ch))); await wait(45 / speed); live();
        }
        await wait(160 / speed); live();
      },
      async press(key, { hold = 0, ...mods } = {}) {
        const el = focused(), init = keyInit(key, mods);
        const go = el.dispatchEvent(new KeyboardEvent("keydown", init)); await wait(Math.max(40, hold)); live();
        if (go && key === "Enter") { if (el.matches("button,a[href],summary")) el.click(); else if (el.form) el.form.requestSubmit(); }
        el.dispatchEvent(new KeyboardEvent("keyup", init));
        if (go && key === " " && el.matches("button,summary,input[type=checkbox]")) el.click();
        await wait(120 / speed); live();
      },
      async drag(from, to, { at, drop } = {}) {
        const el = await target(from, run); await still(el); const a = middle(el, at); await glide(a); live(); press(el, a); dot.style.scale = 0.6;
        const goal = await target(to, run); await still(goal); let b = middle(goal, drop);
        for (let i = 1; i <= 14; i++) {
          if (goal.isConnected) b = middle(goal, drop);
          const p = { x: a.x + ((b.x - a.x) * i) / 14, y: a.y + ((b.y - a.y) * i) / 14 };
          dot.style.transitionDuration = "0s"; dot.style.transform = `translate(${p.x}px,${p.y}px)`;
          const under = document.elementFromPoint(p.x, p.y) || el; send(el.isConnected ? el : under, "pointermove", p, { buttons: 1 }); send(el.isConnected ? el : under, "mousemove", p, { buttons: 1 });
          await wait(24 / speed); live();
        }
        dot.style.scale = 1; release(el.isConnected ? el : document.elementFromPoint(b.x, b.y) || document.body, b); await wait(200 / speed); live();
      },
    };
    return hand;
  }
  async function play(fast) {
    if (!task) return post("played", { ok: false, text: "no task" });
    const run = ++playing; speed = fast ? 6 : 1; running = true; field = null; clearCount();
    try {
      await task(handFor(run));
      for (let i = 0; i < 30 && !finished; i++) await wait(50);
      if (run !== playing) return;
      post("played", { ok: finished, actions, moves, text: finished ? "" : "the task ran, but lab.done() was never called" });
    } catch (e) { if (e !== stop) { fail(e.message || e); post("played", { ok: false, actions, moves, text: String(e.message || e) }); } }
    finally { if (run === playing) { running = false; if (dot) dot.style.opacity = 0; } }
  }

  /* Pin a note on an element */
  let picking = false, shade = null, mark = null;
  function setPicking(on) {
    picking = on;
    if (!on) { shade?.remove(); mark?.remove(); shade = mark = null; return; }
    shade = document.createElement("div"); mark = document.createElement("div");
    shade.style.cssText = "position:fixed;inset:0;z-index:2147483646;cursor:crosshair";
    mark.style.cssText = "position:fixed;z-index:2147483645;pointer-events:none;background:#f4b43c40;border-radius:4px;transition:all .12s ease-out";
    document.documentElement.append(mark, shade);
    const under = (e) => { shade.style.pointerEvents = "none"; const el = document.elementFromPoint(e.clientX, e.clientY); shade.style.pointerEvents = ""; return el || document.body; };
    shade.onpointermove = (e) => { const r = under(e).getBoundingClientRect(); Object.assign(mark.style, { left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px" }); };
    shade.onclick = (e) => { const el = under(e); post("picked", { on: nameOf(el), path: pathOf(el), x: e.clientX / innerWidth, y: e.clientY / innerHeight }); };
  }

  /* Input for loops. The lab copies it to the other versions. */
  const held = new Set(), fresh = new Set(), gone = new Set();
  const pointer = { x: 0.5, y: 0.5, down: false };
  let copyInput = false;
  function feed(i) {
    if (i.kind === "down") { if (!held.has(i.code)) fresh.add(i.code); held.add(i.code); }
    else if (i.kind === "up") { held.delete(i.code); gone.add(i.code); }
    else { pointer.x = i.x; pointer.y = i.y; if (i.kind !== "move") { pointer.down = i.kind === "press"; (pointer.down ? fresh : gone).add("Pointer"); } }
  }
  const take = (i) => { feed(i); if (copyInput && !running) post("input", { input: i }); };
  function listen() {
    addEventListener("keydown", (e) => { if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return; if (/^(Arrow|Space)/.test(e.code)) e.preventDefault(); take({ kind: "down", code: e.code }); });
    addEventListener("keyup", (e) => take({ kind: "up", code: e.code }));
    addEventListener("blur", () => { for (const code of [...held]) take({ kind: "up", code }); });
    const at = (kind) => (e) => take({ kind, x: e.clientX / innerWidth, y: e.clientY / innerHeight });
    addEventListener("pointermove", at("move")); addEventListener("pointerdown", at("press")); addEventListener("pointerup", at("release"));
  }
  const input = {
    held: (...codes) => codes.some((c) => held.has(c)),
    pressed: (...codes) => codes.some((c) => fresh.has(c)),
    released: (...codes) => codes.some((c) => gone.has(c)),
    pointer,
  };
  function runLoop() {
    let last = performance.now(), owed = 0;
    const tick = (now) => {
      owed = Math.min(owed + ((now - last) / 1000) * rate, 0.1); last = now;
      while (owed >= 1 / 60) { owed -= 1 / 60; loop.step(input); fresh.clear(); gone.clear(); }
      loop.draw?.(owed * 60); requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
  /* Slow motion for CSS and Web Animations too */
  let slowing = false;
  function setRate(value) {
    rate = value;
    if (slowing) return; slowing = true;
    (function apply() { for (const a of document.getAnimations()) if (a.playbackRate !== rate && a.effect?.target !== dot) a.playbackRate = rate; if (rate !== 1) requestAnimationFrame(apply); else slowing = false; })();
  }

  /* What the check looks at */
  function look() {
    const found = new Set(), wide = document.documentElement.scrollWidth - innerWidth;
    if (wide > 1) found.add(`the page is ${wide} px wider than the window`);
    for (const el of document.querySelectorAll("body *")) {
      const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
      const css = getComputedStyle(el); if (css.visibility === "hidden" || css.opacity === "0") continue;
      const text = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if (text && (css.overflowX === "hidden" || css.overflowX === "clip") && css.textOverflow !== "ellipsis" && el.scrollWidth > el.clientWidth + 2) found.add(`cut text: ${nameOf(el)}`);
      if (text && css.position !== "static" && (r.right < 0 || r.left > innerWidth)) continue;
      if (text && parseFloat(css.fontSize) < 11) found.add(`text under 11 px: ${nameOf(el)}`);
      if (el.tagName === "IMG" && el.complete && !el.naturalWidth) found.add(`broken picture: ${el.getAttribute("src")}`);
      if (el.matches("button,a[href],[role=button]") && nameOf(el) === el.tagName.toLowerCase()) found.add(`button without a name: ${pathOf(el)}`);
    }
    return [...found].slice(0, 12);
  }

  function goTo(name) {
    playing++; running = false; moment = name; seed = 1; clearCount();
    if (dot) dot.style.opacity = 0;
    try { moments.get(name)?.(); } catch (e) { fail(`${name}: ${e.message}`); }
  }
  addEventListener("message", (e) => {
    const m = e.data; if (!m || m.lab !== 1 || e.source !== parent) return;
    if (m.type === "hello") hello();
    if (m.type === "moment") goTo(m.name);
    if (m.type === "play") play(m.fast);
    if (m.type === "stop") { playing++; running = false; if (dot) dot.style.opacity = 0; }
    if (m.type === "pick") setPicking(m.on);
    if (m.type === "rate") setRate(m.value);
    if (m.type === "copy") copyInput = m.on;
    if (m.type === "input") feed(m.input);
    if (m.type === "look") post("looked", { found: look(), text: document.body.innerText.replace(/\s+/g, " ").trim(), errors: errors.splice(0) });
  });
  const hello = () => post("ready", { moments: [...moments.keys()], task: !!task, loop: !!loop });
  addEventListener("keydown", (e) => { if (picking && e.key === "Escape") post("unpick"); }, true);
  addEventListener("load", hello);

  window.lab = {
    moment(name, fn) { moments.set(name, fn); return this; },
    task(fn) { task = fn; return this; },
    done() { if (finished) return; finished = true; post("done", { actions, seconds: firstAt ? (performance.now() - firstAt) / 1000 : 0 }); },
    loop(parts) { loop = parts; listen(); runLoop(); return this; },
    random() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; },
  };
})();
