/** Splits a text into words and links. */
export function withLinks(text: string): Array<string | { words: string; href: string }> {
  return text
    .split(/(\[[^\]]+\]\([^)]+\))/)
    .filter(Boolean)
    .map((part) => {
      const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
      return link ? { words: link[1], href: link[2] } : part;
    });
}
