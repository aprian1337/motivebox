import React, { useCallback, useEffect, useMemo, useRef } from "react";
import type { PlayerRef } from "@remotion/player";
import type { SceneDocumentV1, SceneSpec, WordCue } from "@motivebox/contracts";
import { formatTimecode } from "../../lib/api.js";
import { taggedText } from "../../lib/story.js";
import { usePlayerFrame } from "../../lib/usePlayer.js";
import { t, tx } from "../../lib/i18n.js";

interface WordsProps {
  words: Array<{ cue: WordCue; index: number }>;
  playingIndex: number | null;
  selectedIndex?: number;
  onPick: (cue: WordCue, index: number) => void;
}

/** Spoken words as text. The one being said is lit, and clicking one jumps to it. */
export const Words: React.FC<WordsProps> = React.memo(
  ({ words, playingIndex, selectedIndex, onPick }) => (
    <p className="ed-words">
      {words.map(({ cue, index }, i) => (
        <React.Fragment key={index}>
          {cue.speaker && cue.speaker !== words[i - 1]?.cue.speaker ? (
            <strong className="ed-speaker">{cue.speaker}</strong>
          ) : null}
          {!cue.speaker && words[i - 1]?.cue.speaker ? <br /> : null}
          <button
            type="button"
            data-playing={index === playingIndex}
            data-selected={index === selectedIndex}
            data-emphasis={Boolean(cue.emphasis)}
            onClick={(e) => {
              e.stopPropagation();
              onPick(cue, index);
            }}
          >
            {cue.word}
          </button>
        </React.Fragment>
      ))}
    </p>
  )
);
Words.displayName = "Words";

/** Index of the word being said now, or null between words. */
export function usePlayingWord(document: SceneDocumentV1, player: PlayerRef | null): number | null {
  const ms = (usePlayerFrame(player) / document.canvas.fps) * 1000;
  const index = document.captions.words.findIndex((w) => ms >= w.start_ms && ms < w.end_ms);
  return index === -1 ? null : index;
}

export const ScriptPanel: React.FC<{
  document: SceneDocumentV1;
  player: PlayerRef | null;
  selectedIndex: number;
  drawing: (sceneId: string) => boolean;
  /** What stands under the words of the open scene. */
  voice: (scene: SceneSpec, said: string) => React.ReactNode;
  onSelect: (scene: SceneSpec) => void;
  onSeek: (ms: number) => void;
}> = ({ document, player, selectedIndex, drawing, voice, onSelect, onSeek }) => {
  const playingWord = usePlayingWord(document, player);
  const blocks = useRef<HTMLDivElement>(null);
  const { scenes, captions } = document;
  // This renders on every frame. In a long episode only the scene that changed is worked out again.
  const spokenIn = useMemo(() => {
    const cues = captions.words.map((cue, index) => ({ cue, index }));
    const known = new WeakMap<SceneSpec, typeof cues>();
    return (scene: SceneSpec) => {
      const end = scene.start_ms + scene.duration_ms;
      const words =
        known.get(scene) ??
        cues.filter(({ cue }) => cue.start_ms >= scene.start_ms && cue.start_ms < end);
      known.set(scene, words);
      return words;
    };
  }, [captions.words]);
  const seek = useRef(onSeek);
  seek.current = onSeek;
  const jump = useCallback((cue: WordCue) => seek.current(cue.start_ms), []);

  useEffect(() => {
    const block = blocks.current?.children[selectedIndex];
    // Only inside the panel: on phones the page itself must not jump.
    const panel = blocks.current?.closest(".ed-panel");
    if (!block || !panel || panel.scrollHeight <= panel.clientHeight) return;
    block.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [selectedIndex]);

  return (
    <div ref={blocks} className="grid gap-1">
      {scenes.map((scene, i) => {
        const words = spokenIn(scene);
        return (
          <div key={scene.scene_id} className="ed-block" data-selected={i === selectedIndex}>
            {scene.chapter ? <h3 className="ed-chapter">{scene.chapter}</h3> : null}
            <button
              type="button"
              className="flex min-h-8 w-full items-center justify-between gap-3 text-left text-[13px] text-ink-secondary hover:text-ink"
              onClick={() => onSelect(scene)}
            >
              <span className="truncate font-semibold">
                {drawing(scene.scene_id) ? t("Drawing...") : t("Scene {v}", { v: i + 1 })}
              </span>
              <span className="mb-mono text-xs">{(scene.duration_ms / 1000).toFixed(1)}s</span>
            </button>
            {words.length > 0 ? (
              <Words
                words={words}
                playingIndex={
                  playingWord !== null && words.some((w) => w.index === playingWord)
                    ? playingWord
                    : null
                }
                onPick={jump}
              />
            ) : (
              <p className="text-sm text-ink-muted">
                {tx("Nothing is said here. It starts at {slice}.", {
                  slice: formatTimecode(scene.start_ms).slice(0, -3),
                })}
              </p>
            )}
            {i === selectedIndex ? voice(scene, taggedText(words.map(({ cue }) => cue))) : null}
          </div>
        );
      })}
    </div>
  );
};
