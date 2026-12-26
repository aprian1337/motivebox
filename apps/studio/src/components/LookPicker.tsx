import React, { useState } from "react";
import { MagnifyingGlass, Trash } from "@phosphor-icons/react";
import { BackdropPicture } from "@motivebox/compositions";
import type { StyleTokens } from "@motivebox/contracts";
import { LOOK_GROUPS, LOOKS, type Look, sameStyle, wholeStyle } from "../lib/looks.js";
import { deleteOwnLook, useOwnLooks } from "../lib/ownLooks.js";
import { t } from "../lib/i18n.js";

/** Shown before somebody asks for more, and how many come with each press. */
const FIRST = 12;
const MORE = 24;

const GROUP_NAMES = new Map(LOOK_GROUPS);

/** What a search looks through: the name on screen, the English one and the kind. */
const wordsOf = ({ id, name, group }: Look) =>
  `${name} ${id.replaceAll("-", " ")} ${GROUP_NAMES.get(group)}`.toLowerCase();

/** One look as a picture with its name: a bundled one, one of the workspace's own, or a mix. */
export const LookSample: React.FC<{ value: StyleTokens }> = ({ value }) => {
  const own = useOwnLooks()?.find(({ style }) => sameStyle(value, style));
  const look = LOOKS.find(({ tokens }) => sameStyle(value, tokens));
  return (
    <span className="mb-look-sample">
      {look ? (
        <img src={`${import.meta.env.BASE_URL}looks/${look.id}.webp`} alt="" />
      ) : (
        <span style={{ background: value.surface_color }}>
          <BackdropPicture styleTokens={value} seed="" width={320} height={240} />
          <i style={{ background: value.brand_accent }} />
          <i style={{ background: value.highlight_accent }} />
        </span>
      )}
      <strong>{look?.name ?? own?.name ?? t("A look of your own")}</strong>
    </span>
  );
};

const OwnLookTile: React.FC<{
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

/** A picture that was drawn in this look, by the renderer that makes the videos. */
const LookTile: React.FC<{
  look: Look;
  picked: boolean;
  onPick: () => void;
}> = ({ look, picked, onPick }) => (
  <button type="button" className="mb-look-card" aria-pressed={picked} onClick={onPick}>
    <img
      src={`${import.meta.env.BASE_URL}looks/${look.id}.webp`}
      alt=""
      width={480}
      height={360}
      loading="lazy"
      decoding="async"
      style={{ background: look.tokens.surface_color }}
    />
    {look.name}
  </button>
);

/** The workspace's own looks first, then the bundled ones, by search, by kind or one after another. */
export const LookPicker: React.FC<{
  value: StyleTokens;
  onChange: (tokens: StyleTokens) => void;
}> = ({ value, onChange }) => {
  const own = useOwnLooks() ?? [];
  const [search, setSearch] = useState("");
  const [group, setGroup] = useState("");
  const [limit, setLimit] = useState(FIRST);
  const [leaving, setLeaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const asked = search.toLowerCase().split(/\s+/).filter(Boolean);
  const found = LOOKS.filter(
    (look) =>
      (!group || look.group === group) && asked.every((word) => wordsOf(look).includes(word))
  );
  // The one in use stays in sight.
  const shown = found.filter((look, i) => i < limit || sameStyle(value, look.tokens));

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
                <OwnLookTile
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
      <div className="mb-look-filter">
        <label>
          <MagnifyingGlass size={16} aria-hidden="true" />
          <input
            type="search"
            className="mb-input"
            aria-label={t("Search looks")}
            placeholder={t("Search looks")}
            value={search}
            maxLength={40}
            // Enter would send the form around it.
            onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
            onChange={(e) => {
              setSearch(e.target.value);
              setLimit(FIRST);
            }}
          />
        </label>
        <select
          className="mb-select"
          aria-label={t("Kind of look")}
          value={group}
          onChange={(e) => {
            setGroup(e.target.value);
            setLimit(FIRST);
          }}
        >
          <option value="">{t("All kinds")}</option>
          {LOOK_GROUPS.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </div>
      <p className="mb-3 text-sm text-ink-secondary" role="status">
        {found.length > 0
          ? t("{count} looks", { count: found.length })
          : t("No look is called that. Try another word, such as paper or film.")}
      </p>
      <div className="mb-looks" role="group" aria-label={t("Looks")}>
        {shown.map((look) => (
          <LookTile
            key={look.id}
            look={look}
            picked={sameStyle(value, look.tokens)}
            onPick={() => onChange(wholeStyle(look.tokens))}
          />
        ))}
      </div>
      {found.length > FIRST ? (
        <button
          type="button"
          className="mb-text-btn mt-2"
          onClick={() => setLimit(limit < found.length ? limit + MORE : FIRST)}
        >
          {limit < found.length ? t("Show more") : t("Show fewer")}
        </button>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-err">
          {error}
        </p>
      ) : null}
    </div>
  );
};
