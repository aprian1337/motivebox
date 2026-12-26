// Runs on its own and ends after one text, so the memory of the voice is free again.
import { writeFile } from "node:fs/promises";
import { availableParallelism } from "node:os";
import { text } from "node:stream/consumers";
import { speak, type SpeakOptions } from "./model.js";

const [target] = process.argv.slice(2);
const request = JSON.parse(await text(process.stdin)) as Omit<SpeakOptions, "threads">;
const said = await speak({ ...request, threads: Math.min(4, availableParallelism()) });
await Promise.all(
  said.map(({ samples }, i) => writeFile(`${target}.${i}`, new Uint8Array(samples.buffer)))
);
process.stdout.write(JSON.stringify(said.map(({ words }) => words)));
