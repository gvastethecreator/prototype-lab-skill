---
name: prototype-lab
license: MIT
description: "Working versions of one thing, side by side, so the user can try them and choose. Use when a screen, interaction, game mechanic, motion or data view could work in several ways and seeing them beats discussing them, or when the user asks for prototypes, options, versions or directions of something."
compatibility: "Node 18+ for the helper. The result is plain HTML that opens in any browser, offline."
---

# Prototype Lab

Give the user two to four versions that really work, on one page, and bring their choice into the project. Spend your effort on the ideas: the page, the comparison and the notes are already built.

## 1. Know the thing

Look at the place where it will live: the current screen, its look, its real content. Settle two sentences:

- **Task:** what a person does with it, start to finish, in words that favour no version. "Give Invoices a red icon, then undo it."
- **Fixed:** what every version shares. If the question is how it works, the look is fixed. If the question is how it looks, the behaviour is fixed.

If it lives inside something else, that surrounding is part of every version. Copy it from a real capture and put the thing in its exact place. A button chosen on an empty background gets rejected when it is built.

## 2. Place the bets, before any code

Write one line per version:

> **Name** · the moves that finish the task · what becomes easy · what gets worse

The moves decide. "Right-click, type, Enter" and "open the app, pick, drag onto the folder" are two versions. The same moves with the panel on another side are one version. When the moves cannot differ (a logo, an entrance, a poster), compare what the eye meets first and what it remembers.

- One version may be the one everybody expects.
- At least one drops something the request takes for granted: the window, the list, the button, the step.
- Every version loses at something. If one has no cost, you have not found it yet.
- Replace a version you would not defend. Two strong ones beat four.
- Two questions at once (how they move, how you command them): versions answer the one that changes the moves, moments the other.

## 3. Build

```sh
node <skill>/scripts/lab.mjs new <folder> --title "Change a folder icon" --task "Give Invoices a red icon, then undo it" --kind screen --versions 3
```

`--kind` is `screen`, `play` (games and motion: fixed steps, same random numbers, and a switch that sends one hand to every version) or `data` (same sets of rows, including empty and extreme). Use the project's folder for prototypes, or `prototypes/<date>-<name>/`. `--lang es` puts the page in Spanish.

- `brief.js`: name, bet (one short line with its cost) and sizes, such as `Phone: [390, 844]`.
- `shared/content.js`: the real content. No version has its own.
- `a/index.html`, `b/index.html`…: one version each, with everything the task touches working, including one wrong turn and the way back. Leave out what the task never reaches.

Three calls connect a version to the page. The starters show them in place:

- `lab.moment(name, fn)`: a named state, such as "Nothing found". Same names in every version, so the user sees all of them in the same state at once. `fn` sets the whole state.
- `lab.done()`: called by the real code when the task is finished.
- `lab.task(async (hand) => …)`: the shortest way through, with `hand.click`, `type`, `press`, `drag`, `hover`, `wait`. The page plays it in every version at once and counts the actions. Targets are CSS selectors or `"text=Invoices"`.

Drag with pointer events, not HTML5 drag and drop.

## 4. Check

Open `index.html#check` in a browser and read the text in `#report`. It tries every version, size and moment, plays each task, and lists errors, cut text and versions that ask for the same moves. Fix them until it says `READY`; if a line is on purpose, tell the user why. Then look at the side by side view and at each version large, and use each one yourself with one wrong move.

## 5. Let the user choose

```sh
node <skill>/scripts/lab.mjs open <folder>
```

It prints a local address and ends when the user sends their choice, which it prints and saves in `choice.md`. Run it in the background if your client tells you when a command ends. The page also works by opening `index.html`: the user copies the choice and pastes it. `lab.mjs file <folder>` makes one file to share, or to try on the phone or tablet the thing is for.

Say in the chat: the link, one line per version, which one you would build and why, and anything you added that nobody asked for. Then stop. The choice is theirs.

## 6. Bring it into the project

The answer names a version, the notes pinned on it, and notes pinned on the others. A note on another version means "bring this over". "None of these" asks for new bets, not for the same ones repainted: read what was rejected, and add the new versions to the same lab.

Repeat the decision in one line, with the mix. Before you build, separate what was chosen (moves, order, sizes, timing, words) from what was only scenery (fake content, the surrounding, shortcuts). Build it in the real place with the project's own parts, then open it next to the chosen version and go through the same moments. Keep the lab folder as the reference and delete nothing unless asked.
