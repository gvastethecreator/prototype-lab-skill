# Prototype Lab

[![Three working versions of a photo editor's tone controls, side by side: a curve, dragging on the photo, and ready-made looks](https://prototype-lab.gvaste.dev/prototype-lab.jpg)](https://prototype-lab.gvaste.dev/)

[Try it](https://prototype-lab.gvaste.dev/) or [read it in Spanish](https://prototype-lab.gvaste.dev/es/).

An agent skill that makes two to four working versions of one thing and puts them on one page, so you can try them, choose one and send your notes back.

- **Every version works.** You finish the same task in each, with the same content.
- **Side by side or one large.** Change the state, replay the task or slow it down in all of them at once.
- **Really different.** Each version is a bet with its own moves and its own cost. The built-in check points out versions that ask for the same moves.
- **Your choice comes back as text.** Choose, pin notes on what you see, send. A note on another version means "bring this over".

## Install

```sh
npx skills add gvastethecreator/prototype-lab-skill
```

Or copy `SKILLS/prototype-lab` into your agent's skills folder. It needs Node 18 or newer. The prototypes are plain HTML and open offline.

## Ask for it

- "Show me three ways to change a folder's icon. I want to try them."
- "Prototype how the followers move and how I send them. Different versions, so I can choose."
- "This table hides the bad days. Try other ways to show it with the same data."

## What it is not for

Finding out what a product could do next, fixing a finished screen, or producing the final code. It ends when you have chosen and the choice is ready to build.

## Support

If Prototype Lab helps your work, you can support it through [GitHub Sponsors](https://github.com/sponsors/gvastethecreator) or [Ko-fi](https://ko-fi.com/gvaste).

[MIT](./LICENSE)
