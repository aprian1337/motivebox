// Packs what runs inside the page of an open scene into one string.
import { build } from "esbuild";
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const here = (name) => fileURLToPath(new URL(`../src/custom/open/${name}`, import.meta.url));
const { outputFiles } = await build({
  entryPoints: [here("page.ts")],
  bundle: true,
  minify: true,
  write: false,
  format: "iife",
  target: "es2022",
  legalComments: "none",
});
const code = outputFiles[0].text.trim().replace(/<\/(script)/gi, "<\\/$1");
await writeFile(
  here("page.generated.ts"),
  `/** Made from page.ts by scripts/page.mjs. */\nexport const PAGE_CODE: string = ${JSON.stringify(code)};\n`
);
