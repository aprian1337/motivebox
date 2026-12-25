// Compares the words on screen with their translations: every `t("...")` needs a line in each file of
// src/locales, a line that nothing uses is removed work, and a value has to exist in the English text.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

const src = path.join(import.meta.dirname, "../src");
/** Names that are the same everywhere. */
const SAME = new Set([
  ...["BCA", "BNI", "BRI", "Permata", "OpenRouter", "ElevenLabs", "Pro"],
  ...["Starter Pack", "Creator Pack", "Pro Pack", "Studio Pack", "Long Pack", "Channel Pack", "Studio Pass", "Rp {toLocaleString}"],
  ...["Motivebox, {workspaceName}", "Sports Medicine, 2003"],
  "Delayed onset muscle soreness: treatment strategies and performance factors",
  "Treatment and prevention of delayed onset muscle soreness",
  "Journal of Strength and Conditioning Research, 2003",
]);

const used = new Map();
for (const file of readdirSync(src, { recursive: true }).filter((f) => /\.tsx?$/.test(f))) {
  const at = path.join(src, file);
  const tree = ts.createSourceFile(at, readFileSync(at, "utf8"), ts.ScriptTarget.Latest, true);
  const visit = (node) => {
    if (ts.isCallExpression(node) && /^tx?$/.test(node.expression.getText(tree))) {
      const [text] = node.arguments;
      if (text && ts.isStringLiteralLike(text)) used.set(text.text.trim(), file);
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
}

const valuesIn = (text) => new Set([...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]));
const problems = [];
for (const name of readdirSync(path.join(src, "locales"))) {
  const words = JSON.parse(readFileSync(path.join(src, "locales", name), "utf8"));
  // What the server says and the names in shared packages stand apart, no `t("...")` holds them.
  const elsewhere = name.startsWith("other.");
  for (const [text, file] of elsewhere ? [] : used) {
    if (!(text in words) && !SAME.has(text)) problems.push(`${name}: missing "${text}" (${file})`);
  }
  for (const [text, translated] of Object.entries(words)) {
    if (!elsewhere && !used.has(text)) problems.push(`${name}: nothing shows "${text}"`);
    for (const value of valuesIn(translated)) {
      if (!valuesIn(text).has(value)) problems.push(`${name}: {${value}} is not in "${text}"`);
    }
  }
}
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`${used.size} texts are translated.`);
