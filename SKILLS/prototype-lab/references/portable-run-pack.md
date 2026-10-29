# Portable Run Pack

`lab pack --id <id>` and `lab ship --id <id>` write a static folder and ZIP under `dist/prototype-lab/`.

The pack contains the owner, linked compare variants including nested comparisons, a launcher `index.html`, and `pack.json` hashes. Proof is omitted unless `--include-proof`.

## Rules

- No build step, server, or clean-URL rewrite. Open `index.html` or unzip and open.
- Common credential filenames, `.env`, private key files and archives are excluded. This is a filename filter, not a secret-content scan; inspect the pack before sharing.
- Windows drive paths and Windows file URLs are redacted from supported text files. The resulting runtime is checked again for broken known references. Review other private text yourself.
- Output must stay outside `prototypes/`. Repacking replaces only an unchanged generated pack and its matching ZIP; unknown or edited destinations are preserved and cause an error.
- Packaging is not permission to publish. Confirm before a public share.
