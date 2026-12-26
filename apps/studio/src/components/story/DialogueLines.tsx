import React, { useEffect, useRef, useState } from "react";
import { CircleNotch, Play, Stop, X } from "@phosphor-icons/react";
import type { Cast } from "../../lib/api.js";
import {
  answersAfter,
  readLines,
  readPasted,
  sameName,
  writeLines,
  type StoryLine,
} from "../../lib/story.js";
import { t } from "../../lib/i18n.js";

const ACTION = ">";

/** Lines of a story, each with who says it. Reads and writes the text of the script. */
export const DialogueLines: React.FC<{
  text: string;
  cast: Cast;
  readOnly?: boolean;
  label: string;
  onChange: (text: string) => void;
  /** Speaks a line in the voice it gets. */
  onHear?: (line: StoryLine, name: string) => void;
  hearing?: { name: string; state: "loading" | "playing" } | null;
  /** Tells players of different parts apart. */
  id?: string;
}> = ({ text, cast, readOnly = false, label, onChange, onHear, hearing, id = "line" }) => {
  // An empty line lives only here, the script has no place for it.
  const [kept, setKept] = useState<StoryLine[]>(() => readLines(text));
  const written = writeLines(kept);
  const lines = written === writeLines(readLines(text)) ? kept : readLines(text);
  const shown: StoryLine[] = lines.length ? lines : [{ kind: "said", by: null, text: "" }];
  const root = useRef<HTMLDivElement>(null);
  const focus = useRef<{ line: number; at: number } | null>(null);
  const names = cast.characters.map((c) => c.name);

  useEffect(() => {
    const wanted = focus.current;
    if (!wanted) return;
    focus.current = null;
    const box = root.current?.querySelectorAll("textarea")[wanted.line];
    box?.focus();
    box?.setSelectionRange(wanted.at, wanted.at);
  });

  const save = (next: StoryLine[], line?: number, at = 0) => {
    if (line !== undefined) focus.current = { line, at };
    setKept(next);
    onChange(writeLines(next));
  };
  const swap = (index: number, ...by: StoryLine[]) => [
    ...shown.slice(0, index),
    ...by,
    ...shown.slice(index + 1),
  ];

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>, index: number) => {
    const line = shown[index];
    const { selectionStart: from, selectionEnd: to } = e.currentTarget;
    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      const rest = line.text.slice(to).trim();
      const next: StoryLine = rest
        ? { ...line, text: rest }
        : { kind: "said", by: answersAfter(shown, index, names), text: "" };
      save(swap(index, { ...line, text: line.text.slice(0, from).trimEnd() }, next), index + 1);
    } else if (e.key === "Backspace" && from === 0 && to === 0 && index > 0) {
      const before = shown[index - 1];
      e.preventDefault();
      const joined = [before.text.trimEnd(), line.text].filter(Boolean).join(" ");
      const next = [...shown];
      next.splice(index - 1, 2, { ...before, text: joined });
      save(next, index - 1, line.text ? joined.length - line.text.length : joined.length);
    }
  };

  const onPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>, index: number) => {
    const pasted = e.clipboardData.getData("text");
    if (!pasted.trim().includes("\n")) return;
    e.preventDefault();
    const line = shown[index];
    const { selectionStart: from, selectionEnd: to } = e.currentTarget;
    const added = readPasted(pasted, names);
    const [before, after] = [line.text.slice(0, from), line.text.slice(to)];
    const parts = [
      ...(before.trim() ? [{ ...line, text: before }] : []),
      ...added,
      ...(after.trim() ? [{ ...line, text: after }] : []),
    ];
    const last = index + parts.length - 1 - (after.trim() ? 1 : 0);
    save(swap(index, ...parts), last, added.at(-1)?.text.length);
  };

  return (
    <div ref={root} role="group" aria-label={label} className="story-lines">
      {shown.map((line, i) => {
        const by = line.kind === "said" ? line.by : null;
        const player = `${id}-${i}`;
        const state = hearing?.name === player ? hearing.state : null;
        const known = !by || names.some((name) => sameName(name, by));
        return (
          <div
            key={i}
            className="story-line"
            data-kind={by ? "said" : line.kind === "action" ? "action" : "told"}
          >
            <select
              aria-label={t("Who says line {n}", { n: i + 1 })}
              disabled={readOnly}
              value={
                line.kind === "action"
                  ? ACTION
                  : (names.find((n) => by && sameName(n, by)) ?? by ?? "")
              }
              onChange={(e) => {
                const { value } = e.target;
                save(
                  swap(
                    i,
                    value === ACTION
                      ? { kind: "action", text: line.text }
                      : { kind: "said", by: value || null, text: line.text }
                  )
                );
              }}
            >
              {names.map((name) => (
                <option key={name}>{name}</option>
              ))}
              {known ? null : <option>{by}</option>}
              <option value="">{t("Narrator")}</option>
              <option value={ACTION}>{t("Action")}</option>
            </select>
            <textarea
              rows={1}
              aria-label={t("Line {n}", { n: i + 1 })}
              value={line.text}
              readOnly={readOnly}
              placeholder={
                line.kind === "action"
                  ? t("What happens while nobody speaks")
                  : by
                    ? t("What {name} says", { name: by })
                    : t("What the narrator says")
              }
              onChange={(e) =>
                save(
                  swap(i, {
                    ...line,
                    text: e.target.value.replace(/\n/g, " "),
                  })
                )
              }
              onKeyDown={readOnly ? undefined : (e) => onKeyDown(e, i)}
              onPaste={readOnly ? undefined : (e) => onPaste(e, i)}
            />
            <div className="story-line-tools">
              {onHear && line.kind === "said" && line.text.trim() ? (
                <button
                  type="button"
                  className="mb-icon-btn"
                  data-on={Boolean(state)}
                  aria-label={state ? t("Stop") : t("Hear line {n}", { n: i + 1 })}
                  title={state ? t("Stop") : t("Hear this line")}
                  onClick={() => onHear(line, player)}
                >
                  {state === "loading" ? (
                    <CircleNotch size={16} className="animate-spin" aria-hidden="true" />
                  ) : state ? (
                    <Stop size={16} weight="fill" aria-hidden="true" />
                  ) : (
                    <Play size={16} weight="fill" aria-hidden="true" />
                  )}
                </button>
              ) : null}
              {readOnly || shown.length === 1 ? null : (
                <button
                  type="button"
                  className="mb-icon-btn"
                  aria-label={t("Remove line {n}", { n: i + 1 })}
                  title={t("Remove this line")}
                  onClick={() => {
                    const to = Math.max(0, i - 1);
                    save(swap(i), to, shown[to].text.length);
                  }}
                >
                  <X size={16} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};
