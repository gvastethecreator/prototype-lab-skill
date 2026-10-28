# The Picker

Use this chrome and behavior for the comparison harness. Change variant names and count; adapt wiring to the existing runtime. Keep product typography and colors in the preview, not the picker.

Floating dark pill, bottom-center. Reserve a strip of at least 88px plus the safe-area inset in the host layout so it cannot cover content. For a bottom sheet, dock or toast stack, place it at the top and reserve that strip there.

## Markup

Order: sliding highlight span, one button per variant, hairline divider, replay button.

Replay only if a variant has motion to re-trigger:

```html
<nav class="proto-picker" aria-label="Prototype variants">
  <span class="proto-picker-highlight" aria-hidden="true"></span>
  <button type="button" class="proto-picker-item" data-active aria-current="true">Quiet</button>
  <button type="button" class="proto-picker-item">Editorial</button>
  <button type="button" class="proto-picker-item">Playful</button>
  <span class="proto-picker-divider" aria-hidden="true"></span>
  <button type="button" class="proto-picker-item proto-picker-replay" aria-label="Replay animation (R)">↻</button>
</nav>
```

In a framework, keep class names and structure; change only syntax.

## Styles

```css
.proto-picker {
  position: fixed;
  bottom: calc(24px + env(safe-area-inset-bottom, 0px));
  left: 50%;
  transform: translateX(-50%);
  z-index: 2147483647;
  display: flex;
  align-items: center;
  gap: 2px;
  max-width: calc(100vw - 32px);
  overflow-x: auto;
  white-space: nowrap;
  padding: 4px;
  border-radius: 999px;
  background: rgba(10, 10, 10, 0.82);
  -webkit-backdrop-filter: blur(12px) saturate(1.4);
  backdrop-filter: blur(12px) saturate(1.4);
  box-shadow:
    0 0 0 1px rgba(255, 255, 255, 0.08) inset,
    0 8px 24px rgba(0, 0, 0, 0.24),
    0 2px 6px rgba(0, 0, 0, 0.12);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  font-size: 13px;
  line-height: 1;
  -webkit-font-smoothing: antialiased;
  user-select: none;
  -webkit-user-select: none;
}

.proto-picker-highlight {
  position: absolute;
  top: 4px;
  left: 0;
  height: 44px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.12);
  will-change: transform;
}

/* The slide is enabled only after first paint (data-ready), so load doesn't animate. */
.proto-picker[data-ready] .proto-picker-highlight {
  transition:
    transform 250ms cubic-bezier(0.23, 1, 0.32, 1),
    width 250ms cubic-bezier(0.23, 1, 0.32, 1);
}

@media (prefers-reduced-motion: reduce) {
  .proto-picker[data-ready] .proto-picker-highlight { transition: none; }
}

.proto-picker-item {
  position: relative; /* sits above the highlight */
  display: flex;
  flex-shrink: 0;
  align-items: center;
  height: 44px;
  padding: 0 12px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: rgba(255, 255, 255, 0.72);
  font: inherit;
  cursor: pointer;
  transition: color 150ms ease-out;
}

.proto-picker-item:hover {
  color: rgba(255, 255, 255, 0.85);
}

.proto-picker-item:active {
  transform: scale(0.97);
}

.proto-picker-item:focus-visible {
  outline: 2px solid #fff;
  outline-offset: -3px;
}

.proto-picker-item[data-active] {
  color: #fff;
}

.proto-picker-divider {
  width: 1px;
  flex-shrink: 0;
  height: 16px;
  margin: 0 4px;
  background: rgba(255, 255, 255, 0.12);
}

.proto-picker-replay {
  padding: 0 10px;
  font-size: 14px;
}

.proto-picker[data-position="top"] {
  bottom: auto;
  top: calc(24px + env(safe-area-inset-top, 0px));
}
```

## Rules

- **Stable chrome.** Keep the picker visually independent of the product. Long labels scroll inside its bounded width; they must not create page overflow. Buttons keep 44px hit targets.
- **Highlight slides; variant swap is instant.** Active pill slides between buttons (250ms, strong ease-out); previewed variant has no transition. Honor reduced motion. `width` animates only the absolute highlight.
- **Protect the preview.** Set `data-position="top"` for bottom-center UI and reserve space in the host layout. Chrome cannot hide the decision being compared.
- **Replay is conditional.** Button + divider only when a variant has entrance/state animation worth re-triggering. Static comparison: shorter pill.

## Behavior contract

Contract is fixed regardless of harness render method.

- Number keys `1–N` and `←`/`→` switch variants. `R` replays only when replay exists. Ignore modified keys and keys owned by interactive preview controls or editable content. Prevent page scrolling for handled arrow keys.
- Click switches to that item. Exactly one item carries `data-active` and `aria-current="true"`. Highlight slides to it.
- Selection persists across reload via URL (`?v=2`). Missing, invalid or out-of-range param selects variant 1. Highlight takes initial position with no animation (`data-ready` after first paint).
- Switching re-mounts the variant (entrance animations re-run). Replay re-mounts without switching.

## Reference wiring

Standalone reference below. Define `variants` before wiring; each trusted local render function returns HTML. Escape any external content before interpolation. Release listeners, timers or render resources owned by a variant before remounting it. In a framework, use keyed components with lifecycle cleanup and refs for highlight measurement.

```js
// `variants` is an array of render functions, one per variant, in picker order.
const stage = document.getElementById('stage');
const picker = document.querySelector('.proto-picker');
const highlight = picker.querySelector('.proto-picker-highlight');
const items = [...picker.querySelectorAll('.proto-picker-item:not(.proto-picker-replay)')];
const replay = picker.querySelector('.proto-picker-replay');
let current = 0;

function moveHighlight() {
  const el = items[current];
  highlight.style.width = el.offsetWidth + 'px';
  highlight.style.transform = `translateX(${el.offsetLeft}px)`;
}

function mount(i) {
  // Replacing the nodes restarts entrance animations without queued stale mounts.
  stage.innerHTML = variants[i]();
}

function setActive(i) {
  if (i < 0 || i >= variants.length) return;
  current = i;
  items.forEach((el, j) => {
    el.toggleAttribute('data-active', j === i);
    if (j === i) el.setAttribute('aria-current', 'true');
    else el.removeAttribute('aria-current');
  });
  moveHighlight();
  const left = items[i].offsetLeft;
  const right = left + items[i].offsetWidth;
  if (left < picker.scrollLeft) picker.scrollLeft = left;
  else if (right > picker.scrollLeft + picker.clientWidth) picker.scrollLeft = right - picker.clientWidth;
  const url = new URL(location);
  url.searchParams.set('v', i + 1);
  history.replaceState(null, '', url);
  mount(i);
}

items.forEach((el, i) => el.addEventListener('click', () => setActive(i)));
replay?.addEventListener('click', () => mount(current));
window.addEventListener('resize', moveHighlight);

document.addEventListener('keydown', (e) => {
  if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
  const target = e.target instanceof Element ? e.target : null;
  if (target?.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="slider"], [role="spinbutton"], [role="combobox"], [role="listbox"], [role="menu"], [role="tablist"], [role="tree"], [role="grid"]')) return;
  if (!target?.closest('.proto-picker') && target?.closest('button, a, [role="button"]')) return;
  let next = null;
  if (/^[1-9]$/.test(e.key) && Number(e.key) <= variants.length) next = Number(e.key) - 1;
  else if (e.key === 'ArrowRight') next = (current + 1) % variants.length;
  else if (e.key === 'ArrowLeft') next = (current - 1 + variants.length) % variants.length;
  else if (replay && /^r$/i.test(e.key)) { e.preventDefault(); mount(current); return; }
  if (next === null) return;
  e.preventDefault();
  setActive(next);
});

const requested = Number(new URLSearchParams(location.search).get('v'));
setActive(Number.isInteger(requested) && requested >= 1 && requested <= variants.length ? requested - 1 : 0);
document.fonts.ready.then(moveHighlight);
// Enable the slide only after first paint, so load doesn't animate.
requestAnimationFrame(() => requestAnimationFrame(() => picker.setAttribute('data-ready', '')));
```

## Acceptance

In the browser, inspect every direction, then exercise click, arrow and number selection, reload with `?v=2`, and an invalid value such as `?v=99`. Verify editable and interactive preview controls keep their keys. If replay exists, exercise it. Check long labels stay within the viewport and chrome leaves the primary action visible. Observe the real result; screenshots alone do not prove this contract.
