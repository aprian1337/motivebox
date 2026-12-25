// Lets somebody play the AI: every question is written to a folder and waits there for its answer.
// It shows what the prompts really ask for, without a key.
//
//   MOCK_ANSWERS_DIR=/tmp/answers pnpm dev:mock
//
// `<id>.question.md` holds the prompt, `<id>-<n>.jpg` its pictures. Write the answer as JSON to
// `<id>.answer.json`, or as text to `<id>.answer.txt` when no format is asked for. The same question
// always gets the same id, so an answer survives a restart.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const dir = process.env.MOCK_ANSWERS_DIR;
/** Shorter than the server waits for a model, which then asks again. */
const PATIENCE_MS = 285_000;

export const byHand = Boolean(dir);

/** The content of the answer, or null when nobody wrote one in time. */
export async function askSomebody(body) {
  const { messages, response_format } = body;
  const schema = response_format?.json_schema;
  const parts = messages.flatMap(({ role, content }) =>
    typeof content === "string" ? [{ role, text: content }] : content.map((part) => ({ role, ...part }))
  );
  const text = parts.filter((p) => p.text).map((p) => `# ${p.role}\n\n${p.text}`).join("\n\n");
  const id = `${schema?.name ?? "text"}-${createHash("sha256").update(text).digest("hex").slice(0, 8)}`;
  const at = (name) => path.join(dir, name);
  const answers = [at(`${id}.answer.json`), at(`${id}.answer.txt`)];
  const answer = () => {
    const file = answers.find((name) => existsSync(name));
    return file && readFileSync(file, "utf8");
  };
  if (!answer() && !existsSync(at(`${id}.question.md`))) {
    mkdirSync(dir, { recursive: true });
    const pictures = parts.filter((p) => p.image_url).map((p) => p.image_url.url);
    for (const [i, url] of pictures.entries()) {
      const bytes = await fetch(url).then((r) => r.arrayBuffer());
      writeFileSync(at(`${id}-${i + 1}.jpg`), Buffer.from(bytes));
    }
    const format = schema ? `\n\n# format\n\n${JSON.stringify(schema.schema)}` : "";
    writeFileSync(at(`${id}.question.md`), text + format);
    console.log(`waiting for ${id}`);
  }
  for (let waited = 0; !answer() && waited < PATIENCE_MS; waited += 500) {
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return answer() ?? null;
}
