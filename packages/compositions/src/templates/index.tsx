import React, { useCallback, useState } from "react";
import { Easing, Img, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type {
  CharacterPosition,
  CustomScene,
  SceneSpec,
  StyleTokens,
  WordCue,
  World,
} from "@motivebox/contracts";
import { CustomSceneLayer } from "../custom/CustomSceneLayer.js";
import { MotionCanvas } from "../MotionCanvas.js";
import { countLines, fitFontSize, framedPicture, resolveStage, type Box } from "../layout.js";
import {
  formatAnimatedStat,
  getReadableInk,
  mixHex,
  parseStatValue,
  sceneTokens,
  splitComparisonPair,
} from "../motion.js";
import { Entrance, resolveBackground, SceneFrame, SpokenWords } from "./SceneFrame.js";

export interface TemplateSceneProps {
  scene: SceneSpec;
  styleTokens: StyleTokens;
  assetUrls: Record<string, string>;
  /** The narration of the episode, for scenes that move with it. */
  words?: readonly WordCue[];
  /** What the drawn scenes of the episode share. */
  world?: World | null;
  /** The scene before this one. */
  before?: SceneSpec;
  /** Has a custom scene say what is wrong with it. */
  checkCustom?: boolean;
}

const TRACKING = "-0.035em";
const LINE_HEIGHT = 1.04;

function useScene({ scene, assetUrls }: TemplateSceneProps) {
  const { width, height } = useVideoConfig();
  return {
    ...resolveStage(width, height),
    width,
    height,
    background: resolveBackground(scene, assetUrls),
    // A clip already shows what the drawing would.
    hasArt: !scene.background_clip && (scene.motion_elements?.length ?? 0) > 0,
    headline: scene.overlay?.headline?.trim() || "",
    badge: scene.overlay?.badge?.trim() || "",
  };
}

const At: React.FC<{ box: Box; children: React.ReactNode; style?: React.CSSProperties }> = ({
  box,
  children,
  style,
}) => <div style={{ position: "absolute", ...box, ...style }}>{children}</div>;

/** Words rise into place one after another, so the eye reads the line as it lands. */
const Headline: React.FC<{
  text: string;
  size: number;
  styleTokens: StyleTokens;
  color?: string;
  delay?: number;
}> = ({ text, size, styleTokens, color, delay = 0 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <div
      style={{
        fontFamily: styleTokens.font_display,
        fontSize: size,
        fontWeight: 600,
        lineHeight: LINE_HEIGHT,
        letterSpacing: TRACKING,
        color: color ?? styleTokens.text_primary,
      }}
    >
      {text.split(/\s+/).map((word, i) => {
        const enter = spring({
          frame: Math.max(0, frame - delay - i * 2),
          fps,
          config: { damping: 22, stiffness: 190, mass: 0.7 },
        });
        return (
          <React.Fragment key={i}>
            <span
              style={{
                display: "inline-block",
                opacity: Math.min(1, enter * 1.6),
                transform: `translateY(${((1 - enter) * size * 0.45).toFixed(2)}px)`,
              }}
            >
              {word}
            </span>{" "}
          </React.Fragment>
        );
      })}
    </div>
  );
};

const Kicker: React.FC<{
  text: string;
  styleTokens: StyleTokens;
  size: number;
  color?: string;
}> = ({ text, styleTokens, size, color }) => {
  const frame = useCurrentFrame();
  return (
    <div
      style={{
        fontFamily: styleTokens.font_display,
        fontSize: size,
        fontWeight: 600,
        lineHeight: 1.2,
        letterSpacing: "-0.01em",
        marginBottom: size * 0.6,
        color: color ?? styleTokens.highlight_accent,
        opacity: interpolate(frame, [0, 8], [0, 1], { extrapolateRight: "clamp" }),
      }}
    >
      {text}
    </div>
  );
};

/** Headline on top (or in a left column on wide frames) with the picture in what is left. */
function splitTextAndArt(safe: Box, vertical: boolean, headline: string, maxFont: number) {
  const textBox = vertical
    ? { width: safe.width, height: safe.height * 0.3 }
    : { width: safe.width * 0.42, height: safe.height * 0.8 };
  const size = fitFontSize(headline || " ", textBox, { min: 56, max: maxFont });
  const used = headline ? countLines(headline, size, textBox.width) * size * LINE_HEIGHT : 0;
  if (!vertical) {
    const side = safe.height;
    return {
      size,
      text: { ...safe, width: textBox.width },
      art: { left: safe.left + safe.width - side, top: safe.top, width: side, height: side },
    };
  }
  const top = safe.top + used + (used > 0 ? 40 : 0);
  return {
    size,
    text: { ...safe, height: used },
    art: { left: safe.left, top, width: safe.width, height: safe.top + safe.height - top },
  };
}

/** Opening line. Fills the frame on its own; makes room when the scene has a picture. */
export const HookTitleCard: React.FC<TemplateSceneProps> = (props) => {
  const { scene, styleTokens } = props;
  const { safe, vertical, background, hasArt, headline, badge } = useScene(props);
  const text = headline || scene.narration_segment;
  const split = splitTextAndArt(safe, vertical, text, 132);
  const soloSize = fitFontSize(
    text,
    { width: safe.width, height: safe.height * 0.72 },
    {
      min: 72,
      max: vertical ? 176 : 188,
    }
  );

  return (
    <SceneFrame scene={scene} styleTokens={styleTokens} background={background}>
      {hasArt ? (
        <>
          <At box={split.text} style={vertical ? undefined : centerColumn}>
            <Headline text={text} size={split.size} styleTokens={styleTokens} />
          </At>
          <At box={split.art}>
            <MotionCanvas elements={scene.motion_elements ?? []} styleTokens={styleTokens} />
          </At>
        </>
      ) : (
        <At box={safe} style={centerColumn}>
          {badge ? <Kicker text={badge} styleTokens={styleTokens} size={40} /> : null}
          <Headline text={text} size={soloSize} styleTokens={styleTokens} />
        </At>
      )}
    </SceneFrame>
  );
};

/** The host stands in frame and talks; the headline and an optional picture sit beside them. */
export const CharacterExplain: React.FC<TemplateSceneProps> = (props) => {
  const { scene, styleTokens, assetUrls } = props;
  const { safe, vertical, width, height, background, hasArt, headline } = useScene(props);
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const layer = scene.character_layer;
  const spriteUrl = layer ? assetUrls[layer.sprite_asset_id] : undefined;
  const enter = spring({ frame, fps, config: { damping: 20, stiffness: 120, mass: 0.9 } });
  // Breathing, not bobbing: the feet stay planted.
  const breathe = 1 + Math.sin((frame / fps) * Math.PI * 0.9) * 0.006;

  const spriteHeight = height * (vertical ? (hasArt ? 0.46 : 0.6) : 0.84);
  const position: CharacterPosition = layer?.position ?? "bottom_center";
  const beside = !vertical;
  const justify =
    position === "bottom_left"
      ? "flex-start"
      : position === "bottom_right" || beside
        ? "flex-end"
        : "center";
  const textWidth = vertical ? safe.width : safe.width * 0.46;
  const size = fitFontSize(
    headline || " ",
    { width: textWidth, height: vertical ? height * 0.17 : safe.height * (hasArt ? 0.34 : 0.8) },
    { min: 56, max: vertical ? 116 : 124 }
  );
  const headlineHeight = headline ? countLines(headline, size, textWidth) * size * LINE_HEIGHT : 0;
  const textLeft =
    !vertical && position === "bottom_left" ? safe.left + safe.width - textWidth : safe.left;
  const artTop = safe.top + headlineHeight + (headline ? 32 : 0);
  const artBottom = vertical ? height - spriteHeight - 24 : safe.top + safe.height;

  return (
    <SceneFrame scene={scene} styleTokens={styleTokens} background={background}>
      {spriteUrl ? (
        <div
          style={{
            position: "absolute",
            left: vertical ? 0 : safe.left,
            width: vertical ? width : safe.width,
            bottom: 0,
            height: spriteHeight,
            display: "flex",
            justifyContent: justify,
            alignItems: "flex-end",
          }}
        >
          <Img
            src={spriteUrl}
            style={{
              height: "100%",
              maxWidth: vertical ? "100%" : "52%",
              objectFit: "contain",
              objectPosition: "bottom",
              transformOrigin: "50% 100%",
              transform: `translateY(${((1 - enter) * 100).toFixed(2)}%) scale(${breathe.toFixed(5)})`,
            }}
          />
        </div>
      ) : null}
      {headline ? (
        <At
          box={{
            left: textLeft,
            top: safe.top,
            width: textWidth,
            height: hasArt || vertical ? headlineHeight : safe.height,
          }}
          style={hasArt || vertical ? undefined : centerColumn}
        >
          <Headline text={headline} size={size} styleTokens={styleTokens} delay={4} />
        </At>
      ) : null}
      {hasArt ? (
        <At
          box={{
            left: textLeft,
            top: artTop,
            width: textWidth,
            height: Math.max(0, artBottom - artTop),
          }}
        >
          <MotionCanvas elements={scene.motion_elements ?? []} styleTokens={styleTokens} />
        </At>
      ) : null}
    </SceneFrame>
  );
};

/** Two claims split the whole frame. The accent half slides in as the answer to the first. */
export const SplitCompare: React.FC<TemplateSceneProps> = (props) => {
  const { scene, styleTokens } = props;
  const { safe, vertical, width, height, background } = useScene(props);
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { left, right } = splitComparisonPair(scene);
  // Let the first claim be read before the second one covers its half.
  const delay = Math.min(
    Math.round(fps * 0.7),
    Math.round((scene.duration_ms / 1000) * fps * 0.25)
  );
  const slide = interpolate(frame, [delay, delay + 14], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  const ink = getReadableInk(styleTokens.brand_accent);
  const middle = vertical ? safe.top + safe.height * 0.46 : width / 2;
  const half = vertical
    ? { width: safe.width, height: safe.height * 0.38 }
    : { width: width / 2 - safe.left * 1.6, height: safe.height };

  const claim = (raw: string, color: string, labelColor: string, wait: number) => {
    const [, label, body] = /^([^:]{2,18}):\s*(.+)$/.exec(raw) ?? [null, "", raw];
    return (
      <>
        {label ? (
          <Kicker text={label} styleTokens={styleTokens} size={40} color={labelColor} />
        ) : null}
        <Headline
          text={body}
          size={fitFontSize(
            body,
            { width: half.width, height: half.height * 0.78 },
            { min: 56, max: 136 }
          )}
          styleTokens={styleTokens}
          color={color}
          delay={wait}
        />
      </>
    );
  };

  return (
    <SceneFrame scene={scene} styleTokens={styleTokens} background={background}>
      <At
        box={{ left: safe.left, top: safe.top, ...half }}
        style={vertical ? undefined : centerColumn}
      >
        {claim(
          left,
          styleTokens.text_primary,
          mixHex(styleTokens.surface_color, styleTokens.text_primary, 0.66),
          0
        )}
      </At>
      <div
        style={{
          position: "absolute",
          left: vertical ? 0 : middle,
          top: vertical ? middle : 0,
          right: 0,
          bottom: 0,
          backgroundColor: styleTokens.brand_accent,
          textShadow: "none",
          transform: vertical
            ? `translateY(${((1 - slide) * 100).toFixed(2)}%)`
            : `translateX(${((1 - slide) * 100).toFixed(2)}%)`,
        }}
      >
        <At
          box={
            vertical
              ? { left: safe.left, top: height * 0.04, ...half }
              : { left: safe.left * 0.8, top: safe.top, ...half }
          }
          style={vertical ? undefined : centerColumn}
        >
          {claim(right, ink, ink, delay + 6)}
        </At>
      </div>
    </SceneFrame>
  );
};

/** One number, as large as the frame allows. Percentages also draw their share of a full bar. */
export const KineticStatCallout: React.FC<TemplateSceneProps> = (props) => {
  const { scene, styleTokens } = props;
  const { safe, vertical, background, hasArt, headline, badge } = useScene(props);
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const raw = scene.overlay?.stat_value?.trim() || headline || scene.narration_segment;
  const parsed = parseStatValue(raw);
  const progress = interpolate(frame, [0, fps * 0.9], [0, 1], {
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  const share =
    parsed.targetNumber !== null && parsed.suffix.trim().startsWith("%")
      ? Math.min(100, parsed.targetNumber) / 100
      : null;
  const caption = scene.overlay?.stat_value?.trim() ? headline : "";
  const column = vertical || !hasArt ? safe.width : safe.width * 0.46;
  const statSize = fitFontSize(
    raw,
    { width: column, height: safe.height * 0.36 },
    {
      min: 96,
      max: vertical ? 420 : 400,
      lineHeight: 0.95,
    }
  );
  const capSize = fitFontSize(
    caption || " ",
    { width: column, height: safe.height * 0.24 },
    {
      min: 48,
      max: 84,
    }
  );
  const textHeight = safe.height * (hasArt && vertical ? 0.46 : 1);

  return (
    <SceneFrame scene={scene} styleTokens={styleTokens} background={background}>
      <At
        box={{ left: safe.left, top: safe.top, width: column, height: textHeight }}
        style={centerColumn}
      >
        {badge ? <Kicker text={badge} styleTokens={styleTokens} size={40} /> : null}
        <div
          style={{
            fontFamily: styleTokens.font_display,
            fontSize: statSize,
            fontWeight: 600,
            lineHeight: 0.95,
            letterSpacing: "-0.055em",
            fontVariantNumeric: "tabular-nums",
            color: styleTokens.brand_accent,
          }}
        >
          {progress >= 1 || parsed.targetNumber === null ? (
            raw
          ) : (
            <>
              {/* Holds the room of the last figure, so the lines do not break anew while it counts. */}
              <span style={{ display: "inline-grid" }}>
                <span style={{ gridArea: "1 / 1", visibility: "hidden" }}>
                  {formatAnimatedStat({ ...parsed, suffix: "" }, 1)}
                </span>
                <span style={{ gridArea: "1 / 1" }}>
                  {formatAnimatedStat({ ...parsed, suffix: "" }, progress)}
                </span>
              </span>
              {parsed.suffix}
            </>
          )}
        </div>
        {share !== null ? (
          <div
            style={{
              height: 28,
              marginTop: 48,
              backgroundColor: mixHex(styleTokens.surface_color, styleTokens.text_primary, 0.16),
            }}
          >
            <div
              style={{
                height: "100%",
                width: `${(share * progress * 100).toFixed(2)}%`,
                backgroundColor: styleTokens.brand_accent,
              }}
            />
          </div>
        ) : null}
        {caption ? (
          <div style={{ marginTop: 44 }}>
            <Headline text={caption} size={capSize} styleTokens={styleTokens} delay={8} />
          </div>
        ) : null}
      </At>
      {hasArt ? (
        <At
          box={
            vertical
              ? {
                  left: safe.left,
                  top: safe.top + textHeight + 24,
                  width: safe.width,
                  height: safe.height - textHeight - 24,
                }
              : {
                  left: safe.left + safe.width - safe.height,
                  top: safe.top,
                  width: safe.height,
                  height: safe.height,
                }
          }
        >
          <MotionCanvas elements={scene.motion_elements ?? []} styleTokens={styleTokens} />
        </At>
      ) : null}
    </SceneFrame>
  );
};

/** The picture leads and the headline annotates it. Also used for diagrams (`motion_canvas`). */
const PictureScene: React.FC<TemplateSceneProps & { maxFont: number }> = ({
  maxFont,
  ...props
}) => {
  const { scene, styleTokens } = props;
  const { safe, vertical, background, hasArt, headline } = useScene(props);
  const text = headline || (hasArt || background ? "" : scene.narration_segment);
  const split = splitTextAndArt(safe, vertical, text, maxFont);
  const soloSize = fitFontSize(
    text || " ",
    { width: safe.width, height: safe.height * 0.7 },
    {
      min: 64,
      max: 148,
    }
  );
  const solo = !hasArt && !background;

  return (
    <SceneFrame scene={scene} styleTokens={styleTokens} background={background}>
      {text ? (
        <At box={solo ? safe : split.text} style={solo || !vertical ? centerColumn : undefined}>
          <Headline text={text} size={solo ? soloSize : split.size} styleTokens={styleTokens} />
        </At>
      ) : null}
      {hasArt ? (
        <At box={split.art}>
          <MotionCanvas elements={scene.motion_elements ?? []} styleTokens={styleTokens} />
        </At>
      ) : null}
    </SceneFrame>
  );
};

export const IllustratedPan: React.FC<TemplateSceneProps> = (props) => (
  <PictureScene {...props} maxFont={88} />
);

export const MotionCanvasScene: React.FC<TemplateSceneProps> = (props) => (
  <PictureScene {...props} maxFont={108} />
);

/** Closing card: the accent takes the whole frame, so the ending is unmistakable. */
export const OutroCta: React.FC<TemplateSceneProps> = (props) => {
  const { scene, styleTokens } = props;
  const { safe, vertical, background, hasArt, headline, badge } = useScene(props);
  const text = headline || scene.narration_segment;
  const ink = getReadableInk(styleTokens.brand_accent);
  // Footage fills the frame instead of the accent.
  const filmed = scene.background_clip?.filmed && background;
  const closing: StyleTokens = filmed
    ? styleTokens
    : {
        ...styleTokens,
        preset: "editorial_2d",
        surface_color: styleTokens.brand_accent,
        text_primary: ink,
        brand_accent: ink,
        highlight_accent: ink,
      };
  const split = splitTextAndArt(safe, vertical, text, 132);
  const size = hasArt
    ? split.size
    : fitFontSize(text, { width: safe.width, height: safe.height * 0.66 }, { min: 72, max: 168 });

  return (
    <SceneFrame scene={scene} styleTokens={closing} background={background}>
      <At box={hasArt ? split.text : safe} style={hasArt && vertical ? undefined : centerColumn}>
        <Headline text={text} size={size} styleTokens={closing} />
        {badge && !hasArt ? (
          <div style={{ marginTop: 40 }}>
            <Kicker text={badge} styleTokens={closing} size={48} />
          </div>
        ) : null}
      </At>
      {hasArt ? (
        <At box={split.art}>
          <MotionCanvas elements={scene.motion_elements ?? []} styleTokens={closing} />
        </At>
      ) : null}
    </SceneFrame>
  );
};

/**
 * An upright scene around a wide picture: the type on top, then the picture with most of its width,
 * then the captions. Filling the screen would leave a third of the picture.
 */
const FramedScene: React.FC<TemplateSceneProps> = (props) => {
  const { scene, styleTokens } = props;
  const { safe, width, height, background, headline, badge } = useScene(props);
  const stat = scene.overlay?.stat_value?.trim() || "";
  const statSize = stat
    ? fitFontSize(stat, { width: safe.width, height: 210 }, { min: 96, max: 200 })
    : 0;
  const size = headline
    ? fitFontSize(
        headline,
        { width: safe.width, height: height * (stat ? 0.08 : 0.15) },
        { min: 52, max: stat ? 64 : 100 }
      )
    : 0;
  const badgeSize = badge && !stat ? 40 : 0;
  const lines = headline ? countLines(headline, size, safe.width) : 0;
  // A kicker is 1.2 of its size high, with 0.6 below it.
  const textHeight = badgeSize * 1.8 + statSize * LINE_HEIGHT + lines * size * LINE_HEIGHT;
  return (
    <SceneFrame
      scene={scene}
      styleTokens={styleTokens}
      background={background}
      pictureBox={framedPicture(width, height, textHeight)}
    >
      <At box={{ ...safe, height: textHeight }}>
        {badgeSize ? <Kicker text={badge} styleTokens={styleTokens} size={badgeSize} /> : null}
        {stat ? (
          <Headline
            text={stat}
            size={statSize}
            styleTokens={styleTokens}
            color={styleTokens.highlight_accent}
          />
        ) : null}
        {headline ? <Headline text={headline} size={size} styleTokens={styleTokens} /> : null}
      </At>
    </SceneFrame>
  );
};

const centerColumn: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  justifyContent: "center",
};

export const SceneTemplateRenderer: React.FC<TemplateSceneProps> = (given) => {
  const props = { ...given, styleTokens: sceneTokens(given.scene, given.styleTokens) };
  const { custom } = props.scene;
  return (
    <SpokenWords.Provider value={props.words ?? NO_WORDS}>
      <Entrance from={props.before}>
        {custom ? (
          <CustomSceneFrame key={custom.code} {...props} custom={custom} />
        ) : (
          <TemplateRenderer {...props} />
        )}
      </Entrance>
    </SpokenWords.Provider>
  );
};

const NO_WORDS: readonly WordCue[] = [];

/** A scene drawn by its own code. When that fails, its template stands in for it. */
const CustomSceneFrame: React.FC<TemplateSceneProps & { custom: CustomScene }> = ({
  custom,
  ...props
}) => {
  const { scene, styleTokens, words = NO_WORDS, checkCustom } = props;
  const [failed, setFailed] = useState(false);
  const fail = useCallback(() => setFailed(true), []);
  if (failed && !checkCustom) return <TemplateRenderer {...props} />;
  return (
    // The clips of the scene wait behind it, for when the drawing goes, or play under it.
    <SceneFrame
      scene={scene}
      styleTokens={styleTokens}
      background={custom.over ? resolveBackground(scene, props.assetUrls) : undefined}
    >
      <CustomSceneLayer
        scene={scene}
        custom={custom}
        styleTokens={styleTokens}
        words={words}
        assetUrls={props.assetUrls}
        world={props.world}
        before={props.before}
        check={checkCustom}
        onError={fail}
      />
    </SceneFrame>
  );
};

const TemplateRenderer: React.FC<TemplateSceneProps> = (props) => {
  const { width, height } = useVideoConfig();
  const { scene, assetUrls } = props;
  if (scene.framed && height > width && resolveBackground(scene, assetUrls)) {
    return <FramedScene {...props} />;
  }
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
