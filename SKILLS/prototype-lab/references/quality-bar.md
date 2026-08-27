# Prototype Quality Bar

Use after the core prototype works when it is complex, stateful, or meant to answer a real decision.

## Look At It

- One clear question. Visible success. Enough states to answer it.
- Navigation, controls, errors, empty/loading, and reset paths work without explanation.
- Semantic controls, labels, visible focus, keyboard path. No overlapping hit areas.
- Horizontal overflow is a failure. Intentional vertical scroll is fine.
- Check desktop and a phone width (`390x844`).
- No external scripts, root-relative URLs, or files outside the owner folder.

## Proof

A screenshot under `proof/` is enough. Attach with `lab attach-proof --id <id> --file <png>`. Do not invent a four-viewport receipt schema.

## Do Not

- Apply Prototype Lab chrome (dark shell, lime accent, compact density) to a canvas that should look like the product.
- Fake metadata, debug panels, or nonfunctional controls.
- Leave a dated owner sitting in `prototypes/` after the question is answered — fold into product or delete.
