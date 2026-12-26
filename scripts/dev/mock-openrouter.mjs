#!/usr/bin/env node
// Stand-in for the OpenRouter API so the whole pipeline can run without a key or any spend.
// Speech is synthesized by FFmpeg's flite filter; every other answer is canned.
//
//   node scripts/dev/mock-openrouter.mjs
//   OPENROUTER_API_KEY=mock OPENROUTER_BASE_URL=http://127.0.0.1:4010 cargo run ...
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { askSomebody, byHand } from "./lib/by-hand.mjs";

const run = promisify(execFile);
const port = Number(process.env.PORT ?? 4010);
const delayMs = Number(process.env.MOCK_DELAY_MS ?? 0);
/** Share of requests that fail the way a busy provider does, from 0 to 1. */
const failRate = Number(process.env.MOCK_FAIL_RATE ?? 0);
const calls = {};
let lastSpeech = "";

const SOLID = `import * as THREE from "three";

export default ({ stage }) => {
  const renderer = new THREE.WebGLRenderer();
  renderer.setSize(scene.w, scene.h, false);
  stage.append(renderer.domElement);
  const room = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, scene.w / scene.h, 0.1, 50);
  camera.position.z = 8;
  const box = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshStandardMaterial({ color: scene.color.accent }));
  room.add(box, new THREE.HemisphereLight("white", "navy", 3));
  return (t) => {
    box.rotation.set(t * 0.5, t, 0);
    if (box.material.map) box.material.map.needsUpdate = true;
    renderer.render(room, camera);
  };
};`;

/** Draws an example from the gallery: first with a mistake, then right, as a real model may do. */
async function customScene(prompt) {
  const { SCENE_GALLERY } = await import("../../packages/compositions/dist/custom/gallery/index.js");
  const quiet = { happens: [{ second: 0.4, what: "the heart beats" }], silence: null, hide_captions: false };
  if (prompt.includes("No rule is broken")) return { ...quiet, done: true, code: "", controls: [], happens: [] };
  const asked = /(?:wants to see|wants changed|this scene shows): (.*)/.exec(prompt)[1];
  if (asked.includes("in 3D")) {
    const right = prompt.includes("This is wrong with it");
    const filmed = prompt.includes("The footage stays the main thing")
      ? SOLID.replace("export", "const real = film(1);\nexport").replace("color: scene.color.accent", "map: new THREE.CanvasTexture(picture(real, 512, 512))")
      : SOLID;
    return { ...quiet, done: false, code: right ? filmed : SOLID.replace('"three"', '"three/nothing-here"'), controls: [] };
  }
  const change = /The scene exists already\.[\s\S]*?Its code:\n([\s\S]*?)\nIts controls:\n(.*)/.exec(prompt);
  const shows = (scene) => asked.toLowerCase().split(/\W+/).filter((w) => w.length > 3 && scene.request.toLowerCase().includes(w)).length;
  const picked = [...SCENE_GALLERY].sort((a, b) => shows(b) - shows(a))[0];
  const code = change ? change[1] : picked.code;
  const controls = change
    ? JSON.parse(change[2]).map((c, i) => (i === 0 && c.kind === "text" ? { ...c, value: "Changed" } : c))
    : picked.controls;
  if (prompt.includes("This is wrong with it") && !asked.includes("FAIL THIS")) {
    // A scene of a film uses what the film shares and takes over from the scene before it.
    const shared = prompt.includes("this scene shows") && prompt.includes("const hill")
      ? "\nconst own = draw, old = before({ length: 0.4 });\ndraw = (t) => [...own(t), hill(1700), t < 0.4 && shot(old, { alpha: 1 - t / 0.4 })];"
      : "";
    const real = prompt.includes("The footage stays the main thing")
      ? "\nconst drawn = draw, real = film(1);\ndraw = (t) => [shot(real), ...drawn(t).slice(1)];"
      : "";
    return { ...quiet, done: false, code: code + shared + real, controls };
  }
  return {
    ...quiet,
    done: false,
    code: `${code}\nconst right = draw;\ndraw = (t) => [...right(t), text("Outside", scene.w - 10, 30, { size: 60, fill: "ink" })];`,
    controls,
  };
}

const SCRIPT =
  "Your muscles do not hurt from lactic acid. That is gone within an hour. " +
  "The ache comes from tiny tears in the fibre, and from the repair that follows. " +
  "It builds slowly, which is why it peaks around 48 hours later. " +
  "Light movement brings fresh blood and eases it. " +
  "So walk it off, and save this for your next workout.";

/** The same script in Indonesian, a sentence for each sentence. */
const INDONESIAN = [
  "Ototmu tidak sakit karena asam laktat.",
  "Asam itu sudah hilang dalam satu jam.",
  "Rasa nyerinya datang dari robekan kecil di serat otot, dan dari perbaikan setelahnya.",
  "Nyeri itu muncul pelan-pelan, makanya puncaknya sekitar 48 jam kemudian.",
  "Gerakan ringan membawa darah segar dan meredakannya.",
  "Jadi jalan santai saja, dan simpan ini untuk latihan berikutnya.",
];

function translation({ title, scenes }) {
  const sentences = SCRIPT.match(/[^.]+\./g).map((s) => s.trim());
  return {
    title: `${title} (id)`,
    scenes: scenes.map((scene) => ({
      ...scene,
      narration: sentences.reduce((text, s, i) => text.replace(s, INDONESIAN[i]), scene.narration),
      headline: scene.headline && `ID ${scene.headline}`,
      labels: scene.labels.map((label) => `ID ${label}`),
    })),
  };
}

const HOOKS = [
  "Your muscles do not hurt from lactic acid.",
  "The worst day is never the first day.",
  "Why does leg day punish you on Thursday?",
];

/** Takes the first direction that the last episodes did not use. */
function direction({ system, schema }) {
  const used = /last episodes of this channel were ([^.]*)/.exec(system)?.[1] ?? "";
  return schema.properties.direction.enum.find((name) => !used.includes(name));
}

function scenePlan(prompt, { schema }) {
  const words = [...prompt.matchAll(/(\d+):(\S+)/g)].map((m) => ({ i: Number(m[1]), w: m[2] }));
  const ends = words.filter((x) => /[.!?]$/.test(x.w)).map((x) => x.i);
  const looks = [
    ["hook_title_card", "It is not lactic acid", null, null, "A dumbbell resting on the floor"],
    ["character_explain", "Gone within an hour", null, "explaining", "A clock running for one hour"],
    ["split_compare", "Myth: Lactic acid vs Fact: Tiny tears", null, null, "Two claims"],
    ["kinetic_stat_callout", "is when it peaks", "48 hours", null, "A curve peaking at 48 hours"],
    ["motion_canvas", "Move a little", null, null, "Blood flowing through a muscle"],
    ["outro_cta", "Save this for your next workout", null, null, "Closing card"],
  ];
  return {
    direction: schema.properties.direction.enum[0],
    music: "curious",
    world: "A pink muscle seen from inside, with soft light from the left.",
    emphasis_word_indices: words.filter((x) => /48|tears/.test(x.w)).map((x) => x.i),
    scenes: ends.map((last, n) => {
      const [template, headline, stat_value, expression, visual_prompt] =
        looks[n === ends.length - 1 ? looks.length - 1 : n % (looks.length - 1)];
      return {
        last_word_index: last,
        template,
        headline,
        stat_value,
        badge: null,
        visual_prompt,
        expression,
        camera_motion: n % 2 ? "slow_push_in" : "static",
        transition_out: ["soft_wipe_left", "crossfade", "soft_wipe_up"][n % 3],
        shown_as: ["drawing", "mixed", "camera", "drawing", "drawing"][n % 5],
        moment_word_index: n === 0 ? last : null,
        moment_effect: n === 0 ? "punch" : null,
      };
    }),
  };
}

const shape = (over) => ({
  id: "", kind: "rect", x: 0, y: 0, width: null, height: null, radius: null, x2: null, y2: null,
  path_d: null, text: null, font_size: null, progress_pct: null, fill: null, stroke: null,
  stroke_width: null, opacity_pct: null, enter: "fade", loop_motion: "none", delay_ms: 0,
  duration_ms: 500, ...over,
});

const MOTION = {
  motion_elements: [
    shape({ id: "track", kind: "path", path_d: "M 80 620 C 300 620 340 380 500 380 C 660 380 700 620 920 620", stroke: "muted", fill: "none", stroke_width: 90, enter: "draw_stroke", duration_ms: 700 }),
    shape({ id: "flow", kind: "path", path_d: "M 80 620 C 300 620 340 380 500 380 C 660 380 700 620 920 620", stroke: "brand_accent", fill: "none", stroke_width: 26, enter: "draw_stroke", delay_ms: 350, duration_ms: 1200 }),
    shape({ id: "cell_a", kind: "circle", x: 300, y: 535, radius: 40, fill: "text_primary", enter: "pop", delay_ms: 700, loop_motion: "float" }),
    shape({ id: "cell_b", kind: "circle", x: 500, y: 380, radius: 52, fill: "text_primary", enter: "pop", delay_ms: 900 }),
    shape({ id: "bad_colour", kind: "circle", x: 700, y: 535, radius: 40, fill: "url(#x)", enter: "pop" }),
  ],
};

/** Ideas for a channel about the body. The numbers point at the mock sources of the three searches. */
function topicIdeas(user) {
  const wish = user.match(/<wish>\n([\s\S]*?)\n<\/wish>/)?.[1] ?? "";
  const idea = (title, cover_line, question, hook, angle, ratings, over = {}) => ({
    title, cover_line, question, hook, angle,
    fit: "It answers a question about the body that people can feel for themselves.",
    facts: [
      { text: "The mock source says the effect is stronger than people expect.", source: 1 },
      { text: "A second mock source measured it in everyday conditions.", source: 5 },
      { text: "Most existing videos stop at the first explanation.", source: 8 },
      { text: "This line points at a source that does not exist.", source: 99 },
    ],
    ratings: Object.fromEntries(
      ["curiosity", "feeling", "usefulness", "demand", "timing", "room"].map((kind, i) => [
        kind, { rating: ratings[i], reason: `Canned reason for ${kind} from the mock.` },
      ])
    ),
    ad_risk: "low", ad_note: "An everyday subject without harm.",
    length_sec: 58, shots: ["A close view of an eye", "A city street at dusk", "A simple cutaway drawing"],
    ...over,
  });
  return {
    ideas: [
      idea("Why your legs fall asleep", "Your leg is not asleep", "What really happens when a leg goes numb after sitting?", "Your leg is not asleep. Its nerves ran out of power.", "Follow the nerve, not the blood.", [4, 2, 3, 3, 1, 3]),
      idea("Why yawns jump between people", "You will yawn at this", "Why does seeing a yawn make you yawn?", "You are about to yawn, and it will be my fault.", "Turn the viewer into the experiment.", [4, 3, 1, 3, 1, 2], { length_sec: 31 }),
      idea("What cracking your knuckles does", "That crack is a bubble", "Does cracking your knuckles hurt your joints?", "One doctor cracked one hand for sixty years.", "Tell it through the doctor who tested himself.", [3, 2, 3, 4, 0, 1]),
      idea("The stripe your eye cannot see", "You have a blind spot", "Why do we not notice the hole in our sight?", "There is a hole in what you see right now.", "Let the viewer find it on their own screen.", [4, 4, 2, 2, 1, 3], { facts: [], ad_risk: "medium" }),
      idea("Why fever makes you shiver", "Hot, but freezing", "Why do we feel cold when the body is hot?", "Your body turned up the heating and you feel cold.", "The thermostat was moved, not broken.", [3, 1, 3, 2, 3, 2], { title: wish.includes("fever") ? "Why do muscles ache" : "Why fever makes you shiver" }),
    ],
  };
}

/** Sentences for a chapter of any length. */
const LINES = [
  "Every step you take leaves a mark that you cannot see.",
  "In the first hour, almost nothing happens.",
  "Then the body sends water to the place that needs it.",
  "That water is why your legs feel heavy on the stairs.",
  "A team of 12 runners once slept in a lab to show it.",
  "Their pain did not follow the effort, it followed the clock.",
  "Nobody expected that.",
  "Think of a road crew that only works at night.",
  "You hear the noise, and in the morning the road is stronger.",
  "Your muscles do the same thing with protein and time.",
  "Rest is not the opposite of training.",
  "It is the part where the training pays out.",
];
const titles = ["The myth in every gym", "A night in the lab", "The road crew", "Why the clock wins", "What rest really does", "The 48 hour wall", "When pain is a warning", "Walk it off"];

function chapterText(user) {
  const [, number] = user.match(/Write chapter (\d+) of/);
  const wanted = Number(user.match(/in about (\d+) words/)[1]);
  const lines = [];
  for (let i = Number(number); lines.join(" ").split(" ").length < wanted; i += 1) lines.push(LINES[(i * 5) % LINES.length]);
  return lines.join(" ");
}

const STORY = {
  narrator: { voice: "m5", pitch: 0, pace: 96 },
  characters: [
    { name: "Mina", about: "A round orange cat with a yellow raincoat, afraid of everything.", voice: "f2", pitch: 3, pace: 108 },
    { name: "Otto", about: "A tall grey heron with a red scarf who never hurries.", voice: "m2", pitch: -2, pace: 92 },
  ],
  lines: [
    { kind: "narrate", who: null, text: "The light went out at nine." },
    { kind: "action", who: null, text: "A shadow slides under the door" },
    { kind: "say", who: "Mina", text: "Who is there? I have a spoon!" },
    { kind: "say", who: "Otto", text: "It is me. I brought soup." },
    { kind: "action", who: null, text: "Mina lowers the spoon" },
    { kind: "say", who: "Mina", text: "Then I have the right thing with me." },
  ],
};

function structured(name, user, asked) {
  if (name === "StoryV1") return STORY;
  if (name === "StoryOutlineV1") {
    const count = Number(user.match(/in (\d+) chapters/)[1]);
    return { narrator: STORY.narrator, characters: STORY.characters, chapters: titles.slice(0, count).map((title) => ({ title, happens: `Something goes wrong with ${title}.` })) };
  }
  if (name === "StoryChapterV1") return { lines: Array.from({ length: 6 }, () => STORY.lines).flat() };
  if (name === "LongScriptOutlineV1") {
    const count = Number(user.match(/chapters: (\d+)/)[1]);
    return {
      hook_options: HOOKS,
      opening: SCRIPT,
      chapters: titles.slice(0, count).map((title) => ({ title, covers: `What the mock knows about ${title}.` })),
    };
  }
  if (name === "ScriptChapterV1") return { text: `## A title that must go\n${chapterText(user)}` };
  if (name === "TopicSearchPlanV1") {
    return {
      asked: "why does my body do that common questions",
      new: "new study human body everyday sensation",
      covered: "popular explainer videos about the human body",
    };
  }
  if (name === "FootagePlanV1") {
    // Two of three scenes suit footage. The last wish names a scene that does not exist.
    const scenes = JSON.parse(user.slice(user.indexOf("[")));
    return {
      scenes: [
        ...scenes.filter((_, i) => i % 3 !== 2).map((s, i) => ({ scene_id: s.scene_id, photo: i % 2 === 1, queries: ["waves at dusk", "sea"] })),
        { scene_id: "sc_99", photo: false, queries: ["nothing"] },
      ],
    };
  }
  if (name === "FootageChoiceV1") return { numbers: [2, 1, 2, 40] };
  if (name === "EpisodeTitleV1") return { title: "Your muscles are not full of acid" };
  if (name === "PublishKitV1") {
    return {
      title_options: [
        { text: "Why Your Legs Hurt Two Days Later", why: "It names a pain that viewers know." },
        { text: "Lactic Acid Is Not the Reason You Are Sore", why: "It takes away something people believe." },
        { text: "What 48 Hours Do to a Tired Muscle", why: "The figure promises a clear answer." },
        { text: "You Train on Monday. Why Does It Hurt on Wednesday?", why: "It is the question itself." },
      ],
      intro: "Sore legs two days after training are not caused by lactic acid. This video shows what really happens in the muscle, why it peaks around 48 hours, and what helps.",
      tags: ["muscle soreness", "DOMS", "lactic acid myth", "why muscles hurt", "recovery after training"],
      cover_lines: ["Not lactic acid", "48 hours later", "It peaks late"],
    };
  }
  if (name === "ShortMomentsV1") {
    const count = [...user.matchAll(/^(\d+)\. \(/gm)].length;
    const at = (part) => Math.max(1, Math.round(count * part));
    const moment = (from, title, hook) => ({ first_scene: at(from), last_scene: at(from) + 7, title, hook, why: "It opens with a claim and closes on its own point." });
    return {
      moments: [
        moment(0.01, "It is not lactic acid", "Your coach was wrong about this"),
        moment(0.3, "The night in the lab", "12 runners slept in a lab"),
        moment(0.31, "The same night again", "This repeats the one before"),
        moment(0.62, "Rest is part of training", "The road crew in your legs"),
        { first_scene: count + 4, last_scene: count + 9, title: "Scenes that do not exist", hook: "", why: "" },
      ],
    };
  }
  if (name === "TopicIdeasV1") return topicIdeas(user);
  if (name === "DirectionChoiceV1") return { direction: direction(asked) };
  if (name === "ScenePlanV1") return scenePlan(user, asked);
  if (name === "SoundtrackV1") {
    const scenes = [...user.matchAll(/^## Scene \d+, ([\d.]+) to/gm)].map((found) => Number(found[1]));
    const none = { speed_pct: 100, length: null, layers: [] };
    const layers = [{ wave: "sine", from_hz: 180, to_hz: 60, at_ms: 0, length_ms: 300, attack_ms: 5, level_pct: 100 }];
    return {
      idea: "A quiet room with one heart in it.",
      sounds: scenes.flatMap((from) => [
        { ...none, why: "the heart beats", sound: "thump", second: from + 0.4, level_db: -12 },
        { ...none, why: "it beats deeper", sound: "own_beat", second: from + 0.8, level_db: -14, layers },
      ]),
      silences: [],
    };
  }
  if (name === "WorldV1") {
    if (user.includes("No rule is broken")) return { done: true, code: "", sheet: "" };
    return {
      done: false,
      code: '// hill(y) a round hill, as wide as the screen\nconst hill = (y) => circle(scene.w / 2, y + 900, 900, { fill: mix("bg", "accent", 0.3) });',
      sheet: "function draw(t) { return [rect(0, 0, scene.w, scene.h, { fill: 'bg' }), hill(1200)]; }",
    };
  }
  if (name === "EpisodeWordsV1") return translation(JSON.parse(user));
  if (name === "SceneMotionElementsV1") return MOTION;
  if (name === "ContentCheckV1") {
    const refused = /REFUSE THIS/.test(user);
    return { allowed: !refused, reason: refused ? "It asks for something harmful." : null };
  }
  // One of the four expressions comes out wrong the first time.
  if (name === "DrawingCheckV1") return { problems: /eyebrow raised/.test(user) ? ["The hand has six fingers."] : [] };
  if (/patch|editor/i.test(name)) {
    // A wish for a map cannot be met with a patch.
    if (/User instruction:.*\bmap\b/i.test(user)) {
      return {
        summary_id: "Scene 2 can show a map, which has to be drawn.",
        json_patches: [],
        deferred_media_jobs: [{ kind: "scene_edit", scene_id: "sc_02", proposed_prompt: "Show a map that draws itself.", estimated_credits: 30 }],
      };
    }
    return {
      summary_id: "Made the first headline shorter.",
      json_patches: [
        { op: "replace", path: "/scenes/0/overlay/headline", value: "Not lactic acid" },
      ],
      deferred_media_jobs: [],
    };
  }
  return { hook_options: HOOKS, selected_script: SCRIPT };
}

async function speech(text) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "mock-tts-"));
  try {
    const textFile = path.join(dir, "in.txt");
    const out = path.join(dir, "out.mp3");
    await writeFile(textFile, text);
    await run("ffmpeg", ["-loglevel", "error", "-f", "lavfi", "-i", `flite=textfile=${textFile}:voice=slt`, "-b:a", "128k", out]);
    return await readFile(out);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function transcription(audio) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "mock-stt-"));
  try {
    const file = path.join(dir, "in.mp3");
    await writeFile(file, audio);
    const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]);
    const duration = Number(stdout);
    // Words get time in proportion to their length, sentence ends get a pause.
    const words = lastSpeech.split(/\s+/).filter(Boolean);
    const weight = (w) => w.length + 2 + (/[.!?]$/.test(w) ? 5 : /,$/.test(w) ? 2 : 0);
    const total = words.reduce((sum, w) => sum + weight(w), 0);
    let at = 0.05;
    return {
      text: lastSpeech,
      duration,
      usage: { cost: 0.0004 },
      words: words.map((word) => {
        const slot = (weight(word) / total) * (duration - 0.2);
        const cue = { type: "word", word, start: at, end: at + slot * ((word.length + 1) / weight(word)) };
        at += slot;
        return cue;
      }),
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** A head and shoulders on a transparent background, tinted by the expression asked for. */
async function drawing(prompt) {
  const tint = { smile: 200, talking: 150, eyebrow: 100, "wide eyes": 50 };
  const blue = Object.entries(tint).find(([word]) => prompt.includes(word))?.[1] ?? 220;
  const head = "lte(hypot(X-512\\,Y-360)\\,190)";
  const body = "lte(hypot((X-512)/1.1\\,Y-1024)\\,400)";
  const dir = await mkdtemp(path.join(os.tmpdir(), "mock-image-"));
  try {
    const out = path.join(dir, "out.png");
    const pick = (inHead, inBody) => `if(${head}\\,${inHead}\\,${inBody})`;
    await run("ffmpeg", ["-loglevel", "error", "-f", "lavfi", "-i", "color=black:s=1024x1024,format=rgba", "-vf",
      `geq=r=${pick(224, 40)}:g=${pick(172, 90)}:b=${pick(140, blue)}:a=if(${head}+${body}\\,255\\,0)`, "-frames:v", "1", out]);
    return await readFile(out);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Slowly moving bands in the size asked for. */
async function clip({ duration, aspect_ratio }) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "mock-clip-"));
  try {
    const out = path.join(dir, "out.mp4");
    const size = aspect_ratio === "16:9" ? "1280x720" : "720x1280";
    await run("ffmpeg", ["-loglevel", "error", "-f", "lavfi", "-i", `gradients=s=${size}:c0=0x12405f:c1=0x46a9d8:c2=0x0c1e2e:n=3:speed=0.02:r=24`,
      "-t", String(duration), "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out]);
    return await readFile(out);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
const clips = new Map();

http
  .createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks);
    const json = (status, body) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    try {
      if (req.url === "/calls") return json(200, calls);
      const key = req.headers.authorization?.replace("Bearer ", "") ?? "";
      if (req.url === "/key") {
        return key.includes("wrong") ? json(401, { error: { message: "No auth credentials found" } }) : json(200, { data: { label: "mock", limit: 5, limit_remaining: 4.25 } });
      }
      if (req.url === "/auth/keys") {
        // As OpenRouter does: the verifier must belong to the challenge, which this code carries.
        const { code, code_verifier } = JSON.parse(raw.toString());
        const challenge = createHash("sha256").update(code_verifier).digest("base64url");
        return code === `code-${challenge}` ? json(200, { key: "sk-or-connected-0123456789" }) : json(403, { error: { message: "Invalid code or code_verifier" } });
      }
      if (req.url === "/models") {
        // Prices are dollars for one token, as text.
        const model = (id, name, prompt, completion, { parameters = ["structured_outputs", "temperature"], sees = ["text", "image"], efforts } = {}) => ({
          id, name, pricing: { prompt, completion }, supported_parameters: parameters,
          architecture: { input_modalities: sees }, ...(efforts && { reasoning: { supported_efforts: efforts } }),
        });
        return json(200, {
          data: [
            model("deepseek/deepseek-v4.1-flash-1214", "DeepSeek: DeepSeek V4.1 Flash", "0.00000015", "0.0000006", { efforts: ["max", "high", "low", "none"] }),
            model("anthropic/claude-haiku-5.5", "Anthropic: Claude Haiku 5.5", "0.0000001", "0.0000005"),
            model("google/gemini-helium", "Google: Gemini Helium", "0.0000015", "0.0000075"),
            model("google/gemini-4-neon", "Google: Gemini 4 Neon", "0.000003", "0.000015"),
            model("openai/gpt-6.2-sol", "OpenAI: GPT-6.2 Sol", "0.000002", "0.00001"),
            model("anthropic/claude-sonnet-5.6", "Anthropic: Claude Sonnet 5.6", "0.000002", "0.00001"),
            model("anthropic/claude-opus-5.6", "Anthropic: Claude Opus 5.6", "0.000004", "0.00002"),
            model("mock/no-eyes", "Mock: No Eyes", "0.0000001", "0.0000002", { sees: ["text"] }),
            model("mock/only-prose", "Mock: Only Prose", "0.000001", "0.000002", { parameters: ["temperature"] }),
            model("openrouter/auto", "Auto Router", "-1", "-1"),
          ],
        });
      }
      calls.byKey ??= {};
      calls.byKey[key] = (calls.byKey[key] ?? 0) + 1;
      if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
      if (Math.random() < failRate) {
        calls.failed = (calls.failed ?? 0) + 1;
        const [status, message] = Math.random() < 0.5 ? [429, "rate limited"] : [503, "overloaded"];
        return json(status, { error: { message: `mock: ${message}` } });
      }
      if (req.url === "/audio/speech") {
        calls.speech = (calls.speech ?? 0) + 1;
        lastSpeech = JSON.parse(raw.toString()).input;
        const audio = await speech(lastSpeech);
        res.writeHead(200, { "content-type": "audio/mpeg" });
        return res.end(audio);
      }
      if (req.url === "/audio/transcriptions") {
        calls.transcription = (calls.transcription ?? 0) + 1;
        const head = raw.indexOf("filename=");
        const start = raw.indexOf("\r\n\r\n", head) + 4;
        const boundary = raw.subarray(0, raw.indexOf("\r\n"));
        return json(200, await transcription(raw.subarray(start, raw.indexOf(boundary, start) - 2)));
      }
      if (req.url === "/images") {
        calls.images = (calls.images ?? 0) + 1;
        const body = JSON.parse(raw.toString());
        const image = await drawing(body.prompt);
        return json(200, {
          created: 0,
          data: [{ b64_json: image.toString("base64"), media_type: "image/png" }],
          usage: { prompt_tokens: 300, completion_tokens: 1100, total_tokens: 1400, cost: 0.036 },
        });
      }
      const [, videos, id, content] = req.url.split(/[/?]/);
      if (videos === "videos" && req.method === "POST") {
        calls.videos = (calls.videos ?? 0) + 1;
        const body = JSON.parse(raw.toString());
        const order = `clip-${calls.videos}`;
        clips.set(order, { ...body, looks: 0 });
        return json(202, { id: order, status: "pending", polling_url: `/api/v1/videos/${order}` });
      }
      if (videos === "videos") {
        const order = clips.get(id);
        if (!order) return json(404, { error: { message: "no such video" } });
        if (content) {
          res.writeHead(200, { "content-type": "video/mp4" });
          return res.end(await clip(order));
        }
        order.looks += 1;
        if (order.prompt.includes("FAIL THIS")) return json(200, { id, status: "failed", error: "the model refused the prompt" });
        if (order.looks < 2) return json(200, { id, status: "in_progress" });
        return json(200, { id, status: "completed", usage: { cost: order.duration * 0.03 } });
      }
      if (req.url === "/chat/completions") {
        const body = JSON.parse(raw.toString());
        (calls.byModel ??= {})[body.model] = (calls.byModel[body.model] ?? 0) + 1;
        const schema = body.response_format?.json_schema?.name;
        calls[schema ?? "search"] = (calls[schema ?? "search"] ?? 0) + 1;
        const user = body.messages.at(-1).content;
        if (byHand && schema !== "ContentCheckV1") {
          const content = await askSomebody(body);
          if (content === null) return json(503, { error: { message: "nobody answered yet" } });
          return json(200, { model: body.model, choices: [{ message: { content, annotations: [] } }], usage: { prompt_tokens: 900, completion_tokens: 400, cost: 0 } });
        }
        const message = schema === "CustomSceneV1"
          ? { content: JSON.stringify(await customScene(typeof user === "string" ? user : user[0].text)) }
          : schema
          ? { content: JSON.stringify(structured(schema, typeof user === "string" ? user : user[0].text, { system: body.messages[0].content, schema: body.response_format.json_schema.schema })) }
          : {
              content: "Soreness after exercise follows small tears in muscle fibre and usually peaks one to three days later. (Mock research, not a real source.)",
              annotations: /common questions|new study|popular explainer/.test(user) ? [1, 2, 3].map((n) => (
                { type: "url_citation", url_citation: { url: `https://example-${n}.com/${encodeURIComponent(user.slice(-24))}`, title: `Mock source ${n}: ${user.split("topic: ")[1]}`, content: "Placeholder result from the mock provider." } }
              )) : [
                { type: "url_citation", url_citation: { url: "https://example.com/mock-soreness", title: "Mock source: exercise soreness", content: "Placeholder result from the mock provider." } },
              ],
            };
        return json(200, {
          model: body.model,
          choices: [{ message }],
          usage: { prompt_tokens: 900, completion_tokens: 400, cost: 0.0051 },
        });
      }
      return json(404, { error: { message: `mock has no ${req.url}` } });
    } catch (err) {
      return json(500, { error: { message: String(err) } });
    }
  })
  .listen(port, "127.0.0.1", () => console.log(`mock OpenRouter on http://127.0.0.1:${port}`));
