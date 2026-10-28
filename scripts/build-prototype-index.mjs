#!/usr/bin/env node

import { buildPrototypeIndex } from "../SKILLS/prototype-lab/scripts/build-prototype-index.mjs";

const { outputFile, inventoryFile, payload, rendererWritten } = await buildPrototypeIndex({ workspace: process.cwd() });
console.log(`Wrote ${inventoryFile.replaceAll("\\", "/")}`);
console.log(`${rendererWritten ? "Wrote" : "Preserved"} ${outputFile.replaceAll("\\", "/")}`);
console.log(`Indexed ${payload.summary.artifacts} artifacts.`);
