import React from "react";
import { AbsoluteFill, Img, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { CharacterPosition, SceneSpec, StyleTokens } from "@motivebox/contracts";
import {
  formatAnimatedStat,
  getReadableInk,
  parseStatValue,
  splitComparisonPair,
} from "../motion.js";
import { SceneFrame } from "./SceneFrame.js";

export interface TemplateSceneProps {
  scene: SceneSpec;
  styleTokens: StyleTokens;
  assetUrls: Record<string, string>;
}

const EditorialBadge: React.FC<{ text: string; accent: string; font: string }> = ({
  text,
  accent,
  font,
}) => (
  <div
    style={{
      display: "inline-flex",
      alignItems: "center",
      gap: 10,
      padding: "10px 22px",
      borderRadius: 9999,
      backgroundColor: accent,
      color: getReadableInk(accent),
      fontFamily: font,
      fontSize: 28,
      fontWeight: 700,
      letterSpacing: "0.06em",
      textTransform: "uppercase",
      boxShadow: "0 8px 24px rgba(0,0,0,0.28)",
    }}
  >
    {text}
  </div>
);

function characterAlignment(position: CharacterPosition): React.CSSProperties {
  switch (position) {
    case "bottom_left":
      return { justifyContent: "flex-start", alignItems: "flex-end", paddingLeft: 48 };
    case "bottom_right":
      return { justifyContent: "flex-end", alignItems: "flex-end", paddingRight: 48 };
    case "center_stage":
      return { justifyContent: "center", alignItems: "center" };
    case "bottom_center":
    default:
      return { justifyContent: "center", alignItems: "flex-end" };
  }
}

/**
 * 1. HookTitleCard — High-impact animated opening hook with kinetic typography and modular frame motif.
 */
export const HookTitleCard: React.FC<TemplateSceneProps> = ({ scene, styleTokens, assetUrls }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const enter = spring({ frame, fps, config: { damping: 16, stiffness: 180, mass: 0.8 } });
  const badgeEnter = spring({
    frame: Math.max(0, frame - 4),
    fps,
    config: { damping: 18, stiffness: 200 },
  });
  const translateY = interpolate(enter, [0, 1], [48, 0]);

  const bgUrl = scene.background_asset_id ? assetUrls[scene.background_asset_id] : undefined;
  const headline = scene.overlay?.headline || scene.narration_segment;

  return (
    <SceneFrame scene={scene} styleTokens={styleTokens} backgroundUrl={bgUrl}>
      <AbsoluteFill
        style={{
          padding: "140px 76px 360px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          gap: 32,
        }}
      >
        {scene.overlay?.badge ? (
          <div style={{ opacity: badgeEnter, transform: `translateY(${(1 - badgeEnter) * 20}px)` }}>
            <EditorialBadge
              text={scene.overlay.badge}
              accent={styleTokens.brand_accent}
              font={styleTokens.font_display}
            />
          </div>
        ) : null}

        <div
          style={{
            borderLeft: `8px solid ${styleTokens.highlight_accent}`,
            paddingLeft: 32,
            opacity: enter,
            transform: `translateY(${translateY.toFixed(2)}px)`,
          }}
        >
          <h1
            style={{
              margin: 0,
              fontFamily: styleTokens.font_display,
              fontSize: 82,
              lineHeight: 1.08,
              fontWeight: 800,
              letterSpacing: "-0.03em",
              color: styleTokens.text_primary,
              textShadow: "0 6px 28px rgba(0, 0, 0, 0.45)",
            }}
          >
            {headline}
          </h1>
        </div>
      </AbsoluteFill>
    </SceneFrame>
  );
};

/**
 * 2. CharacterExplain — Layered character sprite with smooth entrance & subtle idle float.
 */
export const CharacterExplain: React.FC<TemplateSceneProps> = ({
  scene,
  styleTokens,
  assetUrls,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const enter = spring({ frame, fps, config: { damping: 15, stiffness: 140, mass: 0.9 } });
  const idleFloatPx = Math.sin((frame / fps) * Math.PI * 1.4) * 7;
  const slideUp = interpolate(enter, [0, 1], [90, 0]);

  const bgUrl = scene.background_asset_id ? assetUrls[scene.background_asset_id] : undefined;
  const spriteUrl = scene.character_layer
    ? assetUrls[scene.character_layer.sprite_asset_id]
    : undefined;
  const position = scene.character_layer?.position ?? "bottom_center";

  return (
    <SceneFrame scene={scene} styleTokens={styleTokens} backgroundUrl={bgUrl}>
      {/* Top editorial header */}
      {(scene.overlay?.badge || scene.overlay?.headline) && (
        <div
          style={{
            position: "absolute",
            top: 112,
            left: 68,
            right: 68,
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-start",
            gap: 18,
            zIndex: 20,
          }}
        >
          {scene.overlay?.badge ? (
            <EditorialBadge
              text={scene.overlay.badge}
              accent={styleTokens.brand_accent}
              font={styleTokens.font_display}
            />
          ) : null}
          {scene.overlay?.headline ? (
            <div
              style={{
                backgroundColor: "rgba(14, 16, 21, 0.72)",
                border: "1px solid rgba(255,255,255,0.14)",
                borderRadius: 20,
                padding: "20px 28px",
                fontFamily: styleTokens.font_display,
                fontSize: 48,
                fontWeight: 700,
                lineHeight: 1.18,
                color: styleTokens.text_primary,
              }}
            >
              {scene.overlay.headline}
            </div>
          ) : null}
        </div>
      )}

      {/* Character sprite stage */}
      <AbsoluteFill
        style={{
          display: "flex",
          paddingBottom: 240,
          ...characterAlignment(position),
        }}
      >
        {spriteUrl ? (
          <Img
            src={spriteUrl}
            style={{
              maxHeight: "62%",
              maxWidth: "82%",
              objectFit: "contain",
              opacity: enter,
              transform: `translateY(${(slideUp + idleFloatPx).toFixed(2)}px)`,
              filter: "drop-shadow(0 18px 36px rgba(0, 0, 0, 0.45))",
            }}
          />
        ) : (
          <div
            style={{
              width: 340,
              height: 420,
              borderRadius: 28,
              border: `2px dashed ${styleTokens.brand_accent}`,
              backgroundColor: "rgba(14,16,21,0.55)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontFamily: styleTokens.font_display,
              fontSize: 28,
              color: styleTokens.text_primary,
              opacity: enter,
              transform: `translateY(${(slideUp + idleFloatPx).toFixed(2)}px)`,
            }}
          >
            {scene.character_layer?.expression ?? "Character Stage"}
          </div>
        )}
      </AbsoluteFill>
    </SceneFrame>
  );
};

/**
 * 3. SplitCompare — Side-by-side or stacked editorial comparison (Myth vs. Fact / Before vs. After).
 */
export const SplitCompare: React.FC<TemplateSceneProps> = ({ scene, styleTokens, assetUrls }) => {
  const frame = useCurrentFrame();
  const { fps, width } = useVideoConfig();

  const leftSpring = spring({ frame, fps, config: { damping: 16, stiffness: 170 } });
  const rightSpring = spring({
    frame: Math.max(0, frame - 8),
    fps,
    config: { damping: 16, stiffness: 170 },
  });

  const bgUrl = scene.background_asset_id ? assetUrls[scene.background_asset_id] : undefined;
  const { left, right } = splitComparisonPair(scene);
  const isVertical = width <= 1200;
  const rightCardInk = getReadableInk(styleTokens.brand_accent);
  const rightCardEyebrow =
    rightCardInk === "#07121C" ? "rgba(7, 18, 28, 0.72)" : "rgba(255, 255, 255, 0.85)";

  return (
    <SceneFrame scene={scene} styleTokens={styleTokens} backgroundUrl={bgUrl}>
      <AbsoluteFill
        style={{
          padding: isVertical ? "140px 64px 360px" : "100px 96px 220px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          gap: 28,
        }}
      >
        {scene.overlay?.badge ? (
          <div>
            <EditorialBadge
              text={scene.overlay.badge}
              accent={styleTokens.brand_accent}
              font={styleTokens.font_display}
            />
          </div>
        ) : null}

        <div
          style={{
            display: "flex",
            flexDirection: isVertical ? "column" : "row",
            gap: 24,
            alignItems: "stretch",
          }}
        >
          <div
            style={{
              flex: 1,
              backgroundColor: "rgba(12, 14, 18, 0.84)",
              border: "1px solid rgba(255, 255, 255, 0.14)",
              borderRadius: 24,
              padding: "36px 32px",
              opacity: leftSpring,
              transform: `translateX(${interpolate(leftSpring, [0, 1], [-40, 0]).toFixed(2)}px)`,
            }}
          >
            <div
              style={{
                fontFamily: styleTokens.font_display,
                fontSize: 24,
                fontWeight: 700,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                color: "rgba(255,255,255,0.65)",
                marginBottom: 14,
              }}
            >
              01
            </div>
            <div
              style={{
                fontFamily: styleTokens.font_display,
                fontSize: 48,
                fontWeight: 700,
                lineHeight: 1.18,
                color: styleTokens.text_primary,
              }}
            >
              {left}
            </div>
          </div>

          <div
            style={{
              flex: 1,
              backgroundColor: styleTokens.brand_accent,
              border: `2px solid ${styleTokens.highlight_accent}`,
              borderRadius: 24,
              padding: "36px 32px",
              opacity: rightSpring,
              transform: `translateX(${interpolate(rightSpring, [0, 1], [40, 0]).toFixed(2)}px)`,
              boxShadow: "0 20px 44px rgba(0, 0, 0, 0.35)",
            }}
          >
            <div
              style={{
                fontFamily: styleTokens.font_display,
                fontSize: 24,
                fontWeight: 700,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                color: rightCardEyebrow,
                marginBottom: 14,
              }}
            >
              02
            </div>
            <div
              style={{
                fontFamily: styleTokens.font_display,
                fontSize: 48,
                fontWeight: 800,
                lineHeight: 1.18,
                color: rightCardInk,
              }}
            >
              {right}
            </div>
          </div>
        </div>
      </AbsoluteFill>
    </SceneFrame>
  );
};

/**
 * 4. KineticStatCallout — Animated numeric counter with editorial highlight badge.
 */
export const KineticStatCallout: React.FC<TemplateSceneProps> = ({
  scene,
  styleTokens,
  assetUrls,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const countProgress = spring({
    frame,
    fps,
    config: { damping: 20, stiffness: 120, mass: 1 },
  });
  const bgUrl = scene.background_asset_id ? assetUrls[scene.background_asset_id] : undefined;
  const parsed = parseStatValue(scene.overlay?.stat_value || "100%");
  const displayStat = formatAnimatedStat(parsed, countProgress);

  return (
    <SceneFrame scene={scene} styleTokens={styleTokens} backgroundUrl={bgUrl}>
      <AbsoluteFill
        style={{
          padding: "140px 72px 360px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "center",
          textAlign: "center",
          gap: 28,
        }}
      >
        {scene.overlay?.badge ? (
          <EditorialBadge
            text={scene.overlay.badge}
            accent={styleTokens.highlight_accent}
            font={styleTokens.font_display}
          />
        ) : null}

        <div
          style={{
            backgroundColor: "rgba(14, 16, 21, 0.80)",
            border: `2px solid ${styleTokens.brand_accent}`,
            borderRadius: 28,
            padding: "44px 56px",
            boxShadow: "0 24px 60px rgba(0,0,0,0.45)",
            transform: `scale(${interpolate(countProgress, [0, 1], [0.9, 1]).toFixed(4)})`,
          }}
        >
          <div
            style={{
              fontFamily: styleTokens.font_display,
              fontSize: 132,
              fontWeight: 800,
              lineHeight: 1,
              letterSpacing: "-0.04em",
              color: styleTokens.highlight_accent,
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {displayStat}
          </div>
          {scene.overlay?.headline ? (
            <div
              style={{
                marginTop: 22,
                fontFamily: styleTokens.font_body,
                fontSize: 40,
                fontWeight: 600,
                lineHeight: 1.25,
                color: styleTokens.text_primary,
                maxWidth: 760,
              }}
            >
              {scene.overlay.headline}
            </div>
          ) : null}
        </div>
      </AbsoluteFill>
    </SceneFrame>
  );
};

/**
 * 5. IllustratedPan — Full-bleed artwork with controlled camera motion and minimal editorial chrome.
 */
export const IllustratedPan: React.FC<TemplateSceneProps> = ({ scene, styleTokens, assetUrls }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const fade = spring({ frame, fps, config: { damping: 20, stiffness: 160 } });
  const bgUrl = scene.background_asset_id ? assetUrls[scene.background_asset_id] : undefined;

  return (
    <SceneFrame scene={scene} styleTokens={styleTokens} backgroundUrl={bgUrl}>
      {(scene.overlay?.badge || scene.overlay?.headline) && (
        <div
          style={{
            position: "absolute",
            top: 112,
            left: 68,
            right: 68,
            opacity: fade,
            transform: `translateY(${interpolate(fade, [0, 1], [16, 0]).toFixed(2)}px)`,
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-start",
            gap: 14,
          }}
        >
          {scene.overlay?.badge ? (
            <EditorialBadge
              text={scene.overlay.badge}
              accent={styleTokens.brand_accent}
              font={styleTokens.font_display}
            />
          ) : null}
          {scene.overlay?.headline ? (
            <div
              style={{
                fontFamily: styleTokens.font_display,
                fontSize: 46,
                fontWeight: 700,
                lineHeight: 1.2,
                color: styleTokens.text_primary,
                textShadow: "0 4px 20px rgba(0, 0, 0, 0.55)",
              }}
            >
              {scene.overlay.headline}
            </div>
          ) : null}
        </div>
      )}
    </SceneFrame>
  );
};

/**
 * 6. OutroCta — Clean branded closing card with modular container frame motif.
 */
export const OutroCta: React.FC<TemplateSceneProps> = ({ scene, styleTokens, assetUrls }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const reveal = spring({ frame, fps, config: { damping: 16, stiffness: 160 } });
  const bgUrl = scene.background_asset_id ? assetUrls[scene.background_asset_id] : undefined;

  return (
    <SceneFrame scene={scene} styleTokens={styleTokens} backgroundUrl={bgUrl}>
      <AbsoluteFill
        style={{
          padding: "160px 76px 320px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "center",
          textAlign: "center",
        }}
      >
        <div
          style={{
            width: "100%",
            maxWidth: 820,
            borderRadius: 28,
            border: `2px solid ${styleTokens.brand_accent}`,
            backgroundColor: "rgba(14, 16, 21, 0.86)",
            padding: "56px 48px",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 28,
            opacity: reveal,
            transform: `scale(${interpolate(reveal, [0, 1], [0.94, 1]).toFixed(4)})`,
            boxShadow: "0 28px 72px rgba(0, 0, 0, 0.5)",
          }}
        >
          {/* Modular nested-frame accent motif */}
          <div
            style={{
              width: 68,
              height: 68,
              borderRadius: 18,
              border: `4px solid ${styleTokens.brand_accent}`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <div
              style={{
                width: 28,
                height: 28,
                borderRadius: 8,
                backgroundColor: styleTokens.highlight_accent,
              }}
            />
          </div>

          <h2
            style={{
              margin: 0,
              fontFamily: styleTokens.font_display,
              fontSize: 64,
              fontWeight: 800,
              lineHeight: 1.12,
              letterSpacing: "-0.025em",
              color: styleTokens.text_primary,
            }}
          >
            {scene.overlay?.headline || scene.narration_segment}
          </h2>

          {scene.overlay?.badge ? (
            <EditorialBadge
              text={scene.overlay.badge}
              accent={styleTokens.brand_accent}
              font={styleTokens.font_display}
            />
          ) : null}
        </div>
      </AbsoluteFill>
    </SceneFrame>
  );
};

/**
 * 7. MotionCanvasScene — Full-stage LLM-authored declarative vector animation canvas
 * with clean top editorial badge & headline framing.
 */
export const MotionCanvasScene: React.FC<TemplateSceneProps> = ({
  scene,
  styleTokens,
  assetUrls,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = spring({ frame, fps, config: { damping: 18, stiffness: 180 } });
  const bgUrl = scene.background_asset_id ? assetUrls[scene.background_asset_id] : undefined;

  return (
    <SceneFrame scene={scene} styleTokens={styleTokens} backgroundUrl={bgUrl}>
      <AbsoluteFill
        style={{
          padding: "130px 72px 360px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "flex-start",
          alignItems: "flex-start",
          gap: 18,
          pointerEvents: "none",
        }}
      >
        {scene.overlay?.badge ? (
          <div style={{ opacity: enter }}>
            <EditorialBadge
              text={scene.overlay.badge}
              accent={styleTokens.brand_accent}
              font={styleTokens.font_display}
            />
          </div>
        ) : null}

        {scene.overlay?.headline ? (
          <h2
            style={{
              margin: 0,
              fontFamily: styleTokens.font_display,
              fontSize: 54,
              fontWeight: 800,
              lineHeight: 1.12,
              letterSpacing: "-0.025em",
              color: styleTokens.text_primary,
              opacity: enter,
              transform: `translateY(${((1 - enter) * 24).toFixed(2)}px)`,
            }}
          >
            {scene.overlay.headline}
          </h2>
        ) : null}
      </AbsoluteFill>
    </SceneFrame>
  );
};

export const SceneTemplateRenderer: React.FC<TemplateSceneProps> = (props) => {
  switch (props.scene.template) {
    case "hook_title_card":
      return <HookTitleCard {...props} />;
    case "character_explain":
      return <CharacterExplain {...props} />;
    case "split_compare":
      return <SplitCompare {...props} />;
    case "kinetic_stat_callout":
      return <KineticStatCallout {...props} />;
    case "illustrated_pan":
      return <IllustratedPan {...props} />;
    case "outro_cta":
      return <OutroCta {...props} />;
    case "motion_canvas":
      return <MotionCanvasScene {...props} />;
  }
};
