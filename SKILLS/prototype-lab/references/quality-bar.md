# Prototype Quality Bar

Read before browser acceptance of an owner or picker. Match checks to the question and changed surface.

## Visual decision

- Default to a near-black `#111` canvas and light neutral grays. Avoid blue and never use emerald green; reserve other colors for accents, states and data.
- Prefer clear visuals to extra prose. Animate charts or transitions when they explain change or relationships; honor reduced motion and retain readable final values.
- Keep copy minimal: each idea once, no explanation repeating the UI; retain needed labels, facts and evidence.
- The first view shows what the piece is for and what to do next. Realistic text, numbers and imagery let the user judge it without narration.
- Hierarchy comes from composition, type scale, spacing and contrast. A pile of equal cards, decorative stats or a large empty hero is not a default layout.
- Fit the product's visual language. Without an existing product, choose a direction appropriate to the task; the blank scaffold's background is only a starting surface.
- Controls, states and spacing form one consistent system. Dense tools may be dense; reading surfaces need readable line length; canvas work needs room for its content. Do not impose the lab's dark shell or a dashboard on unrelated UI.
- In a picker, hold content and behavior constant so differences reveal the stated axis. Each direction needs an identifiable composition, not a tint swap.

## Browser check

- Exercise the primary path and the changed states: loading, empty, error, reset or cancellation only where relevant. Every visible control has a working action or an explicit unavailable state.
- Check semantic controls, labels, readable contrast, visible focus and the keyboard path. The picker cannot steal keys from the UI or cover its primary action.
- Inspect one desktop viewport. Add a phone width (`390x844`) for mobile or responsive work. No accidental horizontal overflow, clipped text, colliding targets or trapped scroll; intentional canvas pan is fine.
- A screenshot shows a rendered state. It does not prove transitions, keyboard behavior, reset, portability or a flow.
- When motion is the comparison, replay the same action from the same state in each variant. Switch variants halfway, then return. Check that stale animation callbacks cannot change the active variant and reduced motion preserves the result.

## Evidence and ownership

`verify` checks known static references; its scope and limits are in SKILL.md. Record what was actually observed: browser surface, viewport, exercised path and result. Attach a real capture with the portable tool's `attach-proof --workspace "<workspace>" --id "<id>" --file "<absolute-image-path>"`. Existing proof files are preserved; the verification report does not count as attached proof.

If browser execution is unavailable, state that limit and keep visual and interaction acceptance pending. Do not mark unobserved behavior as passed. Preserve useful owners and evidence; retirement follows the user's authority.
