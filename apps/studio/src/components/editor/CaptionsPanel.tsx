import React, { useRef, useState } from "react";
import type { PlayerRef } from "@remotion/player";
import type { CaptionPosition, CaptionTrack, SceneDocumentV1, WordCue } from "@motivebox/contracts";
import { joinWithNext, splitWord } from "../../lib/captionWords.js";
import { CaptionLookFields, Slider } from "./CaptionLook.js";
import { Words, usePlayingWord } from "./ScriptPanel.js";
import { t } from "../../lib/i18n.js";

export const CaptionsPanel: React.FC<{
  document: SceneDocumentV1;
  player: PlayerRef | null;
  onChange: (captions: CaptionTrack) => void;
  onSeek: (ms: number) => void;
}> = ({ document, player, onChange, onSeek }) => {
  const { captions } = document;
  const [picked, setPicked] = useState<number | null>(null);
  const [find, setFind] = useState("");
  const [replacement, setReplacement] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const playingWord = usePlayingWord(document, player);

  const set = (patch: Partial<CaptionTrack>) => onChange({ ...captions, ...patch });
  const position = (captions.position as CaptionPosition | undefined) ?? "bottom";
  const cue = picked === null ? undefined : captions.words[picked];

  const updateCue = (patch: Partial<WordCue>) =>
    set({ words: captions.words.map((w, i) => (i === picked ? { ...w, ...patch } : w)) });

  const wordInput = useRef<HTMLInputElement>(null);
  const parts = cue && splitWord(cue, null);
  const split = () => {
    if (picked === null || !cue) return;
    const halves = splitWord(cue, wordInput.current?.selectionStart ?? null);
    if (halves) set({ words: captions.words.flatMap((w, i) => (i === picked ? halves : [w])) });
  };

  const nudge = (deltaMs: number) => {
    if (!cue) return;
    const start_ms = Math.max(0, cue.start_ms + deltaMs);
    updateCue({ start_ms, end_ms: Math.max(start_ms + 50, cue.end_ms + deltaMs) });
    onSeek(start_ms);
  };

  const replaceAll = (e: React.FormEvent) => {
    e.preventDefault();
    const query = find.trim();
    if (!query) return;
    const pattern = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
    let count = 0;
    const words = captions.words.map((w) => {
      const word = w.word.replace(pattern, () => replacement);
      if (word === w.word) return w;
      count += 1;
      return { ...w, word };
    });
    if (count > 0) set({ words });
    setNotice(
      count === 0
        ? t("No matches.")
        : t("Changed {count} {v}.", { count, v: count === 1 ? t("word") : t("words") })
    );
  };

  return (
    <div>
      <CaptionLookFields value={captions} colors={document.style_tokens} onChange={set} />
      {position === "bottom" ? (
        <Slider
          id="caption-bottom"
          label={t("Distance from the bottom")}
          unit="px"
          min={140}
          max={440}
          step={10}
          value={captions.safe_bottom_px}
          onChange={(safe_bottom_px) => set({ safe_bottom_px })}
        />
      ) : null}

      <h3 className="mt-7 mb-1 text-[15px] font-bold">{t("Fix a word")}</h3>
      <Words
        words={captions.words.map((w, index) => ({ cue: w, index }))}
        playingIndex={playingWord}
        selectedIndex={picked ?? undefined}
        onPick={(w, index) => {
          setPicked(index);
          onSeek(w.start_ms + 30);
        }}
      />
      {cue ? (
        <div className="mt-3">
          <input
            ref={wordInput}
            aria-label={t("Selected word")}
            className="mb-input"
            value={cue.word}
            onChange={(e) => updateCue({ word: e.target.value })}
          />
          <div className="mt-2 flex items-center justify-between gap-2">
            <label className="mb-check">
              <input
                type="checkbox"
                checked={Boolean(cue.emphasis)}
                onChange={(e) => updateCue({ emphasis: e.target.checked })}
              />
              {t("Emphasize")}
            </label>
            <div className="flex gap-1.5">
              <button type="button" className="mb-btn !px-3" onClick={() => nudge(-50)}>
                {t("Earlier")}
              </button>
              <button type="button" className="mb-btn !px-3" onClick={() => nudge(50)}>
                {t("Later")}
              </button>
            </div>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-5">
            <button
              type="button"
              className="mb-text-btn"
              disabled={!parts}
              // Keeps the cursor in the word, which is where it splits.
              onMouseDown={(e) => e.preventDefault()}
              onClick={split}
            >
              {t("Split at the cursor")}
            </button>
            <button
              type="button"
              className="mb-text-btn"
              disabled={picked === null || picked >= captions.words.length - 1}
              onClick={() => {
                if (picked !== null) set({ words: joinWithNext(captions.words, picked) });
              }}
            >
              {t("Join with the next word")}
            </button>
          </div>
        </div>
      ) : null}

      <form className="mt-7" onSubmit={replaceAll}>
        <h3 className="mb-2 text-[15px] font-bold">{t("Replace everywhere")}</h3>
        <div className="grid grid-cols-2 gap-2">
          <input
            aria-label={t("Find")}
            className="mb-input"
            placeholder={t("Find")}
            value={find}
            onChange={(e) => setFind(e.target.value)}
          />
          <input
            aria-label={t("Replace with")}
            className="mb-input"
            placeholder={t("Replace with")}
            value={replacement}
            onChange={(e) => setReplacement(e.target.value)}
          />
        </div>
        <button type="submit" className="mb-btn mt-2 w-full" disabled={!find.trim()}>
          {t("Replace all")}
        </button>
        <p role="status" className="mt-2 text-sm text-ink-secondary">
          {notice}
        </p>
      </form>
    </div>
  );
};
