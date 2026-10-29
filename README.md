<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://shieldcn.dev/header/document.svg?title=Prototype+Lab&subtitle=Prototype.+Compare.+Prove.+Ship.&logo=flask&theme=green&align=center&mode=dark" />
    <img alt="Prototype Lab — prototype, compare, prove, and ship" src="https://shieldcn.dev/header/document.svg?title=Prototype+Lab&subtitle=Prototype.+Compare.+Prove.+Ship.&logo=flask&theme=green&align=center&mode=light" />
  </picture>
</p>

<p align="center">
  <a href="https://github.com/gvastethecreator/prototype-lab-skill/actions/workflows/ci.yml"><img alt="CI status" src="https://shieldcn.dev/github/ci/gvastethecreator/prototype-lab-skill.svg?workflow=ci&branch=main&variant=secondary&size=xs" /></a>
  <a href="https://gvastethecreator.github.io/prototype-lab-skill/"><img alt="Project site" src="https://shieldcn.dev/badge/site-lab%20notes-166534.svg?logo=githubpages&variant=branded&size=xs" /></a>
  <a href="https://agentskills.io/"><img alt="Agent Skills compatible" src="https://shieldcn.dev/badge/Agent+Skills-compatible-111111.svg?variant=secondary&size=xs" /></a>
  <a href="https://pnpm.io/"><img alt="pnpm 11.21" src="https://shieldcn.dev/badge/pnpm-11.21-f69220.svg?logo=pnpm&variant=secondary&size=xs" /></a>
  <a href="LICENSE"><img alt="MIT license" src="https://shieldcn.dev/github/license/gvastethecreator/prototype-lab-skill.svg?variant=secondary&size=xs" /></a>
</p>

Codex skill for live UI pickers and dated, self-contained browser prototypes. Create or adopt one owner, look at it, compare two options, package a static ZIP.

[Project site](https://gvastethecreator.github.io/prototype-lab-skill/) · [Skill workflow](./SKILLS/prototype-lab/SKILL.md) · [Contributing](./CONTRIBUTING.md) · [Sponsor](https://github.com/sponsors/gvastethecreator)

## Install

```powershell
npx skills add gvastethecreator/prototype-lab-skill
```

Then invoke `$prototype-lab` or run the manager from the installed skill folder.

## Choose A Route

- Flip live visual variants of one piece: picker (no dated owner)
- Test one idea: `lab quick`
- Compare options: `lab compare`
- Verify and package: `lab ship`

## One Workflow

In this repository:

```powershell
pnpm run lab -- help
pnpm run lab -- init
pnpm run lab -- quick --title "Dispatch board" --question "Can an operator resolve an incident without losing queue context?" --profile tool
pnpm run lab -- preview --id 001 --open
pnpm run lab -- verify --id 001
pnpm run lab -- fork --from 001 --title "Dispatch board compact"
pnpm run lab -- compare --ids 001,002 --title "Dispatch comparison"
pnpm run lab -- ship --id 001
```

In another workspace:

```powershell
node <skill-root>/scripts/manage-prototype-lab.mjs <command> --workspace .
```

## What Each Command Owns

- `init`: creates `prototypes/`, inventory, and a gallery if absent
- `quick` / `create`: next dated owner, profile `blank` (default), `tool`, `mobile`, or `canvas`
- `adopt`: import an existing self-contained static folder
- `fork`: copy an owner; proof stays behind
- `compare`: tab + iframe page over two or more owners
- `verify`: self-containment (no external runtime, no local paths, no missing files)
- `attach-proof`: copy a screenshot into `proof/`
- `open` / `preview`: file URL or local static server
- `sync` / `status`: refresh inventory and the managed gallery / list owners
- `pack` / `ship`: static folder + ZIP under `dist/prototype-lab/`

Short numeric references such as `001` work when unique.

Every inventory update writes `prototypes/index.json`. The generic gallery regenerates while its generated content is unchanged. Existing custom or edited HTML is preserved; use the project gallery tool or consume the JSON. Run `lab sync --renderer replace` only to replace the current HTML with the managed generic gallery.

## Artifact Model

```text
prototypes/
  index.html
  index.json
  <YYYY>/<MM>/<NNN>-slug/
    index.html
    metadata.json
    proof/
```

Each owner keeps its runtime local. A compare page links variants; it does not own their code.

## Portable Packs

```powershell
pnpm run lab -- pack --id 003
pnpm run lab -- pack --id 003 --include-proof
```

The pack includes the primary artifact, nested compare variants, a launcher, and SHA-256 hashes. Proof is omitted by default. Output cannot overlap `prototypes/`; repacking rejects edited or unowned destinations. Filename exclusions and path redaction do not replace a review for private content. Packaging is not permission to publish.

## Development Validation

```powershell
pnpm run check
```

Optional browser scaffold proof: set `PROTOTYPE_LAB_PLAYWRIGHT_ROOT`. Set `PROTOTYPE_LAB_CHROMIUM_EXECUTABLE_PATH` when using an installed Chromium.

## License

[MIT](./LICENSE)

## Support

If Prototype Lab helps your work, you can support continued maintenance through [GitHub Sponsors](https://github.com/sponsors/gvastethecreator) or [Ko-fi](https://ko-fi.com/gvaste).
