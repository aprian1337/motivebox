import React, { useState } from "react";
import { ArrowsLeftRight, TextAa } from "@phosphor-icons/react";
import type { CaptionPosition, CaptionStyle, CaptionTrack, WordCue } from "@motivebox/contracts";

export interface CaptionsInspectorTabProps {
  captions: CaptionTrack;
  currentMs: number;
  onChangeCaptions: (next: CaptionTrack) => void;
  onSeekToMs: (ms: number) => void;
}

const POSITION_OPTIONS: Array<{ value: CaptionPosition; label: string }> = [
  { value: "bottom", label: "Bottom" },
  { value: "center", label: "Center" },
  { value: "top", label: "Top" },
];

export const CaptionsInspectorTab: React.FC<CaptionsInspectorTabProps> = ({
  captions,
  currentMs,
  onChangeCaptions,
  onSeekToMs,
}) => {
  const [selectedWordIdx, setSelectedWordIdx] = useState<number>(0);
  const [findText, setFindText] = useState("");
  const [replaceText, setReplaceText] = useState("");
  const [replaceNotice, setReplaceNotice] = useState<string | null>(null);

  const safeSelectedIdx = Math.min(selectedWordIdx, Math.max(0, captions.words.length - 1));
  const selectedCue: WordCue | undefined = captions.words[safeSelectedIdx];

  const position: CaptionPosition = (captions.position as CaptionPosition | undefined) ?? "bottom";
  const maxWordsPerChunk = captions.max_words_per_chunk ?? 4;
  const fontScalePct = captions.font_scale_pct ?? 100;

  const updateCue = (idx: number, patch: Partial<WordCue>) => {
    const words = captions.words.map((w, i) => (i === idx ? { ...w, ...patch } : w));
    onChangeCaptions({ ...captions, words });
  };

  const nudgeSelectedTiming = (deltaMs: number) => {
    if (!selectedCue) return;
    const nextStart = Math.max(0, selectedCue.start_ms + deltaMs);
    const nextEnd = Math.max(nextStart + 50, selectedCue.end_ms + deltaMs);
    updateCue(safeSelectedIdx, { start_ms: nextStart, end_ms: nextEnd });
  };

  const handleBulkReplace = (e: React.FormEvent) => {
    e.preventDefault();
    const query = findText.trim();
    if (!query) return;

    const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(escaped, "gi");
    let matchCount = 0;

    const words = captions.words.map((cue) => {
      if (regex.test(cue.word)) {
        matchCount += 1;
        return { ...cue, word: cue.word.replace(regex, replaceText) };
      }
      return cue;
    });

    if (matchCount > 0) {
      onChangeCaptions({ ...captions, words });
      setReplaceNotice(`Updated ${matchCount} cue${matchCount > 1 ? "s" : ""}.`);
    } else {
      setReplaceNotice("No matching word cues found.");
    }
  };

  return (
    <div>
      <div className="mb-field-group">
        <label className="mb-label" htmlFor="caption-style">
          <span>Caption Preset</span>
        </label>
        <select
          id="caption-style"
          className="mb-select"
          value={captions.style}
          onChange={(e) =>
            onChangeCaptions({ ...captions, style: e.target.value as CaptionStyle })
          }
        >
          <option value="word_highlight_pill">Word Highlight Pill</option>
          <option value="clean_subtitle_bar">Clean Subtitle Bar</option>
          <option value="kinetic_pop">Kinetic Pop</option>
        </select>
      </div>

      <div className="mb-field-group">
        <div className="mb-label">
          <span>Vertical Anchor</span>
          <span className="mb-mono">{position}</span>
        </div>
        <div className="mb-segmented mb-segmented-full" role="group" aria-label="Caption placement">
          {POSITION_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className="mb-segmented-btn"
              aria-pressed={position === opt.value}
              onClick={() => onChangeCaptions({ ...captions, position: opt.value })}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mb-two-up">
        <div className="mb-field-group">
          <label className="mb-label" htmlFor="caption-words-per-line">
            <span>Words / Line</span>
            <span className="mb-mono">{maxWordsPerChunk}</span>
          </label>
          <select
            id="caption-words-per-line"
            className="mb-select"
            value={maxWordsPerChunk}
            onChange={(e) =>
              onChangeCaptions({
                ...captions,
                max_words_per_chunk: Number.parseInt(e.target.value, 10),
              })
            }
          >
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>
                {n} {n === 1 ? "word" : "words"}
              </option>
            ))}
          </select>
        </div>

        <div className="mb-field-group">
          <label className="mb-label" htmlFor="caption-font-scale">
            <span>Font Scale</span>
            <span className="mb-mono">{fontScalePct}%</span>
          </label>
          <div className="mb-range-wrap">
            <input
              id="caption-font-scale"
              type="range"
              className="mb-range"
              min={80}
              max={130}
              step={5}
              value={fontScalePct}
              onChange={(e) =>
                onChangeCaptions({
                  ...captions,
                  font_scale_pct: Number.parseInt(e.target.value, 10),
                })
              }
            />
          </div>
        </div>
      </div>

      {position === "bottom" ? (
        <div className="mb-field-group">
          <label className="mb-label" htmlFor="caption-safe-bottom">
            <span>Bottom Safe Margin</span>
            <span className="mb-mono">{captions.safe_bottom_px}px</span>
          </label>
          <input
            id="caption-safe-bottom"
            type="range"
            className="mb-range"
            min={140}
            max={440}
            step={10}
            value={captions.safe_bottom_px}
            onChange={(e) =>
              onChangeCaptions({
                ...captions,
                safe_bottom_px: Number.parseInt(e.target.value, 10),
              })
            }
          />
        </div>
      ) : null}

      <form className="mb-field-group border-t border-line pt-3" onSubmit={handleBulkReplace}>
        <div className="mb-label">
          <span>Find &amp; Replace Cues</span>
          {replaceNotice ? <span className="mb-replace-note">{replaceNotice}</span> : null}
        </div>
        <div className="mb-replace-row">
          <input
            type="text"
            aria-label="Find caption text"
            className="mb-input"
            placeholder="Find..."
            value={findText}
            onChange={(e) => setFindText(e.target.value)}
          />
          <input
            type="text"
            aria-label="Replace caption text"
            className="mb-input"
            placeholder="Replace..."
            value={replaceText}
            onChange={(e) => setReplaceText(e.target.value)}
          />
          <button
            type="submit"
            className="mb-btn mb-btn-icon"
            title="Replace all matching word cues"
            aria-label="Replace all matching word cues"
            disabled={!findText.trim()}
          >
            <ArrowsLeftRight size={14} aria-hidden="true" />
          </button>
        </div>
      </form>

      <div className="mb-field-group border-t border-line pt-3">
        <div className="mb-label">
          <span>Transcript Cues ({captions.words.length})</span>
          <span className="mb-mono">Click to seek</span>
        </div>
        <div className="mb-transcript-box" role="listbox" aria-label="Transcript word cues">
          {captions.words.map((cue, idx) => {
            const isSelected = idx === safeSelectedIdx;
            const isPlayingWord = currentMs >= cue.start_ms && currentMs <= cue.end_ms;
            return (
              <button
                key={`${cue.start_ms}-${idx}`}
                type="button"
                role="option"
                aria-selected={isSelected}
                className="mb-word-chip"
                data-selected={isSelected}
                data-playing={isPlayingWord}
                data-emphasis={Boolean(cue.emphasis)}
                onClick={() => {
                  setSelectedWordIdx(idx);
                  onSeekToMs(cue.start_ms + 30);
                }}
              >
                {cue.word}
              </button>
            );
          })}
        </div>
      </div>

      {selectedCue ? (
        <div className="mb-word-editor">
          <div className="mb-label">
            <span>Cue #{String(safeSelectedIdx + 1).padStart(2, "0")}</span>
            <span className="mb-mono">
              {selectedCue.start_ms} to {selectedCue.end_ms} ms
            </span>
          </div>

          <div className="mb-word-editor-row">
            <input
              type="text"
              aria-label="Edit selected word"
              className="mb-input"
              value={selectedCue.word}
              onChange={(e) => updateCue(safeSelectedIdx, { word: e.target.value })}
            />
            <button
              type="button"
              className="mb-btn"
              data-active={Boolean(selectedCue.emphasis)}
              aria-pressed={Boolean(selectedCue.emphasis)}
              onClick={() => updateCue(safeSelectedIdx, { emphasis: !selectedCue.emphasis })}
            >
              <TextAa size={14} aria-hidden="true" />
              <span>Emphasize</span>
            </button>
          </div>

          <div className="mb-timing-row">
            <div className="mb-input-unit">
              <input
                type="number"
                aria-label="Selected word start ms"
                className="mb-input mb-mono"
                value={selectedCue.start_ms}
                onChange={(e) => {
                  const val = Number.parseInt(e.target.value, 10) || 0;
                  updateCue(safeSelectedIdx, { start_ms: Math.max(0, val) });
                }}
              />
              <span className="mb-input-suffix">in</span>
            </div>
            <div className="mb-input-unit">
              <input
                type="number"
                aria-label="Selected word end ms"
                className="mb-input mb-mono"
                value={selectedCue.end_ms}
                onChange={(e) => {
                  const val = Number.parseInt(e.target.value, 10) || 0;
                  updateCue(safeSelectedIdx, {
                    end_ms: Math.max(selectedCue.start_ms, val),
                  });
                }}
              />
              <span className="mb-input-suffix">out</span>
            </div>
            <button
              type="button"
              className="mb-btn mb-btn-sm mb-mono"
              onClick={() => nudgeSelectedTiming(-50)}
              title="Shift word timing -50ms"
            >
              -50
            </button>
            <button
              type="button"
              className="mb-btn mb-btn-sm mb-mono"
              onClick={() => nudgeSelectedTiming(50)}
              title="Shift word timing +50ms"
            >
              +50
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
};
