import React, { useCallback, useRef, useState } from "react";
import { DotsThree } from "@phosphor-icons/react";
import { useDismiss } from "./useDismiss.js";

export interface MenuItem {
  label: string;
  onSelect: () => void;
  danger?: boolean;
  icon?: React.ReactNode;
}

/** The rarely needed actions of one thing, behind a "more" button or a button of its own. */
export const Menu: React.FC<{
  label: string;
  items: MenuItem[];
  /** What the button shows instead of three dots. */
  trigger?: { content: React.ReactNode; className: string };
  /** Stands above the actions, such as whose account this is. */
  header?: React.ReactNode;
  /** "up" opens over the button and as wide as it, for buttons at the foot of a page. */
  side?: "down" | "up";
}> = ({ label, items, trigger, header, side = "down" }) => {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => {
    setOpen(false);
    button.current?.focus();
  }, []);
  useDismiss(root, open, close);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!open || !step) return;
    e.preventDefault();
    const options = [...(root.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? [])];
    const at = options.indexOf(document.activeElement as HTMLElement);
    options[(at + step + options.length) % options.length]?.focus();
  };

  return (
    <div ref={root} className="relative" onKeyDown={onKeyDown}>
      <button
        ref={button}
        type="button"
        className={trigger?.className ?? "mb-icon-btn"}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {trigger?.content ?? <DotsThree size={22} weight="bold" aria-hidden="true" />}
      </button>
      {open ? (
        <div role="menu" aria-label={label} className="mb-menu" data-side={side}>
          {header ? (
            <div role="presentation" className="mb-menu-header">
              {header}
            </div>
          ) : null}
          {items.map((item, i) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              autoFocus={i === 0}
              data-danger={item.danger}
              onClick={() => {
                setOpen(false);
                item.onSelect();
              }}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
};
