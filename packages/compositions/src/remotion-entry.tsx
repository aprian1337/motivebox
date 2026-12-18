import React from "react";
import { Composition, registerRoot } from "remotion";
import type { SceneDocumentV1 } from "@motivebox/contracts";
import {
  MotiveboxComposition,
  type MotiveboxCompositionProps,
} from "./MotiveboxComposition.js";
import { calculateDurationInFrames } from "./motion.js";

const DEFAULT_SAMPLE_DOC: SceneDocumentV1 = {
  schema_version: "1.0",
  video_id: "01950100-0000-7000-8000-000000000001",
  identity_version_id: "01950100-0000-7000-8000-000000000002",
  canvas: { width: 1080, height: 1920, fps: 30 },
  style_tokens: {
    preset: "editorial_2d",
    surface_color: "#0C0E12",
    brand_accent: "#3DA9F4",
    highlight_accent: "#3DC2E6",
    text_primary: "#EEF2F6",
    font_display: "'Instrument Sans Variable', 'Instrument Sans', sans-serif",
    font_body: "'Geist Variable', 'Geist', sans-serif",
  },
  audio: {
    narration_asset_id: "01950100-0000-7000-8000-000000000003",
    bgm_asset_id: null,
    bgm_duck_db: -22,
    target_lufs: -14,
  },
  captions: {
    style: "word_highlight_pill",
    safe_bottom_px: 300,
    words: [
      { word: "Kenapa", start_ms: 100, end_ms: 480 },
      { word: "otot", start_ms: 520, end_ms: 880 },
      { word: "pegal?", start_ms: 920, end_ms: 1400 },
    ],
  },
  scenes: [
    {
      scene_id: "sc_01",
      template: "hook_title_card",
      start_ms: 0,
      duration_ms: 3000,
      narration_segment: "Kenapa otot terasa pegal dua hari setelah latihan?",
      visual_prompt: "Cool carbon editorial studio backdrop with soft cerulean rim lighting",
      background_asset_id: null,
      character_layer: null,
      overlay: {
        headline: "Kenapa Otot Pegal?",
        stat_value: null,
        badge: "FAKTA",
      },
      camera_motion: "slow_push_in",
      transition_out: "crossfade",
    },
  ],
};

const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="MotiveboxVideo"
      component={MotiveboxComposition as unknown as React.FC<Record<string, unknown>>}
      durationInFrames={90}
      fps={30}
      width={1080}
      height={1920}
      defaultProps={
        {
          document: DEFAULT_SAMPLE_DOC,
          assetUrls: {},
          includeAudioPreview: false,
        } satisfies MotiveboxCompositionProps
      }
      calculateMetadata={({ props }: { props: Record<string, unknown> }) => {
        const typed = props as unknown as MotiveboxCompositionProps;
        const doc = typed.document ?? DEFAULT_SAMPLE_DOC;
        return {
          durationInFrames: calculateDurationInFrames(doc),
          fps: doc.canvas.fps,
          width: doc.canvas.width,
          height: doc.canvas.height,
        };
      }}
    />
  );
};

registerRoot(RemotionRoot);
