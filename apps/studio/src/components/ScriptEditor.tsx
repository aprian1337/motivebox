import React, { useRef } from "react";
import { Plus, X } from "@phosphor-icons/react";
import {
  MAX_CHAPTER_TITLE,
  clockText,
  countWords,
  readChapters,
  spokenSeconds,
  writeChapters,
  type ScriptChapter,
} from "../lib/chapters.js";
import { t } from "../lib/i18n.js";
import { EMPTY_CAST, saidIn, type StoryLine } from "../lib/story.js";
import type { Cast } from "../lib/api.js";
import { DialogueLines } from "./story/DialogueLines.js";

/** The words of an episode. A long one is written chapter by chapter. */
export const ScriptEditor: React.FC<{
  script: string;
  readOnly: boolean;
  /** Offers chapters before there are any. */
  long: boolean;
  onChange: (script: string) => void;
  /** Given for a story: its lines are written one by one, each with who says it. */
  story?: {
    cast: Cast | null;
    onHear?: (line: StoryLine, name: string) => void;
    hearing: { name: string; state: "loading" | "playing" } | null;
  };
}> = ({ script, readOnly, long, onChange, story }) => {
  const chapters = readChapters(script);
  const root = useRef<HTMLDivElement>(null);
  const save = (next: ScriptChapter[]) => onChange(writeChapters(next));
  const patch = (index: number, change: Partial<ScriptChapter>) =>
    save(chapters.map((chapter, i) => (i === index ? { ...chapter, ...change } : chapter)));

  const add = (after: number) => {
    const next = [...chapters];
    next.splice(after + 1, 0, { title: "", text: "" });
    save(next);
    // The new title is there after the script came back.
    window.setTimeout(() => {
      root.current?.querySelector<HTMLInputElement>(`[data-title="${after + 1}"]`)?.focus();
    });
  };

  /** The words stay, at the end of the chapter before. */
  const join = (index: number) => {
    const before = chapters[index - 1];
    const { text } = chapters[index];
    const kept = before
      ? [{ ...before, text: [before.text.trimEnd(), text].filter(Boolean).join("\n\n") }]
      : [{ title: null, text }];
    save([...chapters.slice(0, Math.max(0, index - 1)), ...kept, ...chapters.slice(index + 1)]);
  };

  let seconds = 0;
  return (
    <div ref={root}>
      {chapters.map(({ title, text }, i) => {
        const startsAt = seconds;
        seconds += spokenSeconds(countWords(saidIn(text)));
        const label =
          title === null ? t("Script") : t("Script of {v}", { v: title || t("this chapter") });
        return (
          <div key={i} className={title === null ? "" : "mb-chapter"}>
            {title === null ? null : (
              <div className="mb-chapter-head">
                <span className="mb-mono" title={t("About when it starts")}>
                  {clockText(startsAt * 1000)}
                </span>
                <input
                  data-title={i}
                  aria-label={t("Title of chapter {v}", {
                    v: i + (chapters[0].title === null ? 0 : 1),
                  })}
                  value={title}
                  maxLength={MAX_CHAPTER_TITLE}
                  readOnly={readOnly}
                  placeholder={t("Title of this chapter")}
                  onChange={(e) => patch(i, { title: e.target.value.trimStart() })}
                />
                {readOnly ? null : (
                  <button
                    type="button"
                    className="mb-icon-btn"
                    aria-label={t("Remove this chapter break")}
                    title={t("Remove this chapter break")}
                    onClick={() => join(i)}
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                )}
              </div>
            )}
            {story ? (
              <DialogueLines
                id={`part-${i}`}
                label={label}
                text={text}
                cast={story.cast ?? EMPTY_CAST}
                readOnly={readOnly}
                onChange={(next) => patch(i, { text: next })}
                onHear={story.onHear}
                hearing={story.hearing}
              />
            ) : (
              <textarea
                aria-label={label}
                className={`mb-textarea mb-script ${text.trim() ? "" : "!min-h-16"}`}
                value={text}
                readOnly={readOnly}
                placeholder={t("Write exactly what should be said.")}
                onChange={(e) => patch(i, { text: e.target.value })}
              />
            )}
            {readOnly || !(chapters.length > 1 || long) || !text.trim() ? null : (
              <button type="button" className="mb-chapter-add" onClick={() => add(i)}>
                <Plus size={14} weight="bold" aria-hidden="true" />
                {t("Add a chapter here")}
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
};
