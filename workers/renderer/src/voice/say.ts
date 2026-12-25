// Runs on its own and ends after one text, so the memory of the voice is free again.
import { writeFile } from "node:fs/promises";
import { availableParallelism } from "node:os";
import { text } from "node:stream/consumers";
import { speak, type SpeakOptions } from "./model.js";

const [target] = process.argv.slice(2);
const request = JSON.parse(await text(process.stdin)) as Omit<SpeakOptions, "threads">;
const { samples, words } = await speak({
  ...request,
  threads: Math.min(4, availableParallelism()),
});
await writeFile(target, new Uint8Array(samples.buffer));
process.stdout.write(JSON.stringify(words));
