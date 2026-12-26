import React from "react";
import { AbsoluteFill, useVideoConfig } from "remotion";
import type { SceneDocumentV1, SceneSpec, StyleTokens } from "@motivebox/contracts";
import { fitFontSize, type Box } from "./layout.js";
import { FootageLookContext } from "./footageLook.js";
import { getReadableInk, sceneTokens } from "./motion.js";
import { SceneTemplateRenderer } from "./templates/index.js";
import { resolveBackground, SceneFrame } from "./templates/SceneFrame.js";

export interface ThumbnailDesign {
  scene_id: string;
  /** The moment within the scene, which is the frame that is drawn. */
  at_ms: number;
  text: string;
  /** The words that stand on the accent color. */
  accent_words?: string;
  /** Where the words stand. On an upright picture `left` and `right` both mean on top. */
  layout: "left" | "right" | "bottom" | "bare";
}

export interface ThumbnailProps {
  /** An episode with only the scene of the design. */
  document: SceneDocumentV1;
  assetUrls: Record<string, string>;
  design: ThumbnailDesign;
}

/** How far the picture moves away from the words, as a part of the width. */
const SHIFT = 0.22;
const LINE_HEIGHT = 1.2;

const wordForm = (word: string) => word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** The picture of a scene, without the words and the shade it has in the video. */
const Picture: React.FC<ThumbnailProps & { scene: SceneSpec }> = ({
  scene,
  document,
  assetUrls,
}) => {
  const { style_tokens: styleTokens, captions } = document;
  const background = resolveBackground(scene, assetUrls);
  const drawn =
    scene.custom || scene.template === "split_compare" || scene.template === "character_explain";
  if (background && !drawn) {
    return (
      <SceneFrame scene={scene} styleTokens={styleTokens} background={background} shaded={false} />
    );
  }
  // A comparison is made of words, so it keeps them.
  const quiet: SceneSpec = {
    ...scene,
    overlay: null,
    narration_segment: "",
    framed: false,
    template: scene.template === "character_explain" ? scene.template : "illustrated_pan",
  };
  return (
    <SceneTemplateRenderer
      scene={scene.custom || scene.template === "split_compare" ? scene : quiet}
      styleTokens={styleTokens}
      assetUrls={assetUrls}
      words={captions.words}
      world={document.world}
    />
  );
};

/** A frame of the episode with a few large words, made to be read at the size of a stamp. */
export const ThumbnailComposition: React.FC<ThumbnailProps> = ({ document, assetUrls, design }) => {
  const { width, height } = useVideoConfig();
  const scene = document.scenes[0];
  const text = design.text.trim();
  const layout = text ? design.layout : "bare";
  const upright = height > width;
  const tokens = sceneTokens({ ...scene, framed: false }, document.style_tokens);
  const { surface_color: surface } = tokens;

  const beside = !upright && (layout === "left" || layout === "right");
  const shift = beside ? (layout === "left" ? SHIFT : -SHIFT) * width : 0;
  const box: Box = beside
    ? {
        left: layout === "left" ? width * 0.05 : width * 0.47,
        top: height * 0.08,
        width: width * 0.48,
        height: height * 0.84,
      }
    : layout === "bottom"
      ? {
          left: width * 0.05,
          top: height * (upright ? 0.5 : 0.44),
          // YouTube puts the length in the corner on the right.
          width: width * (upright ? 0.9 : 0.8),
          height: height * (upright ? 0.24 : 0.48),
        }
      : { left: width * 0.07, top: height * 0.13, width: width * 0.86, height: height * 0.32 };
  const shade = beside
    ? `linear-gradient(${layout === "left" ? 90 : 270}deg, ${surface} 0%, ${surface} 26%, ${surface}D9 42%, ${surface}00 72%)`
    : layout === "bottom"
      ? `linear-gradient(0deg, ${surface}F2 0%, ${surface}E0 28%, ${surface}00 72%)`
      : `linear-gradient(180deg, ${surface}F2 0%, ${surface}E0 30%, ${surface}00 62%)`;

  return (
    <AbsoluteFill style={{ backgroundColor: surface, overflow: "hidden" }}>
      <AbsoluteFill style={{ transform: `translateX(${shift}px)` }}>
        <FootageLookContext value={document.footage_look}>
          <Picture document={document} assetUrls={assetUrls} design={design} scene={scene} />
        </FootageLookContext>
      </AbsoluteFill>
      {layout === "bare" ? null : (
        <>
          <AbsoluteFill style={{ background: shade }} />
          <Words
            text={text}
            accentWords={design.accent_words ?? ""}
            box={box}
            tokens={tokens}
            align={beside ? "center" : layout === "bottom" ? "flex-end" : "flex-start"}
          />
        </>
      )}
    </AbsoluteFill>
  );
};

const Words: React.FC<{
  text: string;
  accentWords: string;
  box: Box;
  tokens: StyleTokens;
  align: "center" | "flex-end" | "flex-start";
}> = ({ text, accentWords, box, tokens, align }) => {
  // The colored words have a margin of their own.
  const room = { width: box.width * 0.9, height: box.height };
  const size = fitFontSize(text, room, { min: 72, max: 260, lineHeight: LINE_HEIGHT });
  const accent = new Set(accentWords.split(/\s+/).map(wordForm).filter(Boolean));
  // Neighbours in the accent color share one bar.
  const runs: Array<{ words: string[]; colored: boolean }> = [];
  for (const word of text.split(/\s+/)) {
    const colored = accent.has(wordForm(word));
    const last = runs.at(-1);
    if (last?.colored === colored) last.words.push(word);
    else runs.push({ words: [word], colored });
  }
  return (
    <div
      style={{
        position: "absolute",
        ...box,
        display: "flex",
        flexDirection: "column",
        justifyContent: align,
      }}
    >
      <div
        style={{
          fontFamily: tokens.font_display,
          fontSize: size,
          fontWeight: 800,
          lineHeight: LINE_HEIGHT,
          letterSpacing: "-0.04em",
          color: tokens.text_primary,
        }}
      >
        {runs.map(({ words, colored }, i) => (
          <React.Fragment key={i}>
            <span
              style={
                colored
                  ? {
                      backgroundColor: tokens.brand_accent,
                      color: getReadableInk(tokens.brand_accent),
                      padding: "0 0.1em",
                      // Every line of the bar has its own two ends.
                      WebkitBoxDecorationBreak: "clone",
                      boxDecorationBreak: "clone",
                    }
                  : undefined
              }
            >
              {words.join(" ")}
            </span>{" "}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
};
