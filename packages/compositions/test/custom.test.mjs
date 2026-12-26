import assert from "node:assert/strict";
import test from "node:test";
import { SCENE_GALLERY } from "../dist/custom/gallery/index.js";
import { factsOf } from "../dist/custom/facts.js";
import { CustomSceneError, CustomSceneProgram, loadSandbox } from "../dist/custom/sandbox.js";

import { isOpenScene } from "../dist/custom/open/isOpen.js";

const engine = await loadSandbox();
const style = {
  surface_color: "#0C0E12",
  text_primary: "#FFFFFF",
  brand_accent: "#3DA9F4",
  highlight_accent: "#FFB648",
};
const facts = factsOf(
  { controls: [{ key: "n", label: "N", kind: "number", value: "3" }] },
  { start_ms: 4000, duration_ms: 5000 },
  [
    { word: "Before", start_ms: 3000, end_ms: 3900 },
    { word: "Stars,", start_ms: 5200, end_ms: 5600 },
  ],
  style,
  { width: 1920, height: 1080 }
);
const play = (code, t = 1) => {
  const program = new CustomSceneProgram(engine, code, facts);
  try {
    return program.frame(t);
  } finally {
    program.dispose();
  }
};

test("A scene knows its size, its colors, its controls and when a word is said", () => {
  const [seen] = play(
    'function draw(t) { return [{ w: scene.w, bg: scene.color.bg, n: scene.set.n, said: at("stars", 9), never: at("moon", 9), words: scene.words.length, t }] }'
  );
  assert.deepEqual(seen, { w: 1920, bg: "#0C0E12", n: 3, said: 1.2, never: 9, words: 1, t: 1 });
});

test("Code that does not end, eats memory or is broken is stopped", () => {
  const bad = {
    "a loop": "function draw() { for (;;) {} }",
    "a loop at the start": "while (true) {}",
    memory: "function draw() { const a = []; for (;;) a.push(new Array(1e5).fill(7)); }",
    "many long texts":
      'function draw() { const a = []; for (;;) a.push("x".repeat(1e5) + a.length); }',
    "a long text": 'function draw() { return "a".repeat(2e7); }',
    recursion: "function draw() { return draw(); }",
    "a slow pattern": 'function draw() { return /^(a+)+$/.test("a".repeat(40) + "b"); }',
    "an import": 'import x from "fs"; function draw() {}',
    chance: "function draw() { return [Math.random()]; }",
    syntax: "function draw() { return [ }",
    "no draw": "const x = 1;",
  };
  for (const [name, code] of Object.entries(bad)) {
    const start = performance.now();
    assert.throws(() => play(code), CustomSceneError, name);
    assert.ok(performance.now() - start < 4000, `${name} took too long`);
  }
  assert.ok(engine.getWasmMemory().buffer.byteLength <= 64 * 1024 * 1024, "memory has an end");
  assert.deepEqual(play("function draw() { return []; }"), [], "the engine goes on after that");
});

test("Code reaches nothing outside of it", () => {
  const names = [
    ...["fetch", "window", "document", "self", "process", "require", "XMLHttpRequest", "WebSocket"],
    ...["WebAssembly", "setTimeout", "importScripts", "localStorage", "navigator", "std", "os"],
  ];
  assert.deepEqual(
    play(
      `function draw() { return [${names.map((n) => `typeof ${n}`)}, typeof Function("return this")().fetch]; }`
    ),
    Array(names.length + 1).fill("undefined")
  );
  play(
    'Object.prototype.hacked = "yes"; Array.prototype.map = null; function draw() { return []; }'
  );
  assert.equal({}.hacked, undefined);
  assert.equal(typeof [].map, "function");
  assert.deepEqual(
    play("function draw() { return [typeof hacked, typeof [].map]; }"),
    ["undefined", "function"],
    "one scene leaves nothing for the next"
  );
});

test("Every scene of the gallery plays from start to end, the same way each time", () => {
  assert.equal(SCENE_GALLERY.length, 10);
  for (const { id, code, controls } of SCENE_GALLERY) {
    const at = factsOf({ controls }, { start_ms: 0, duration_ms: 5000 }, [], style, {
      width: 1080,
      height: 1920,
    });
    const program = new CustomSceneProgram(engine, code, at);
    for (const t of [0, 2.5, 5.4]) {
      const shapes = program.frame(t);
      assert.ok(shapes.length > 0, `${id} is empty at ${t}`);
      assert.deepEqual(program.frame(t), shapes, `${id} changes at ${t}`);
    }
    program.dispose();
  }
});

test("Scenes share a world, and one can draw how it takes over from the last", () => {
  const world = "const hill = (y) => circle(0, y, 9, {}); const beat2 = 1;";
  const code = `const old = before({ length: 0.5 });
    const beat2 = 7;
    function draw(t) { return [hill(beat2), shot(old, { zoom: 2 })]; }`;
  const program = new CustomSceneProgram(engine, code, facts, world);
  const [hill, old] = program.frame(0.1);
  assert.deepEqual(hill.at, [0, 7, 9, 9], "a name of the world can be used again");
  assert.deepEqual([program.films[0].n, program.films[0].until, old.k], [0, 0.5, "film"]);
  program.dispose();
});

test("Characters move their mouths on their own words only", () => {
  const story = factsOf(
    { controls: [] },
    { start_ms: 0, duration_ms: 4000 },
    [
      { word: "Who", start_ms: 500, end_ms: 800, speaker: "Kiki" },
      { word: "there?", start_ms: 800, end_ms: 1200, speaker: "Kiki" },
      { word: "Me.", start_ms: 1500, end_ms: 1900, speaker: "Old Bimo" },
      { word: "Dark.", start_ms: 2500, end_ms: 2900 },
    ],
    style,
    { width: 1080, height: 1920 }
  );
  const program = new CustomSceneProgram(
    engine,
    "function draw(t) { return [{ kiki: talk('kiki', t), bimo: talk('Old Bimo', t), all: lines(), hers: lines('Kiki') }] }",
    story,
    // An older world may have a talk of its own.
    "const beatOfWorld = 1;"
  );
  const at = (t) => program.frame(t)[0];
  assert.ok(at(0.65).kiki > 0.5 && at(0.65).bimo === 0);
  assert.ok(at(1.7).kiki === 0 && at(1.7).bimo > 0.5);
  assert.deepEqual([at(2.7).kiki, at(2.7).bimo], [0, 0]);
  assert.deepEqual(at(0).hers, [{ by: "Kiki", start: 0.5, end: 1.2, text: "Who there?" }]);
  assert.deepEqual(
    at(0).all.map(({ by }) => by),
    ["Kiki", "Old Bimo", null]
  );
  program.dispose();
  new CustomSceneProgram(
    engine,
    "function draw() { return [talk] }",
    facts,
    "const talk = 1, lines = 2;"
  ).dispose();
});

test("A layer can keep what lies under a shape or take it out", () => {
  const [kept, taken, cut] = play(
    "function draw() { const hole = circle(1, 2, 3, {}); return [layer({ mask: hole }), layer({ mask: hole, cut: true }), layer({ cut: hole })]; }"
  );
  assert.deepEqual([kept.mask.k, kept.cut], ["ellipse", false]);
  assert.deepEqual([taken.mask, taken.cut], [cut.mask, cut.cut]);
  assert.deepEqual([cut.mask.at[2], cut.cut], [3, true]);
});

test("The points of a limb make a line and a body", () => {
  const [line, body] = play(
    "function draw() { const l = limb(0, 0, 100, 0, () => 0, 4); return [poly(l, {}), tube(l, 5, {})]; }"
  );
  assert.deepEqual(line.points, [0, 0, 25, 0, 50, 0, 75, 0, 100, 0]);
  assert.ok(body.d.startsWith("M"));
});

test("Code with tools of its own is told from shapes", () => {
  const open = [
    'import * as THREE from "three";',
    "const a = 1;\n  import{ geoPath } from 'd3';",
    "export default async function ({ stage }) {}",
    'const three = await import("three");',
  ];
  const shapes = [
    "function draw(t) { return []; }",
    "const important = 1;\nimportant.x = 2;",
    "// what we import\nconst exported = 1;",
    "export function whale() {}",
  ];
  for (const code of open) assert.equal(isOpenScene({ code }), true, code);
  for (const code of shapes) assert.equal(isOpenScene({ code }), false, code);
  assert.equal(isOpenScene({ code: shapes[0] }, { code: open[0] }), true, "its world decides too");
  for (const { id, code } of SCENE_GALLERY) assert.equal(isOpenScene({ code }), false, id);
});
