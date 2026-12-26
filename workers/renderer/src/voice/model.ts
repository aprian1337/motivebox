import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { InferenceSession, Tensor } from "onnxruntime-node";
import { followText, wordSteps } from "./timing.js";
import { piecesOf, spell, wordsOf } from "./text.js";

const MODEL_DIR =
  process.env.VOICE_MODEL_DIR ?? fileURLToPath(new URL("../../voice/", import.meta.url));

export const SAMPLE_RATE = 44_100;
/** Sound made by one step of the model. */
const STEP_SAMPLES = 3072;
const CHANNELS = 144;
/** More rounds sound cleaner and take longer. */
const ROUNDS = 14;
/** Halfway the model has settled on when it says what, and does not look away yet. */
const LISTENING_ROUNDS = [6, 7];
/** Slightly quicker than the model's own pace, which is that of a careful reader. */
const PACE = 1.04;
const PAUSE_SECONDS = 0.26;
/** Quieter than this is silence. */
const SILENCE = 0.012;

/** The voices in the order of the file. */
export const VOICES = ["f1", "f2", "f3", "f4", "f5", "m1", "m2", "m3", "m4", "m5"];
const TIMBRE = [50, 256];
const RHYTHM = [8, 16];

export interface SpokenWord {
  word: string;
  start_ms: number;
  end_ms: number;
}

export interface SpokenLine {
  /** Without words it is only its pause. */
  text: string;
  voice: string;
  speed: number;
}

export interface SpeakOptions {
  lines: SpokenLine[];
  language: string;
  threads: number;
}

export interface SaidLine {
  samples: Float32Array;
  /** Their times count from the start of the line. */
  words: SpokenWord[];
}

const floats = (data: Float32Array, dims: number[]) => new Tensor("float32", data, dims);

function noise(length: number): Float32Array {
  return Float32Array.from(
    { length },
    () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random())
  );
}

async function numbers(name: string): Promise<ArrayBuffer> {
  const file = await readFile(path.join(MODEL_DIR, name));
  return new Uint8Array(file).buffer;
}

/** Says each line in its own voice and tells when each of its words starts and ends. */
export async function speak(options: SpeakOptions): Promise<SaidLine[]> {
  const open = (name: string) =>
    InferenceSession.create(path.join(MODEL_DIR, name), {
      intraOpNumThreads: options.threads,
      interOpNumThreads: 1,
      // Gives memory back between pieces, at almost no cost.
      enableCpuMemArena: false,
    });
  const [index, voices, duration, encoder, estimator, vocoder] = await Promise.all([
    numbers("unicode_indexer.bin").then((buffer) => new Int32Array(buffer)),
    // Six numbers of eight bytes with the sizes come first.
    numbers("voice.bin").then((buffer) => new Float32Array(buffer, 48)),
    open("duration_predictor.onnx"),
    open("text_encoder.onnx"),
    open("vector_estimator.onnx"),
    open("vocoder.onnx"),
  ]);
  const attention = estimator.outputNames.find((name) => name !== "denoised_latent") ?? "";

  const sayLine = async (line: SpokenLine): Promise<SaidLine> => {
    const voice = Math.max(0, VOICES.indexOf(line.voice));
    const styleOf = ([rows, columns]: number[], offset: number) => {
      const size = rows * columns;
      const data = voices.slice(offset + voice * size, offset + (voice + 1) * size);
      return floats(data, [1, rows, columns]);
    };
    const timbre = styleOf(TIMBRE, 0);
    const rhythm = styleOf(RHYTHM, VOICES.length * TIMBRE[0] * TIMBRE[1]);
    const pace = PACE * line.speed;

    const sounds: Float32Array[] = [];
    const spoken: SpokenWord[] = [];
    let length = 0;
    for (const words of piecesOf(wordsOf(line.text))) {
      const { ids, starts } = spell(words, options.language, index);
      const letters = ids.length;
      const text = {
        text_ids: new Tensor("int64", ids, [1, letters]),
        text_mask: floats(new Float32Array(letters).fill(1), [1, 1, letters]),
      };
      const timed = await duration.run({ ...text, style_dp: rhythm });
      const seconds = (timed.duration.data as Float32Array)[0] / pace;
      const samples = Math.round(seconds * SAMPLE_RATE);
      const steps = Math.ceil(samples / STEP_SAMPLES);
      const { text_emb } = await encoder.run({ ...text, style_ttl: timbre });

      const weights = new Float32Array(steps * letters);
      const mask = floats(new Float32Array(steps).fill(1), [1, 1, steps]);
      let latent = noise(CHANNELS * steps);
      for (let round = 0; round < ROUNDS; round += 1) {
        const listening = LISTENING_ROUNDS.includes(round);
        const result = await estimator.run(
          {
            text_emb,
            text_mask: text.text_mask,
            style_ttl: timbre,
            noisy_latent: floats(latent, [1, CHANNELS, steps]),
            latent_mask: mask,
            current_step: floats(Float32Array.of(round), [1]),
            total_step: floats(Float32Array.of(ROUNDS), [1]),
          },
          listening ? ["denoised_latent", attention] : ["denoised_latent"]
        );
        latent = result.denoised_latent.data as Float32Array;
        if (listening) {
          const heads = result[attention].data as Float32Array;
          for (let i = 0; i < heads.length; i += 1) weights[i % weights.length] += heads[i];
        }
      }
      const { wav_tts } = await vocoder.run({
        latent: floats(latent, [1, CHANNELS, steps]),
      });
      const sound = (wav_tts.data as Float32Array).slice(0, samples);
      const { from, to } = audible(sound);

      const pathOfVoice = followText(weights, steps, letters);
      const begins = wordSteps(pathOfVoice, starts).map((step) =>
        Math.min(Math.max(step * STEP_SAMPLES, from), to)
      );
      const ms = (sample: number) => Math.round(((length + sample - from) / SAMPLE_RATE) * 1000);
      words.forEach((word, i) => {
        const begin = begins[i];
        const end = i + 1 < words.length ? lastSound(sound, begin, begins[i + 1]) : to;
        spoken.push({ word, start_ms: ms(begin), end_ms: ms(end) });
      });
      const heard = sound.slice(from, to);
      fade(heard);
      const pause = new Float32Array(Math.round((PAUSE_SECONDS / line.speed) * SAMPLE_RATE));
      sounds.push(heard, pause);
      length += heard.length + pause.length;
    }

    const samples = new Float32Array(length);
    let at = 0;
    for (const sound of sounds) {
      samples.set(sound, at);
      at += sound.length;
    }
    return { samples, words: spoken };
  };

  const said: SaidLine[] = [];
  for (const line of options.lines) said.push(await sayLine(line));
  return said;
}

/** The part of a sound without the silence around it, with a little room. */
function audible(sound: Float32Array): { from: number; to: number } {
  const first = sound.findIndex((v) => Math.abs(v) > SILENCE);
  if (first < 0) return { from: 0, to: sound.length };
  const last = sound.findLastIndex((v) => Math.abs(v) > SILENCE);
  return {
    from: Math.max(0, first - 600),
    to: Math.min(sound.length, last + 3000),
  };
}

/** Where a word ends before the next one starts, so a pause belongs to neither. */
function lastSound(sound: Float32Array, from: number, to: number): number {
  let end = to;
  while (end > from && Math.abs(sound[end - 1]) <= SILENCE) end -= 1;
  // A gap this short is part of speaking, not a pause.
  return to - end < SAMPLE_RATE * 0.08 || end === from ? to : end;
}

function fade(sound: Float32Array): void {
  const length = Math.min(1500, sound.length);
  for (let i = 0; i < length; i += 1) sound[sound.length - 1 - i] *= i / length;
}
