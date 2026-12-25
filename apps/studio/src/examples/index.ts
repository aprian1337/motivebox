import { SCENE_GALLERY } from "@motivebox/compositions";
import type {
  CustomScene,
  Direction,
  MotionElement,
  SceneDocumentV1,
  SceneSpec,
  StyleTokens,
} from "@motivebox/contracts";
import { language } from "../lib/i18n.js";
import { DEFAULT_BGM_ASSET_URLS } from "../lib/audioCatalog.js";
import { LOOKS } from "../lib/looks.js";
import { STARTER_ASSET_URLS, STARTER_SPRITES } from "../lib/sampleProject.js";
import content from "./content.json";
import voices from "./voices.json";

type Tongue = "id" | "en";

/** What one language says and shows in a scene. */
interface SceneWords {
  say: string;
  headline?: string;
  stat?: string;
  /** Values for the controls of a drawn scene. */
  set?: Record<string, string>;
}

interface SceneContent {
  /** A layout, or the id of a drawing from the gallery. */
  kind: string;
  id: SceneWords;
  en: SceneWords;
  art?: MotionElement[];
  expression?: string;
}

interface ExampleContent {
  id: string;
  aspect: "9:16" | "16:9";
  look: number;
  direction: Direction;
  bgm: string;
  sources: string[];
  texts: Record<Tongue, { title: string; brief: string; sources?: string[] }>;
  scenes: SceneContent[];
}

interface Voice {
  asset_id: string;
  duration_ms: number;
  /** Length of each scene. */
  scenes: number[];
  words: Array<[string, number, number]>;
}

export interface Example {
  id: string;
  aspect: "9:16" | "16:9";
  direction: Direction;
  title: string;
  brief: string;
  sources: string[];
  script: string;
  durationMs: number;
  document: SceneDocumentV1;
  assetUrls: Record<string, string>;
}

/** Whose episode the example becomes. */
export interface ExampleOwner {
  videoId: string;
  identityVersionId: string;
  style: StyleTokens;
  /** The project's own host. Without one the starter host stays. */
  host: { characterId: string; sprites: Record<string, string> } | null;
}

const NOBODY = "01950100-0000-7000-8000-000000000001";
const STARTER_HOST = "01950100-0000-7000-8000-000000000020";
const TEMPLATES: Record<string, SceneSpec["template"]> = {
  hook: "hook_title_card",
  stat: "kinetic_stat_callout",
  split: "split_compare",
  host: "character_explain",
  outro: "outro_cta",
  storm: "illustrated_pan",
};

function drawingOf(kind: string, set: Record<string, string> = {}): CustomScene | undefined {
  const drawn = SCENE_GALLERY.find((s) => s.id === kind);
  if (!drawn) return undefined;
  const { request, code, controls = [] } = drawn;
  return { request, code, controls: controls.map((c) => ({ ...c, value: set[c.key] ?? c.value })) };
}

function sceneOf(
  scene: SceneContent,
  words: SceneWords,
  n: number,
  start: number,
  duration: number,
  host: ExampleOwner["host"]
): SceneSpec {
  const custom = drawingOf(scene.kind, words.set);
  const expression = scene.expression ?? "neutral";
  return {
    scene_id: `sc_${String(n + 1).padStart(2, "0")}`,
    template: TEMPLATES[scene.kind] ?? "motion_canvas",
    start_ms: start,
    duration_ms: duration,
    narration_segment: words.say,
    visual_prompt: custom?.request ?? words.headline ?? words.say,
    background_asset_id: null,
    character_layer:
      scene.kind === "host"
        ? {
            character_id: host?.characterId ?? STARTER_HOST,
            sprite_asset_id: host?.sprites[expression] ?? STARTER_SPRITES[expression],
            expression,
            position: "bottom_center",
          }
        : null,
    overlay: { headline: words.headline ?? null, stat_value: words.stat ?? null, badge: null },
    camera_motion: scene.kind === "hook" ? "slow_push_in" : "static",
    transition_out: n % 2 ? "crossfade" : "soft_wipe_left",
    motion_elements: scene.art ?? [],
    ...(custom ? { custom } : {}),
  };
}

export const EXAMPLE_IDS = content.map((example) => example.id);

/** One example in a language, as its own episode or as the start of somebody's. */
export function exampleOf(id: string, tongue: Tongue, owner?: ExampleOwner): Example {
  const example = (content as unknown as ExampleContent[]).find((e) => e.id === id)!;
  const voice = (voices as unknown as Record<string, Voice>)[`${id}-${tongue}`];
  const wide = example.aspect === "16:9";
  const spoken = example.scenes.map((scene) => scene[tongue]);
  let start = 0;
  const scenes = example.scenes.map((scene, n) => {
    const made = sceneOf(scene, spoken[n], n, start, voice.scenes[n], owner?.host ?? null);
    start += voice.scenes[n];
    return made;
  });
  return {
    id,
    aspect: example.aspect,
    direction: example.direction,
    sources: example.sources,
    ...example.texts[tongue],
    script: spoken.map((words) => words.say).join("\n\n"),
    durationMs: voice.duration_ms,
    assetUrls: {
      ...DEFAULT_BGM_ASSET_URLS,
      ...STARTER_ASSET_URLS,
      [voice.asset_id]: `/examples/${id}-${tongue}.mp3`,
    },
    document: {
      schema_version: "1.0",
      video_id: owner?.videoId ?? NOBODY,
      identity_version_id: owner?.identityVersionId ?? NOBODY,
      canvas: wide
        ? { width: 1920, height: 1080, fps: 30 }
        : { width: 1080, height: 1920, fps: 30 },
      style_tokens: owner?.style ?? LOOKS[example.look].tokens,
      audio: {
        narration_asset_id: voice.asset_id,
        bgm_asset_id: example.bgm,
        bgm_duck_db: -22,
        target_lufs: -14,
      },
      captions: {
        style: "word_highlight_pill",
        safe_bottom_px: wide ? 90 : 380,
        words: voice.words.map(([word, start_ms, end_ms]) => ({ word, start_ms, end_ms })),
      },
      direction: example.direction,
      scenes: scenes as SceneDocumentV1["scenes"],
    },
  };
}

/** Examples speak the language of Studio. */
export const exampleTongue = (): Tongue => (language() === "id" ? "id" : "en");
