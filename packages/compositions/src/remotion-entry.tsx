import React from "react";
import { Composition, continueRender, delayRender, registerRoot } from "remotion";
import type { SceneDocumentV1 } from "@motivebox/contracts";
import "./fonts.js";
import { FONT_PAIRINGS } from "./fontPairings.js";
import { MotiveboxComposition, type MotiveboxCompositionProps } from "./MotiveboxComposition.js";
import { calculateDurationInFrames } from "./motion.js";
import { ThumbnailComposition, type ThumbnailProps } from "./ThumbnailComposition.js";

// Text measured or captured before its font arrives would be set in a fallback face.
const fontsReady = delayRender("Loading fonts");
const faces = new Set(FONT_PAIRINGS.flatMap((p) => [p.display, p.body]));
void Promise.allSettled([...faces].map((face) => document.fonts.load(`600 48px ${face}`))).then(
  () => continueRender(fontsReady)
);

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

const metadataOf = (doc: SceneDocumentV1) => ({
  durationInFrames: calculateDurationInFrames(doc),
  fps: doc.canvas.fps,
  width: doc.canvas.width,
  height: doc.canvas.height,
});

const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="MotiveboxThumbnail"
        component={ThumbnailComposition as unknown as React.FC<Record<string, unknown>>}
        durationInFrames={90}
        fps={30}
        width={1920}
        height={1080}
        defaultProps={
          {
            document: DEFAULT_SAMPLE_DOC,
            assetUrls: {},
            design: {
              scene_id: "sc_01",
              at_ms: 0,
              text: "Not lactic acid",
              accent_words: "",
              layout: "left",
            },
          } satisfies ThumbnailProps
        }
        calculateMetadata={({ props }: { props: Record<string, unknown> }) =>
          metadataOf((props as unknown as ThumbnailProps).document)
        }
      />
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
          return metadataOf(typed.document ?? DEFAULT_SAMPLE_DOC);
        }}
      />
    </>
  );
};

registerRoot(RemotionRoot);
