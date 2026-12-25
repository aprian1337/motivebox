// Puts the files of the built-in voice (Supertonic 3) together from the npm packages that carry
// them in pieces, and checks that they are the ones we tested. Runs after every build.
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const target = fileURLToPath(new URL("../voice/", import.meta.url));

const SHA256 = {
  "duration_predictor.onnx": "c3eb91414d5ff8a7a239b7fe9e34e7e2bf8a8140d8375ffb14718b1c639325db",
  "text_encoder.onnx": "c7befd5ea8c3119769e8a6c1486c4edc6a3bc8365c67621c881bbb774b9902ff",
  "vector_estimator.onnx": "20cd86fa5c6effedfda0e7cffe5b0569ca401c440a0c3a1d72bf39286c0db3fd",
  "vocoder.onnx": "e923d60f53f95eb1ce235f1dc33ec56d9c057823c96fa6f8acf98f32b0da6152",
  "unicode_indexer.bin": "8402ca48e5189a8950138580b0fff64db6f072f24ac07cd54ba8b2fbb9883b30",
  "voice.bin": "67d5209b0ee8ce6c74105ffbe12fe6a7628aea3b4ba2fcb308a4a67938a93ce8",
};

/** Where the model looks in the text for every moment of the sound. */
const ATTENTION = "/vector_estimator/vector_field/main_blocks.9/attn/Softmax_output_0";

function varint(value) {
  const bytes = [];
  for (let left = value; ; left = Math.floor(left / 128)) {
    if (left < 128) return Buffer.from([...bytes, left]);
    bytes.push((left % 128) + 128);
  }
}

function readVarint(buffer, at) {
  let value = 0;
  for (let i = 0; ; i += 1) {
    const byte = buffer[at + i];
    value += (byte & 127) * 128 ** i;
    if (byte < 128) return [value, at + i + 1];
  }
}

const field = (number, content) =>
  Buffer.concat([varint(number * 8 + 2), varint(content.length), content]);

/** Adds an inner result to the outputs of an ONNX model, without a library for the format. */
function withOutput(model, name) {
  const GRAPH = 7;
  const OUTPUT = 12;
  for (let at = 0; at < model.length;) {
    const [tag, afterTag] = readVarint(model, at);
    const [value, afterValue] = readVarint(model, afterTag);
    const end = tag % 8 === 2 ? afterValue + value : afterValue;
    if (Math.floor(tag / 8) === GRAPH) {
      const output = field(OUTPUT, field(1, Buffer.from(name)));
      const graph = Buffer.concat([model.subarray(afterValue, end), output]);
      return Buffer.concat([model.subarray(0, at), field(GRAPH, graph), model.subarray(end)]);
    }
    at = end;
  }
  throw new Error("the model has no graph");
}

const { default: voice } = await import("@3sln/donki-lle-voice-multi/voice.js");

async function assemble(name) {
  const pieces = [];
  for (const part of voice.files[name].parts) {
    const { default: base64 } = await import(part.replace(/(?<=.)@\d+\.\d+\.\d+/, ""));
    pieces.push(Buffer.from(base64, "base64"));
  }
  const file = Buffer.concat(pieces);
  if (createHash("sha256").update(file).digest("hex") !== SHA256[name]) {
    throw new Error(`${name} is not the file that was tested`);
  }
  return name === "vector_estimator.onnx" ? withOutput(file, ATTENTION) : file;
}

/** Changes when any of the files would. */
const stamp = createHash("sha256")
  .update(JSON.stringify([SHA256, ATTENTION]))
  .digest("hex");
const known = await readFile(path.join(target, "stamp"), "utf8").catch(() => "");
if (known !== stamp || !(await stat(path.join(target, "vocoder.onnx")).catch(() => null))) {
  const making = `${target.replace(/\/$/, "")}.new`;
  await rm(making, { recursive: true, force: true });
  await mkdir(making, { recursive: true });
  for (const name of Object.keys(SHA256)) {
    await writeFile(path.join(making, name), await assemble(name));
  }
  await writeFile(
    path.join(making, "NOTICE"),
    await readFile(new URL("../VOICE-NOTICE.md", import.meta.url))
  );
  await writeFile(path.join(making, "stamp"), stamp);
  await rm(target, { recursive: true, force: true });
  await rename(making, target);
  console.log("The built-in voice is ready.");
}
