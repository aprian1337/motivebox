import type {
  CaptionPosition,
  CaptionStyle,
  SceneDocumentV1,
  SceneSpec,
  SceneTemplate,
} from "@motivebox/contracts";
import type {
  CoEditorProposeResponse,
  DeferredMediaAction,
  IdentityLocks,
  JsonPatchOp,
} from "./api.js";

function cloneDocument(doc: SceneDocumentV1): SceneDocumentV1 {
  return JSON.parse(JSON.stringify(doc)) as SceneDocumentV1;
}

function recomputeStarts(scenes: SceneSpec[]): [SceneSpec, ...SceneSpec[]] {
  let cursor = 0;
  return scenes.map((scene) => {
    const next = { ...scene, start_ms: cursor };
    cursor += Math.max(500, scene.duration_ms);
    return next;
  }) as [SceneSpec, ...SceneSpec[]];
}

/**
 * Deterministic Preview-Mode fallback for the Cmd+K AI Co-Editor when motivebox-server
 * is offline. Produces the exact CoEditorProposeResponse contract shape so creators can
 * preview dry-run diffs, test identity lock warnings, and inspect opt-in media regen jobs.
 */
export function proposeLocalCoEditorEdit(
  document: SceneDocumentV1,
  instruction: string,
  selectedSceneId: string,
  identityLocks?: IdentityLocks
): CoEditorProposeResponse {
  const lower = instruction.toLowerCase();
  const next = cloneDocument(document);
  const patches: JsonPatchOp[] = [];
  const deferredMedia: DeferredMediaAction[] = [];
  const warnings: string[] = [];
  const notes: string[] = [];

  const sceneIdx = Math.max(
    0,
    next.scenes.findIndex((s) => s.scene_id === selectedSceneId)
  );
  const activeScene = next.scenes[sceneIdx];

  // 1. Theme / Surface switching (Daylight vs Cool Carbon Dark)
  if (lower.includes("terang") || lower.includes("daylight") || /\blight\b/.test(lower)) {
    next.style_tokens.preset = "paper_cutout";
    next.style_tokens.surface_color = "#F5F7FA";
    next.style_tokens.brand_accent = "#0B6BB0";
    next.style_tokens.highlight_accent = "#0A7592";
    next.style_tokens.text_primary = "#10161F";
    patches.push(
      { op: "replace", path: "/style_tokens/preset", value: "paper_cutout" },
      { op: "replace", path: "/style_tokens/surface_color", value: "#F5F7FA" },
      { op: "replace", path: "/style_tokens/brand_accent", value: "#0B6BB0" },
      { op: "replace", path: "/style_tokens/highlight_accent", value: "#0A7592" },
      { op: "replace", path: "/style_tokens/text_primary", value: "#10161F" }
    );
    if (identityLocks?.enforce_palette) {
      warnings.push("This changes only this episode, not the project's look.");
    }
    notes.push("Light theme");
  } else if (lower.includes("gelap") || lower.includes("dark") || lower.includes("carbon")) {
    next.style_tokens.preset = "editorial_2d";
    next.style_tokens.surface_color = "#0C0E12";
    next.style_tokens.brand_accent = "#3DA9F4";
    next.style_tokens.highlight_accent = "#3DC2E6";
    next.style_tokens.text_primary = "#EEF2F6";
    patches.push(
      { op: "replace", path: "/style_tokens/preset", value: "editorial_2d" },
      { op: "replace", path: "/style_tokens/surface_color", value: "#0C0E12" },
      { op: "replace", path: "/style_tokens/brand_accent", value: "#3DA9F4" },
      { op: "replace", path: "/style_tokens/highlight_accent", value: "#3DC2E6" },
      { op: "replace", path: "/style_tokens/text_primary", value: "#EEF2F6" }
    );
    notes.push("Dark theme");
  }

  // 2. Scene template switching
  let requestedTemplate: SceneTemplate | null = null;
  if (lower.includes("split")) requestedTemplate = "split_compare";
  else if (lower.includes("stat") || lower.includes("angka"))
    requestedTemplate = "kinetic_stat_callout";
  else if (lower.includes("character") || lower.includes("karakter") || lower.includes("raka")) {
    requestedTemplate = "character_explain";
  } else if (lower.includes("hook") && lower.includes("template")) {
    requestedTemplate = "hook_title_card";
  } else if (lower.includes("outro") && lower.includes("template")) {
    requestedTemplate = "outro_cta";
  } else if (lower.includes("pan") || lower.includes("ilustrasi")) {
    requestedTemplate = "illustrated_pan";
  }

  if (requestedTemplate && activeScene && activeScene.template !== requestedTemplate) {
    activeScene.template = requestedTemplate;
    patches.push({
      op: "replace",
      path: `/scenes/${sceneIdx}/template`,
      value: requestedTemplate,
    });
    notes.push(`New layout for scene ${sceneIdx + 1}`);
  }

  // 3. Hide / show captions on Hook, Outro, or current scene
  if (
    (lower.includes("sembunyikan") || lower.includes("hide") || lower.includes("matikan")) &&
    lower.includes("caption")
  ) {
    const targets: number[] = [];
    if (lower.includes("hook")) {
      next.scenes.forEach((s, i) => {
        if (s.template === "hook_title_card") targets.push(i);
      });
    }
    if (lower.includes("outro")) {
      next.scenes.forEach((s, i) => {
        if (s.template === "outro_cta") targets.push(i);
      });
    }
    if (targets.length === 0) targets.push(sceneIdx);
    for (const idx of targets) {
      next.scenes[idx].hide_captions = true;
      patches.push({
        op: "replace",
        path: `/scenes/${idx}/hide_captions`,
        value: true,
      });
    }
    notes.push(`Captions hidden in scene ${targets.map((i) => i + 1).join(", ")}`);
  }

  // 4. Caption position & style & chunk density
  let targetPosition: CaptionPosition | null = null;
  if (lower.includes("tengah") || lower.includes("center")) targetPosition = "center";
  else if (lower.includes("atas") || lower.includes("top")) targetPosition = "top";
  else if (lower.includes("bawah") || lower.includes("bottom")) targetPosition = "bottom";

  if (targetPosition && next.captions.position !== targetPosition) {
    next.captions.position = targetPosition;
    patches.push({ op: "replace", path: "/captions/position", value: targetPosition });
    notes.push(`Captions moved to the ${targetPosition}`);
  }

  let targetCaptionStyle: CaptionStyle | null = null;
  if (lower.includes("kinetic")) targetCaptionStyle = "kinetic_pop";
  else if (lower.includes("bar") || lower.includes("clean"))
    targetCaptionStyle = "clean_subtitle_bar";
  else if (lower.includes("pill")) targetCaptionStyle = "word_highlight_pill";

  if (targetCaptionStyle && next.captions.style !== targetCaptionStyle) {
    next.captions.style = targetCaptionStyle;
    patches.push({ op: "replace", path: "/captions/style", value: targetCaptionStyle });
    notes.push("New caption style");
  }

  const chunkMatch = lower.match(/([1-6])\s*(kata|words?)/);
  if (chunkMatch) {
    const count = Number.parseInt(chunkMatch[1], 10);
    if (count >= 1 && count <= 6) {
      next.captions.max_words_per_chunk = count;
      patches.push({ op: "replace", path: "/captions/max_words_per_chunk", value: count });
      notes.push(`${count} words per line`);
    }
  }

  // 5. Emphasize keywords in captions
  if (
    lower.includes("highlight") ||
    lower.includes("tekan") ||
    lower.includes("emphasis") ||
    lower.includes("sorot") ||
    lower.includes("kunci")
  ) {
    const quoted = Array.from(instruction.matchAll(/["'“”]([^"'“”]+)["'“”]/g)).map((m) =>
      m[1].toLowerCase()
    );
    const defaultKeywords = ["sore", "lactic", "tears", "tiny", "48", "hours", "muscles"];
    const targets = quoted.length > 0 ? quoted : defaultKeywords;
    let emphasizedCount = 0;

    next.captions.words.forEach((cue, i) => {
      const normalized = cue.word.toLowerCase().replace(/[.,!?]/g, "");
      if (targets.some((kw) => normalized.includes(kw) || kw.includes(normalized))) {
        if (!cue.emphasis) {
          cue.emphasis = true;
          patches.push({ op: "replace", path: `/captions/words/${i}/emphasis`, value: true });
          emphasizedCount += 1;
        }
      }
    });

    if (emphasizedCount > 0) {
      notes.push(`${emphasizedCount} words highlighted`);
    }
  }

  // Sounds and swapped colors
  if (lower.includes("sound") || lower.includes("suara")) {
    const sounds = {
      kinetic_stat_callout: "impact",
      split_compare: "snap",
      outro_cta: "chime",
    } as const;
    next.scenes.forEach((scene, i) => {
      if (scene.sounds?.length) return;
      const sound = sounds[scene.template as keyof typeof sounds] ?? "pop";
      scene.sounds = [{ sound, at_ms: 200, level_db: -10 }];
      patches.push({ op: "add", path: `/scenes/${i}/sounds`, value: scene.sounds });
    });
    notes.push("A sound in every scene");
  }
  if (activeScene && (lower.includes("swap") || lower.includes("tukar"))) {
    activeScene.inverted = !activeScene.inverted;
    patches.push({ op: "add", path: `/scenes/${sceneIdx}/inverted`, value: activeScene.inverted });
    notes.push(`Colors swapped in scene ${sceneIdx + 1}`);
  }

  // 6. Optional visual regeneration request -> NEVER auto-executed, proposed as opt-in media job (8 cr)
  if (
    lower.includes("regenerate") ||
    lower.includes("ganti gambar") ||
    lower.includes("buat ulang visual") ||
    lower.includes("ilustrasi baru")
  ) {
    const targetScene = activeScene ?? next.scenes[0];
    const proposedPrompt = `${targetScene.visual_prompt}. Revision request: ${instruction.trim()}`;
    deferredMedia.push({
      kind: "scene_regen",
      scene_id: targetScene.scene_id,
      proposed_prompt: proposedPrompt,
      estimated_credits: 8,
    });
    notes.push(`Redraw scene ${sceneIdx + 1}`);
  }

  // 7. Fallback sensible finishing polish if user wrote a free-form English request
  if (patches.length === 0 && deferredMedia.length === 0 && activeScene) {
    next.captions.max_words_per_chunk = 3;
    next.captions.font_scale_pct = 108;
    patches.push(
      { op: "replace", path: "/captions/max_words_per_chunk", value: 3 },
      { op: "replace", path: "/captions/font_scale_pct", value: 108 }
    );
    const highlightTargets = ["sore", "48", "hours", "tiny"];
    next.captions.words.forEach((cue, i) => {
      const clean = cue.word.toLowerCase().replace(/[.,!?]/g, "");
      if (highlightTargets.includes(clean)) {
        cue.emphasis = true;
        patches.push({ op: "replace", path: `/captions/words/${i}/emphasis`, value: true });
      }
    });
    notes.push("Demo edit: shorter, larger captions with key words highlighted");
  }

  next.scenes = recomputeStarts(next.scenes);

  return {
    summary_id: notes.join(". "),
    applied_patches: patches,
    proposed_document: next,
    deferred_media_jobs: deferredMedia,
    identity_warnings: warnings,
    estimated_credits: 1,
  };
}
