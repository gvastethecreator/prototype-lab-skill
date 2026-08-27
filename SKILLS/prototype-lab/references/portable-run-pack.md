# Portable Run Pack

`lab pack --id <id>` and `lab ship --id <id>` write a static folder and ZIP under `dist/prototype-lab/`.

The pack contains the owner, linked compare variants, a launcher `index.html`, and `pack.json` hashes. Proof is omitted unless `--include-proof`.

## Rules

- No build step, server, or clean-URL rewrite. Open `index.html` or unzip and open.
- Secrets, `.env`, and archives stay out.
- Local filesystem paths are stripped if they leaked into text files.
- Packaging is not permission to publish. Confirm before a public share.
