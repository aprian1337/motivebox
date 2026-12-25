import React, { useState } from "react";
import { Trash } from "@phosphor-icons/react";
import { BackdropPicture } from "@motivebox/compositions";
import type { StyleTokens } from "@motivebox/contracts";
import { LOOKS, sameStyle, wholeStyle } from "../lib/looks.js";
import { deleteOwnLook, useOwnLooks } from "../lib/ownLooks.js";
import { t, tx } from "../lib/i18n.js";

/** Shown before somebody asks for all of them. */
const FIRST = 8;

const LookTile: React.FC<{
  name: string;
  tokens: StyleTokens;
  picked: boolean;
  onPick: () => void;
}> = ({ name, tokens, picked, onPick }) => (
  <button
    type="button"
    className="mb-look"
    aria-pressed={picked}
    style={{
      background: tokens.surface_color,
      color: tokens.text_primary,
      fontFamily: tokens.font_display,
    }}
    onClick={onPick}
  >
    <BackdropPicture styleTokens={tokens} seed="" width={320} height={180} />
    <span className="flex gap-1" aria-hidden="true">
      <i style={{ background: tokens.brand_accent }} />
      <i style={{ background: tokens.highlight_accent }} />
    </span>
    {name}
  </button>
);

/** Every look in its own colors, font and backdrop: the workspace's own first, then the bundled. */
export const LookPicker: React.FC<{
  value: StyleTokens;
  onChange: (tokens: StyleTokens) => void;
}> = ({ value, onChange }) => {
  const own = useOwnLooks() ?? [];
  const [all, setAll] = useState(false);
  const [leaving, setLeaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The one in use stays in sight.
  const shown = LOOKS.filter((look, i) => all || i < FIRST || sameStyle(value, look.tokens));

  const remove = async (id: string) => {
    if (leaving !== id) {
      setLeaving(id);
      return;
    }
    setError(null);
    try {
      await deleteOwnLook(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLeaving(null);
    }
  };

  return (
    <div className="mb-field">
      {own.length > 0 ? (
        <>
          <p className="mb-label">{t("Your looks")}</p>
          <ul className="mb-5 grid grid-cols-2 gap-3" aria-label={t("Your looks")}>
            {own.map(({ id, name, style }) => (
              <li key={id}>
                <LookTile
                  name={name}
                  tokens={style}
                  picked={sameStyle(value, style)}
                  onPick={() => onChange(wholeStyle(style))}
                />
                <button
                  type="button"
                  className="mb-text-btn !min-h-8 text-xs"
                  aria-label={t("Delete {name}", { name })}
                  onClick={() => void remove(id)}
                  onBlur={() => setLeaving(null)}
                >
                  <Trash size={13} aria-hidden="true" />
                  {leaving === id ? t("Click again to delete") : t("Delete")}
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <div className="grid grid-cols-2 gap-3" role="group" aria-label={t("Looks")}>
        {shown.map((look) => (
          <LookTile
            key={look.name}
            name={look.name}
            tokens={look.tokens}
            picked={sameStyle(value, look.tokens)}
            onPick={() => onChange(wholeStyle(look.tokens))}
          />
        ))}
      </div>
      <button
        type="button"
        className="mb-text-btn mt-2"
        aria-expanded={all}
        onClick={() => setAll(!all)}
      >
        {all ? t("Show fewer") : tx("Show all {count} looks", { count: LOOKS.length })}
      </button>
      {error ? (
        <p role="alert" className="text-sm text-err">
          {error}
        </p>
      ) : null}
    </div>
  );
};
