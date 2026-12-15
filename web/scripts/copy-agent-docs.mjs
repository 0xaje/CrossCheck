// Serves the repository's llms.txt and skill.md from the website root (/llms.txt, /skill.md),
// copied at build time so there is one source for each.
import { copyFileSync } from "node:fs";
for (const f of ["llms.txt", "skill.md"]) copyFileSync(new URL(`../../${f}`, import.meta.url), new URL(`../public/${f}`, import.meta.url));
