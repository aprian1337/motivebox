import React, { useCallback, useLayoutEffect, useRef, useState } from "react";
import { CaretDown, Check, LockSimple } from "@phosphor-icons/react";
import { useDismiss } from "@motivebox/ui";
import { Cost } from "./billing/Cost.js";
import { LEVELS, modelName, type Level, type Work, type WorkLevels } from "../lib/levels.js";
import type { Studio } from "../lib/useStudio.js";
import { t } from "../lib/i18n.js";

const Bars: React.FC<{ level: Level }> = ({ level }) => (
  <span className="mb-level-bars" aria-hidden="true">
    {[1, 2, 3, 4].map((n) => (
      <i key={n} data-on={n <= LEVELS[level].bars} />
    ))}
  </span>
);

/** Which AI does the work next to it: four levels, each with its model and its price. */
export const LevelMenu: React.FC<{
  levels: WorkLevels | undefined;
  /** What it does, for people who hear the page. */
  label: string;
  disabled?: boolean;
  onChange: (level: Level) => void;
}> = ({ levels, label, disabled, onChange }) => {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const close = useCallback(() => {
    setOpen(false);
    button.current?.focus();
  }, []);
  useDismiss(root, open, close);

  // The side panels of the editor cut off what leaves them, so the menu goes to the top layer and
  // follows its button from there.
  useLayoutEffect(() => {
    const list = menu.current;
    const from = button.current;
    if (!open || !list || !from) return;
    const place = () => {
      const at = from.getBoundingClientRect();
      const { offsetWidth: width, offsetHeight: height } = list;
      const below = at.bottom + 4;
      const above = at.top - 4 - height;
      const top = below + height <= innerHeight - 8 || above < 8 ? below : above;
      const right = document.documentElement.clientWidth - 16 - width;
      list.style.left = `${Math.max(16, Math.min(at.left, right))}px`;
      list.style.top = `${Math.max(8, Math.min(top, innerHeight - 8 - height))}px`;
    };
    list.showPopover();
    place();
    list.querySelector<HTMLElement>("[aria-checked=true]")?.focus({ preventScroll: true });
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [open]);
  if (!levels) return null;

  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!open || !step) return;
    e.preventDefault();
    const options = [
      ...(root.current?.querySelectorAll<HTMLElement>("[role=menuitemradio]") ?? []),
    ];
    const at = options.indexOf(document.activeElement as HTMLElement);
    options[(at + step + options.length) % options.length]?.focus();
  };

  return (
    <div
      ref={root}
      className="mb-level"
      onKeyDown={onKeyDown}
      onBlur={(e) => {
        if (open && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={button}
        type="button"
        className="mb-level-button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${label}: ${LEVELS[levels.level].name}`}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
      >
        <Bars level={levels.level} />
        {LEVELS[levels.level].name}
        <CaretDown size={13} weight="bold" aria-hidden="true" />
      </button>
      {open ? (
        <div
          ref={menu}
          popover="manual"
          role="menu"
          aria-label={label}
          className="mb-menu mb-level-menu"
        >
          {levels.options.map(({ level, model, price, is_locked }) => (
            <button
              key={level}
              type="button"
              role="menuitemradio"
              aria-checked={level === levels.level}
              aria-disabled={is_locked}
              onClick={() => {
                if (is_locked) return;
                close();
                if (level !== levels.level) onChange(level);
              }}
            >
              <Bars level={level} />
              <span>
                <strong>
                  {LEVELS[level].name}
                  {level === levels.usual ? <small>{t("Usual")}</small> : null}
                </strong>
                <span>{LEVELS[level].line}</span>
                <span className="mb-mono">{modelName(model)}</span>
              </span>
              <Cost price={price} />
              {level === levels.level ? (
                <Check size={16} weight="bold" aria-hidden="true" />
              ) : is_locked ? (
                <LockSimple size={16} aria-hidden="true" />
              ) : (
                <i aria-hidden="true" />
              )}
            </button>
          ))}
          {levels.options.some((option) => option.is_locked) ? (
            <p>{t("The other levels come with a plan or a top-up.")}</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};

const LABELS: Partial<Record<Work, string>> = {
  research: t("AI that finds the sources"),
  script: t("AI that writes the script"),
  scenes: t("AI that plans the scenes"),
  translation: t("AI that translates"),
  edits: t("AI that makes the edit"),
  footage: t("AI that chooses the footage"),
  drawing: t("AI that draws"),
  publishing: t("AI that writes for publishing"),
};

/** The level of one kind of work, kept for this episode and the ones after it. */
export const LevelPicker: React.FC<{
  studio: Studio;
  work: Work;
  disabled?: boolean;
}> = ({ studio, work, disabled }) => (
  <LevelMenu
    levels={studio.prices?.levels.find((one) => one.work === work)}
    label={LABELS[work] ?? work}
    disabled={disabled || studio.readOnly}
    onChange={(level) => void studio.chooseLevel(work, level)}
  />
);
