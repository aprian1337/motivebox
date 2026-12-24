import React, { useState } from "react";
import type { PlayerRef } from "@remotion/player";
import type {
  CaptionPosition,
  CaptionStyle,
  CaptionTrack,
  SceneDocumentV1,
  WordCue,
} from "@motivebox/contracts";
import { Words, usePlayingWord } from "./ScriptPanel.js";

const STYLES: Array<{ value: CaptionStyle; label: string }> = [
  { value: "word_highlight_pill", label: "Highlighted word" },
  { value: "clean_subtitle_bar", label: "Subtitle bar" },
  { value: "kinetic_pop", label: "Word pop" },
];

const POSITIONS: Array<{ value: CaptionPosition; label: string }> = [
  { value: "top", label: "Top" },
  { value: "center", label: "Center" },
  { value: "bottom", label: "Bottom" },
];

const Slider: React.FC<{
  id: string;
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (value: number) => void;
}> = ({ id, label, unit, value, onChange, ...range }) => (
  <div className="mb-field">
    <label className="mb-label" htmlFor={id}>
      <span>{label}</span>
      <span className="mb-mono">
        {value}
        {unit}
      </span>
    </label>
    <input
      id={id}
      type="range"
      value={value}
      {...range}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  </div>
);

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
    setNotice(count === 0 ? "No matches." : `Changed ${count} ${count === 1 ? "word" : "words"}.`);
  };

  return (
    <div>
      <div className="mb-field grid gap-1" role="radiogroup" aria-label="Caption style">
        {STYLES.map((style) => (
          <label key={style.value} className="mb-check">
            <input
              type="radio"
              name="caption-style"
              checked={captions.style === style.value}
              onChange={() => set({ style: style.value })}
            />
            {style.label}
          </label>
        ))}
      </div>
      <div className="mb-field mb-segmented" role="group" aria-label="Caption position">
        {POSITIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            className="!px-2"
            aria-pressed={position === option.value}
            onClick={() => set({ position: option.value })}
          >
            {option.label}
          </button>
        ))}
      </div>
      <Slider
        id="caption-size"
        label="Size"
        unit="%"
        min={80}
        max={130}
        step={5}
        value={captions.font_scale_pct ?? 100}
        onChange={(font_scale_pct) => set({ font_scale_pct })}
      />
      <Slider
        id="caption-words"
        label="Words at a time"
        unit=""
        min={1}
        max={6}
        step={1}
        value={captions.max_words_per_chunk ?? 4}
        onChange={(max_words_per_chunk) => set({ max_words_per_chunk })}
      />
      {position === "bottom" ? (
        <Slider
          id="caption-bottom"
          label="Distance from the bottom"
          unit="px"
          min={140}
          max={440}
          step={10}
          value={captions.safe_bottom_px}
          onChange={(safe_bottom_px) => set({ safe_bottom_px })}
        />
      ) : null}

      <h3 className="mt-7 mb-1 text-[15px] font-bold">Fix a word</h3>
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
            aria-label="Selected word"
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
              Emphasize
            </label>
            <div className="flex gap-1.5">
              <button type="button" className="mb-btn !px-3" onClick={() => nudge(-50)}>
                Earlier
              </button>
              <button type="button" className="mb-btn !px-3" onClick={() => nudge(50)}>
                Later
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <form className="mt-7" onSubmit={replaceAll}>
        <h3 className="mb-2 text-[15px] font-bold">Replace everywhere</h3>
        <div className="grid grid-cols-2 gap-2">
          <input
            aria-label="Find"
            className="mb-input"
            placeholder="Find"
            value={find}
            onChange={(e) => setFind(e.target.value)}
          />
          <input
            aria-label="Replace with"
            className="mb-input"
            placeholder="Replace with"
            value={replacement}
            onChange={(e) => setReplacement(e.target.value)}
          />
        </div>
        <button type="submit" className="mb-btn mt-2 w-full" disabled={!find.trim()}>
          Replace all
        </button>
        <p role="status" className="mt-2 text-sm text-ink-secondary">
          {notice}
        </p>
      </form>
    </div>
  );
};
