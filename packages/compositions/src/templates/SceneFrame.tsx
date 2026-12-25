import React from "react";
import {
  AbsoluteFill,
  Easing,
  Freeze,
  Img,
  Loop,
  OffthreadVideo,
  Sequence,
  interpolate,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import type { BackgroundClip, SceneSpec, StyleTokens, WordCue } from "@motivebox/contracts";
import { useFootageFilter } from "../footageLook.js";
import type { Box } from "../layout.js";
import { momentLook, momentMs } from "../moments.js";
import { burningEdge, entering, leaving } from "./transitions.js";
import { Backdrop } from "./Backdrop.js";
import {
  msToFrames,
  msToStartFrame,
  resolveCameraTransform,
  shotsOf,
  shotStart,
  transitionFrames,
} from "../motion.js";

/** The spoken words, for what happens on one of them. */
export const SpokenWords = React.createContext<readonly WordCue[]>([]);

export interface SceneFrameProps {
  scene: SceneSpec;
  styleTokens: StyleTokens;
  background?: SceneBackground;
  /** Where the picture goes. It fills the frame when this is left out. */
  pictureBox?: Box;
  /** Darkens the picture so that type can stand on it. */
  shaded?: boolean;
  children?: React.ReactNode;
}

/** A drawn picture, a photo, or a clip that plays again when its time is longer. */
interface Shot {
  url: string;
  clip?: BackgroundClip;
}

export interface SceneBackground {
  shots: Shot[];
  /** Taken with a camera, so the picture should stay visible under the type. */
  filmed: boolean;
}

export function resolveBackground(
  scene: SceneSpec,
  assetUrls: Record<string, string>
): SceneBackground | undefined {
  const shots = shotsOf(scene).flatMap((clip) => {
    const url = assetUrls[clip.asset_id];
    return url ? [{ url, clip }] : [];
  });
  if (shots.length > 0) return { shots, filmed: Boolean(scene.background_clip?.filmed) };
  const url = scene.background_asset_id ? assetUrls[scene.background_asset_id] : undefined;
  return url ? { shots: [{ url }], filmed: false } : undefined;
}

/**
 * Shared scene container: backdrop, camera and exit transition. The composition keeps a scene
 * mounted for `transitionFrames` past its end, on top of the next one, so exits reveal the
 * following scene instead of an empty frame.
 */
export const SceneFrame: React.FC<SceneFrameProps> = ({
  scene,
  styleTokens,
  background,
  pictureBox,
  shaded = true,
  children,
}) => {
  const frame = useCurrentFrame();
  const { fps, width } = useVideoConfig();
  const duration = msToFrames(scene.duration_ms, fps);
  const reactsAt = momentMs(scene, React.useContext(SpokenWords));
  const look =
    scene.moment && reactsAt !== null
      ? momentLook(scene.moment.effect, msToStartFrame(reactsAt, fps), frame, fps, width)
      : {};
  const exit = interpolate(
    frame,
    [duration, duration + Math.max(1, transitionFrames(scene, fps))],
    [0, 1],
    {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.inOut(Easing.cubic),
    }
  );
  const reacting = (picture: React.ReactNode) => (
    // Always there, so that a clip is not loaded again at the moment itself.
    <Freeze frame={look.freezeAt ?? 0} active={look.freezeAt !== undefined}>
      <AbsoluteFill style={{ filter: look.filter, transform: look.transform }}>
        {picture}
      </AbsoluteFill>
    </Freeze>
  );
  const shots = background?.shots.map((shot, i, { length }) => {
    const from = shotStart(duration, length, i);
    const frames = shotStart(duration, length, i + 1) - from;
    return (
      // The last shot stays for the transition.
      <Sequence
        key={i}
        from={from}
        durationInFrames={i < length - 1 ? Math.max(1, frames) : undefined}
        // Loads the next clip in time, so a cut never shows an empty frame.
        premountFor={fps}
      >
        <Camera motion={scene.camera_motion} frames={frames}>
          <ShotPicture shot={shot} />
        </Camera>
      </Sequence>
    );
  });

  return (
    <AbsoluteFill
      style={{
        backgroundColor: styleTokens.surface_color,
        color: styleTokens.text_primary,
        fontFamily: styleTokens.font_body,
        overflow: "hidden",
        ...leaving(scene.transition_out, exit, width),
        // Holds white type on a bright sky without darkening the whole picture.
        textShadow:
          background?.filmed && !pictureBox
            ? `0 2px 28px ${styleTokens.surface_color}A6`
            : undefined,
      }}
    >
      {pictureBox && shots ? (
        <>
          <Backdrop styleTokens={styleTokens} seed={scene.scene_id} />
          <div
            style={{ position: "absolute", ...pictureBox, overflow: "hidden", borderRadius: 28 }}
          >
            {reacting(shots)}
          </div>
        </>
      ) : shots ? (
        reacting(shots)
      ) : scene.custom ? null : (
        <Camera motion={scene.camera_motion} frames={duration}>
          <Backdrop styleTokens={styleTokens} seed={scene.scene_id} />
        </Camera>
      )}
      {background && shaded && !pictureBox ? (
        // Photos and paintings need help holding type; flat backdrops do not. Footage is there to be
        // seen, so its shade is lighter.
        <AbsoluteFill
          style={{
            background: background.filmed
              ? shade(styleTokens.surface_color, "8C", "40")
              : shade(styleTokens.surface_color, "D9", "40"),
          }}
        />
      ) : null}
      {shots || !scene.moment ? (
        children
      ) : (
        // Nothing is filmed here, so the drawing and its words react.
        <AbsoluteFill style={{ filter: look.filter, transform: look.transform }}>
          {children}
        </AbsoluteFill>
      )}
      {scene.transition_out === "film_burn" && exit > 0 ? (
        <AbsoluteFill style={{ background: burningEdge(exit) }} />
      ) : null}
    </AbsoluteFill>
  );
};

/** What the scene does while the one before it still leaves on top of it. */
export const Entrance: React.FC<{ from?: SceneSpec; children: React.ReactNode }> = ({
  from,
  children,
}) => {
  const frame = useCurrentFrame();
  const { fps, width } = useVideoConfig();
  const frames = from ? transitionFrames(from, fps) : 0;
  if (!from || frames === 0) return children;
  const k = Easing.inOut(Easing.cubic)(Math.min(1, frame / frames));
  return <AbsoluteFill style={entering(from.transition_out, k, width)}>{children}</AbsoluteFill>;
};

/** Every shot has a camera move of its own, so a cut never lands halfway through one. */
const Camera: React.FC<{
  motion: SceneSpec["camera_motion"];
  frames: number;
  children: React.ReactNode;
}> = ({ motion, frames, children }) => {
  const frame = useCurrentFrame();
  const transform = resolveCameraTransform(motion, frames > 1 ? frame / frames : 1);
  return <AbsoluteFill style={{ transform }}>{children}</AbsoluteFill>;
};

const ShotPicture: React.FC<{ shot: Shot }> = ({ shot: { url, clip } }) => {
  const { fps } = useVideoConfig();
  const filter = useFootageFilter(Boolean(clip?.filmed));
  const style = filter ? { ...COVER, filter } : COVER;
  if (!clip || clip.still) return <Img src={url} style={style} />;
  const start = clip.start_ms ?? 0;
  return (
    <Loop durationInFrames={msToFrames(clip.duration_ms - start, fps)}>
      <OffthreadVideo
        src={url}
        trimBefore={msToStartFrame(start, fps)}
        muted
        pauseWhenBuffering
        style={style}
      />
    </Loop>
  );
};

const shade = (color: string, edge: string, middle: string) =>
  `linear-gradient(180deg, ${color}${edge} 0%, ${color}${middle} 40%, ${color}${middle} 60%, ${color}${edge} 100%)`;

const COVER: React.CSSProperties = { width: "100%", height: "100%", objectFit: "cover" };
