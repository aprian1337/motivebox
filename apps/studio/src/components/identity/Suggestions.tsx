import React, { useMemo, useState } from "react";
import { ArrowRight } from "@phosphor-icons/react";
import { FONT_PAIRINGS } from "@motivebox/compositions";
import type { StyleTokens } from "@motivebox/contracts";
import type { IdentitySuggestion } from "../../lib/api.js";
import { CC0_BGM_TRACKS } from "../../lib/audioCatalog.js";
import { asCaptionLook, episodeDefaults, identityStyle } from "../../lib/episodeDefaults.js";
import { STARTER_ASSET_URLS, STARTER_SCENE_DOCUMENT } from "../../lib/sampleProject.js";
import type { Studio } from "../../lib/useStudio.js";
import { CAPTION_STYLES } from "../editor/CaptionLook.js";
import { SceneStill } from "../SceneStill.js";
import { shortDate } from "../PublishForm.js";
import { t, tx } from "../../lib/i18n.js";

const FIELD_NAMES: Record<string, string> = {
  preset: t("Drawing style"),
  surface_color: t("Background"),
  brand_accent: t("Accent"),
  highlight_accent: t("Highlight"),
  text_primary: t("Text"),
  font_display: "Headline font",
  font_body: "Text font",
  style: "Caption style",
  position: t("Caption position"),
  font_scale_pct: "Caption size",
  max_words_per_chunk: t("Words at a time"),
  bgm_asset_id: "Music",
};

function valueName(field: string, value: unknown): string {
  if (field === "bgm_asset_id") {
    return value === null
      ? "none"
      : (CC0_BGM_TRACKS.find((one) => one.assetId === value)?.title ?? t("another track"));
  }
  if (field === "font_display" || field === "font_body") {
    const font = String(value).split(",")[0] ?? "";
    return font.replace(/['"]|\sVariable/g, "");
  }
  if (field === "style") {
    return CAPTION_STYLES.find((s) => s.value === value)?.label.toLowerCase() ?? String(value);
  }
  if (field === "font_scale_pct") return `${String(value)}%`;
  return String(value).replaceAll("_", " ");
}

const Value: React.FC<{ field: string; value: unknown }> = ({ field, value }) => {
  const color = typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : null;
  return (
    <span className="inline-flex items-center gap-1.5">
      {color ? (
        <span
          aria-hidden="true"
          className="size-4 rounded-full border border-line-strong"
          style={{ background: color }}
        />
      ) : null}
      <span className={color ? "mb-mono text-sm" : ""}>{valueName(field, value)}</span>
    </span>
  );
};

/** The episodes a suggestion comes from, so nobody has to take it on trust. */
const Evidence: React.FC<{ suggestions: IdentitySuggestion[] }> = ({ suggestions }) => {
  const episodes = new Map(suggestions.flatMap((s) => s.evidence.map((e) => [e.video_id, e])));
  const single = suggestions.length === 1 ? suggestions[0] : undefined;
  return (
    <details className="mt-3 text-sm text-ink-secondary">
      <summary className="mb-text-btn inline-flex cursor-pointer !min-h-9">
        {tx("Seen in {size} episodes", { size: episodes.size })}
      </summary>
      <ul className="mt-1 grid gap-1.5">
        {[...episodes.values()].map((line) => (
          <li key={line.video_id}>
            <span className="font-semibold text-ink">{line.video_title}</span>
            {single && ["script_rule", "scene_rule", "sign_off"].includes(single.kind) ? (
              <span className="block">
                {line.before || "nothing"} <span aria-label="became">→</span>{" "}
                {line.after || t("left out")}
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </details>
  );
};

type Answer = (accept: Array<{ key: string; text?: string }>, dismiss: string[]) => Promise<void>;

const Buttons: React.FC<{
  busy: boolean;
  disabled: boolean;
  label: string;
  onAccept: () => void;
  onDismiss: () => void;
}> = ({ busy, disabled, label, onAccept, onDismiss }) => (
  <div className="mt-5 flex flex-wrap gap-2">
    <button type="button" className="mb-btn" disabled={disabled || busy} onClick={onAccept}>
      {busy ? t("Saving...") : label}
    </button>
    <button
      type="button"
      className="mb-btn !bg-transparent"
      disabled={disabled || busy}
      onClick={onDismiss}
    >
      {t("Not for this project")}
    </button>
  </div>
);

interface CardProps {
  studio: Studio;
  suggestions: IdentitySuggestion[];
  busy: boolean;
  disabled: boolean;
  onAnswer: Answer;
}

/** Settings are shown as they are and as they would be, on a real frame. */
const SettingsCard: React.FC<CardProps> = ({ studio, suggestions, busy, disabled, onAnswer }) => {
  const [left, setLeft] = useState<string[]>([]);
  const picked = suggestions.filter((s) => !left.includes(s.key));
  const frames = useMemo(() => {
    const now = {
      ...STARTER_SCENE_DOCUMENT,
      style_tokens: identityStyle(studio.identity),
      captions: {
        ...STARTER_SCENE_DOCUMENT.captions,
        ...asCaptionLook(episodeDefaults(studio.identity)),
      },
    };
    const changes = (kind: IdentitySuggestion["kind"]) =>
      Object.fromEntries(
        suggestions
          .filter((s) => s.kind === kind && !left.includes(s.key))
          .map((s) => [s.field, s.proposed])
      );
    const next = {
      ...now,
      style_tokens: { ...now.style_tokens, ...changes("look") } as StyleTokens,
      captions: { ...now.captions, ...changes("captions") },
    };
    return { now, next };
  }, [left, studio.identity, suggestions]);
  const visible = suggestions.some((s) => s.kind !== "music");

  return (
    <li className="grid gap-6 border-t border-line py-7 sm:grid-cols-[minmax(0,1fr)_auto]">
      <div className="min-w-0">
        <h3 className="font-display text-xl font-extrabold tracking-[-0.03em]">
          {t("You keep changing how episodes start")}
        </h3>
        <ul className="mt-3">
          {suggestions.map((s) => (
            <li key={s.key}>
              <label className="mb-check">
                <input
                  type="checkbox"
                  checked={!left.includes(s.key)}
                  onChange={(e) =>
                    setLeft((prev) =>
                      e.target.checked ? prev.filter((k) => k !== s.key) : [...prev, s.key]
                    )
                  }
                />
                <span className="flex flex-wrap items-center gap-x-2">
                  <span className="font-semibold">{FIELD_NAMES[s.field] ?? s.field}</span>
                  <Value field={s.field} value={s.current} />
                  <ArrowRight size={14} aria-label="to" className="text-ink-muted" />
                  <Value field={s.field} value={s.proposed} />
                </span>
              </label>
            </li>
          ))}
        </ul>
        <Evidence suggestions={suggestions} />
        <Buttons
          busy={busy}
          disabled={disabled}
          label={t("Start new episodes this way")}
          onAccept={() =>
            void onAnswer(
              picked.map((s) => ({ key: s.key })),
              left
            )
          }
          onDismiss={() =>
            void onAnswer(
              [],
              suggestions.map((s) => s.key)
            )
          }
        />
      </div>
      {visible ? (
        <div className="flex gap-3 max-sm:order-first">
          {(["now", "next"] as const).map((name) => (
            <figure key={name} className="w-[128px]">
              <div className="overflow-hidden rounded-md">
                <SceneStill document={frames[name]} assetUrls={STARTER_ASSET_URLS} atMs={7800} />
              </div>
              <figcaption className="mt-2 text-sm text-ink-secondary">
                {name === "now" ? t("Now") : t("Your way")}
              </figcaption>
            </figure>
          ))}
        </div>
      ) : null}
    </li>
  );
};

const RULE_TITLES: Partial<Record<IdentitySuggestion["kind"], string>> = {
  script_rule: t("Add this to how scripts are written"),
  scene_rule: t("Add this to how scenes go"),
  sign_off: t("End every episode with this line"),
};

/** The creator has the last word on the wording. */
const RuleCard: React.FC<CardProps> = ({ suggestions, busy, disabled, onAnswer }) => {
  const suggestion = suggestions[0]!;
  const [text, setText] = useState(String(suggestion.proposed));
  const id = `suggestion-${suggestion.key}`;
  return (
    <li className="border-t border-line py-7">
      <label htmlFor={id}>
        <h3 className="font-display text-xl font-extrabold tracking-[-0.03em]">
          {RULE_TITLES[suggestion.kind]}
        </h3>
      </label>
      <textarea
        id={id}
        className="mb-textarea mt-3 !min-h-11"
        rows={1}
        maxLength={suggestion.kind === "sign_off" ? 200 : 300}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <Evidence suggestions={suggestions} />
      <Buttons
        busy={busy}
        disabled={disabled}
        label={suggestion.kind === "sign_off" ? t("Use this line") : t("Add the rule")}
        onAccept={() => void onAnswer([{ key: suggestion.key, text }], [])}
        onDismiss={() => void onAnswer([], [suggestion.key])}
      />
    </li>
  );
};

/** Edits a creator keeps making, offered as a change to the identity. Nothing changes by itself. */
export const Suggestions: React.FC<{ studio: Studio; blocked: boolean }> = ({
  studio,
  blocked,
}) => {
  const { inbox } = studio;
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!inbox || (inbox.open.length === 0 && inbox.answered.length === 0)) return null;

  const isSetting = (s: IdentitySuggestion) => ["look", "captions", "music"].includes(s.kind);
  const settings = inbox.open.filter(isSetting);
  const rules = inbox.open.filter((s) => !isSetting(s));

  const answer =
    (card: string): Answer =>
    async (accept, dismiss) => {
      setBusy(card);
      setError(null);
      try {
        await studio.answerSuggestions({ accept, dismiss });
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(null);
      }
    };
  const card = (key: string, suggestions: IdentitySuggestion[]) => ({
    studio,
    suggestions,
    busy: busy === key,
    disabled: blocked || studio.readOnly || busy !== null,
    onAnswer: answer(key),
  });

  return (
    <section aria-label={t("Suggestions")} className="mb-step">
      {inbox.open.length > 0 ? (
        <>
          <h2>{t("Learned from your edits")}</h2>
          <p className="mt-2 mb-6 max-w-[60ch] text-[15px] text-ink-secondary">
            {blocked
              ? t("Save or discard your changes below, then answer these.")
              : t(
                  "You made the same change in several episodes. Take it over here and new episodes start with it."
                )}
          </p>
          {error ? (
            <p role="alert" className="mb-4 text-[15px] text-err">
              {error}
            </p>
          ) : null}
          <ul className="border-b border-line">
            {settings.length > 0 ? (
              <SettingsCard
                key={settings.map((s) => s.key).join()}
                {...card("settings", settings)}
              />
            ) : null}
            {rules.map((rule) => (
              <RuleCard key={rule.key} {...card(rule.key, [rule])} />
            ))}
          </ul>
        </>
      ) : null}
      {inbox.answered.length > 0 ? (
        <details className="mt-4 text-[15px]">
          <summary className="mb-text-btn inline-flex cursor-pointer">
            {t("Earlier answers")}
          </summary>
          <ul className="mt-2 divide-y divide-line">
            {inbox.answered.map((a) => (
              <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-x-6 py-3">
                <span className="min-w-0">
                  {isSetting(a.suggestion)
                    ? `${FIELD_NAMES[a.suggestion.field] ?? a.suggestion.field}: ${valueName(a.suggestion.field, a.suggestion.proposed)}`
                    : String(a.suggestion.proposed)}
                </span>
                <span className="text-sm text-ink-secondary">
                  {a.accepted
                    ? t("Taken over in version {v}", { v: a.version_num ?? "" })
                    : t("Not for this project")}
                  {a.answered_by_name ? `, ${a.answered_by_name}` : ""}, {shortDate(a.created_at)}
                </span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
};
