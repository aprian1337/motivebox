import type { FontFile } from "./messages.js";

const files = new Map<string, Promise<ArrayBuffer>>();

/** The families of a CSS list, without quotes. */
const familiesOf = (stack: string) =>
  stack.split(",").map((name) => name.trim().replace(/^["']|["']$/g, ""));

function holds(range: string, letters: ReadonlySet<number>): boolean {
  if (!range) return true;
  return range.split(",").some((part) => {
    const [from, to = from] = part
      .trim()
      .replace(/^U\+/i, "")
      .split("-")
      .map((hex) => hex.replace(/\?/g, "0"));
    const [first, last] = [parseInt(from, 16), parseInt(to, 16)];
    for (const letter of letters) if (letter >= first && letter <= last) return true;
    return false;
  });
}

/** The font files of this page that these words need. An open scene cannot load them itself. */
export async function fontFilesFor(stacks: string[], words: string): Promise<FontFile[]> {
  const wanted = new Set(stacks.flatMap(familiesOf));
  const letters = new Set([..."Aa0 ", ...words].map((letter) => letter.codePointAt(0) ?? 0));
  const found: Array<Promise<FontFile>> = [];
  for (const sheet of document.styleSheets) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      // A sheet from somewhere else is closed, and none of ours is.
      continue;
    }
    for (const rule of rules) {
      if (!(rule instanceof CSSFontFaceRule)) continue;
      const of = (name: string) => rule.style.getPropertyValue(name);
      const [family] = familiesOf(of("font-family"));
      const range = of("unicode-range");
      const address = /url\(["']?([^"')]+)["']?\)/.exec(of("src"))?.[1];
      if (!address || !wanted.has(family) || !holds(range, letters)) continue;
      const url = new URL(address, sheet.href ?? document.baseURI).href;
      const file =
        files.get(url) ??
        fetch(url).then((answer) => {
          if (!answer.ok) throw new Error(`the font ${family} did not load`);
          return answer.arrayBuffer();
        });
      files.set(url, file);
      file.catch(() => files.delete(url));
      found.push(
        file.then((data) => ({
          family,
          weight: of("font-weight") || "400",
          style: of("font-style") || "normal",
          range,
          data,
        }))
      );
    }
  }
  const loaded = await Promise.allSettled(found);
  return loaded.flatMap((file) => (file.status === "fulfilled" ? [file.value] : []));
}
