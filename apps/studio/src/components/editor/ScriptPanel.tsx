import React, { useEffect, useRef } from "react";
import type { PlayerRef } from "@remotion/player";
import type { SceneDocumentV1, SceneSpec, WordCue } from "@motivebox/contracts";
import { formatTimecode } from "../../lib/api.js";
import { usePlayerFrame } from "../../lib/usePlayer.js";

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
      {words.map(({ cue, index }) => (
        <button
          key={index}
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
  onSelect: (scene: SceneSpec) => void;
  onSeek: (ms: number) => void;
}> = ({ document, player, selectedIndex, drawing, onSelect, onSeek }) => {
  const playingWord = usePlayingWord(document, player);
  const blocks = useRef<HTMLDivElement>(null);
  const cues = document.captions.words.map((cue, index) => ({ cue, index }));

  useEffect(() => {
    const block = blocks.current?.children[selectedIndex];
    // Only inside the panel: on phones the page itself must not jump.
    const panel = blocks.current?.closest(".ed-panel");
    if (!block || !panel || panel.scrollHeight <= panel.clientHeight) return;
    block.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [selectedIndex]);

  return (
    <div ref={blocks} className="grid gap-1">
      {document.scenes.map((scene, i) => {
        const end = scene.start_ms + scene.duration_ms;
        const words = cues.filter(({ cue }) => cue.start_ms >= scene.start_ms && cue.start_ms < end);
        return (
          <div key={scene.scene_id} className="ed-block" data-selected={i === selectedIndex}>
            <button
              type="button"
              className="flex min-h-8 w-full items-center justify-between gap-3 text-left text-[13px] text-ink-secondary hover:text-ink"
              onClick={() => onSelect(scene)}
            >
              <span className="truncate font-semibold">
                {drawing(scene.scene_id) ? "Drawing..." : `Scene ${i + 1}`}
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
                onPick={(cue) => onSeek(cue.start_ms)}
              />
            ) : (
              <p className="text-sm text-ink-muted">
                Nothing is said here. It starts at {formatTimecode(scene.start_ms).slice(0, -3)}.
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
};
