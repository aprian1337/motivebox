import React, { useEffect, useRef, useState } from "react";
import { PencilSimpleLine, Plus, UploadSimple } from "@phosphor-icons/react";
import { ConfirmDialog, Menu, Modal } from "@motivebox/ui";
import { studioApi, type CharacterResponse } from "../../lib/api.js";
import type { Studio } from "../../lib/useStudio.js";
import { Cost } from "../billing/Cost.js";
import { t, tx } from "../../lib/i18n.js";

/** The translations are kept with a capital, as the scene settings show them. */
const expressionName = (expression: string) =>
  t(expression.charAt(0).toUpperCase() + expression.slice(1)).toLowerCase();

const EXPRESSIONS = ["neutral", "curious", "explaining", "surprised"];
/** Film colors behind the cast, one per expression. */
const BACKDROPS = ["#B593FF", "#4CC38A", "#FCC24C", "#FF6DA6"];

const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err));

function descriptionOf(character: CharacterResponse): string {
  const { description } = (character.traits_json ?? {}) as {
    description?: unknown;
  };
  return typeof description === "string" ? description : "";
}

const backdrop = (i: number, filled: boolean) =>
  ({ "--sprite": filled ? BACKDROPS[i] : undefined }) as React.CSSProperties;

/** New drawings wait here: tick the good ones, the rest are thrown away. */
const Drafts: React.FC<{ studio: Studio; character: CharacterResponse }> = ({
  studio,
  character,
}) => {
  const [dropped, setDropped] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const drawn = EXPRESSIONS.filter((name) => character.draft_sprite_urls[name]);
  const kept = drawn.filter((name) => !dropped.includes(name));

  const keep = async (names: string[]) => {
    setBusy(true);
    setError(null);
    try {
      studio.upsertCharacter(
        await studioApi.keepDrawings(character.project_id, character.id, names)
      );
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  };

  return (
    <div className="mt-4 rounded-lg bg-muted p-4 sm:p-5">
      <p className="text-[15px] font-bold">
        {tx("New drawings of {name}", { name: character.name })}
      </p>
      <p className="mt-1 text-sm text-ink-secondary">
        {t("Untick the ones you do not want. Nothing changes until you keep them.")}
      </p>
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {drawn.map((name) => {
          const on = kept.includes(name);
          return (
            <label
              key={name}
              className="mb-sprite mb-draft"
              data-off={!on}
              style={backdrop(EXPRESSIONS.indexOf(name), true)}
            >
              <span>
                <img src={character.draft_sprite_urls[name]} alt="" />
              </span>
              <span className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() =>
                    setDropped((prev) =>
                      on ? [...prev, name] : prev.filter((other) => other !== name)
                    )
                  }
                />
                {name}
              </span>
            </label>
          );
        })}
      </div>
      {error ? (
        <p role="alert" className="mt-3 text-sm text-err">
          {error}
        </p>
      ) : null}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="mb-btn mb-btn-primary"
          disabled={busy || kept.length === 0}
          onClick={() => void keep(kept)}
        >
          {kept.length === drawn.length ? t("Keep all") : t("Keep {kept}", { kept: kept.length })}
        </button>
        <button type="button" className="mb-text-btn" disabled={busy} onClick={() => void keep([])}>
          {t("Throw all away")}
        </button>
      </div>
    </div>
  );
};

const CastMember: React.FC<{
  studio: Studio;
  character: CharacterResponse;
  onEdit: () => void;
}> = ({ studio, character, onEdit }) => {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const target = useRef("neutral");
  const description = descriptionOf(character);
  const { drawing } = character;
  const isDrawing = drawing?.status === "queued" || drawing?.status === "running";
  const isHost = character.role === "host";

  // Progress arrives as events; this covers one that was missed while the page slept.
  useEffect(() => {
    if (!isDrawing) return;
    const timer = window.setInterval(() => void studio.reloadCast().catch(() => undefined), 5000);
    return () => window.clearInterval(timer);
  }, [isDrawing, studio.reloadCast]);

  const attempt = async (label: string, task: () => Promise<void>) => {
    setBusy(label);
    setError(null);
    try {
      await task();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(null);
    }
  };

  const draw = () =>
    attempt("draw", async () => {
      await studioApi.drawCharacter(character.project_id, character.id);
      await Promise.all([studio.reloadCast(), studio.reloadBilling()]);
    });

  const upload = (file: File) =>
    attempt(target.current, async () => {
      studio.upsertCharacter(
        await studioApi.uploadSprite(character.project_id, character.id, target.current, file)
      );
    });

  return (
    <li className="py-7 first:pt-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-display text-xl font-extrabold tracking-[-0.02em]">
            {character.name}
          </h3>
          <p className="mt-1 max-w-[56ch] text-[15px] leading-relaxed text-ink-secondary">
            {isHost ? t("Host. ") : ""}
            {description || t("Not described yet.")}
          </p>
        </div>
        <Menu
          label={t("More for {name}", { name: character.name })}
          items={[
            { label: t("Edit"), onSelect: onEdit },
            ...(isHost
              ? []
              : [
                  {
                    label: t("Make host"),
                    onSelect: () =>
                      void attempt("host", async () => {
                        await studioApi.updateCharacter(character.project_id, character.id, {
                          role: "host",
                        });
                        await studio.reloadCast();
                      }),
                  },
                ]),
            {
              label: t("Remove"),
              danger: true,
              onSelect: () => setRemoving(true),
            },
          ]}
        />
      </div>

      <input
        ref={input}
        type="file"
        accept="image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void upload(file);
        }}
      />
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {EXPRESSIONS.map((expression, i) => {
          const url = character.sprite_urls[expression];
          return (
            <button
              key={expression}
              type="button"
              className="mb-sprite"
              style={backdrop(i, Boolean(url))}
              disabled={busy !== null}
              aria-label={t("{v} the {expression} drawing of {name}", {
                v: url ? t("Replace") : t("Upload"),
                expression: expressionName(expression),
                name: character.name,
              })}
              onClick={() => {
                target.current = expression;
                input.current?.click();
              }}
            >
              <span>
                {url ? (
                  <img src={url} alt="" loading="lazy" />
                ) : (
                  <UploadSimple size={22} aria-hidden="true" />
                )}
              </span>
              <span>{busy === expression ? t("Uploading...") : expressionName(expression)}</span>
            </button>
          );
        })}
      </div>

      {isDrawing ? (
        <div role="status" className="mt-4 text-sm text-ink-secondary">
          <p>
            {tx("Drawing {name}. This takes a minute or two, and you can leave the page.", {
              name: character.name,
            })}
          </p>
          <div className="mb-meter mt-2">
            <i style={{ width: `${Math.max(4, drawing.progress_pct)}%` }} />
          </div>
        </div>
      ) : Object.keys(character.draft_sprite_urls).length > 0 ? (
        <Drafts key={character.updated_at} studio={studio} character={character} />
      ) : (
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
          <button
            type="button"
            className="mb-btn"
            disabled={busy !== null || !description}
            onClick={() => void draw()}
          >
            <PencilSimpleLine size={16} aria-hidden="true" />
            {t("Draw from the description")}
            <Cost price={studio.billing?.character_price} />
          </button>
          <span className="text-sm text-ink-secondary">
            {t("Or click a picture to upload your own.")}
          </span>
        </div>
      )}
      {error || (drawing && !isDrawing) ? (
        <p role="alert" className="mt-3 text-sm text-err">
          {error ??
            t("The last drawing failed: {v}", { v: drawing?.last_error ?? t("no reason given") })}
        </p>
      ) : null}

      <ConfirmDialog
        open={removing}
        onOpenChange={setRemoving}
        title={t("Remove {name}?", { name: character.name })}
        body={t("New episodes will not have them. Episodes you already made keep their drawings.")}
        action={t("Remove")}
        onConfirm={() => studio.removeCharacter(character)}
      />
    </li>
  );
};

const CharacterForm: React.FC<{
  studio: Studio;
  character: CharacterResponse | null;
  onDone: () => void;
}> = ({ studio, character, onDone }) => {
  const [name, setName] = useState(character?.name ?? "");
  const [traits, setTraits] = useState(character ? descriptionOf(character) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studio.project) return;
    setBusy(true);
    setError(null);
    const body = {
      name: name.trim(),
      traits_json: {
        ...((character?.traits_json as object) ?? {}),
        description: traits.trim(),
      },
    };
    try {
      studio.upsertCharacter(
        character
          ? await studioApi.updateCharacter(character.project_id, character.id, body)
          : await studioApi.createCharacter(studio.project.id, {
              ...body,
              role: studio.characters.length === 0 ? "host" : "supporting",
            })
      );
      onDone();
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(e) => void submit(e)}>
      <div className="mb-field">
        <label className="mb-label" htmlFor="character-name">
          {t("Name")}
        </label>
        <input
          id="character-name"
          className="mb-input"
          autoFocus
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </div>
      <div className="mb-field">
        <label className="mb-label" htmlFor="character-traits">
          {t("What never changes about them")}
        </label>
        <textarea
          id="character-traits"
          className="mb-textarea"
          placeholder={t("Mid-20s, short curly hair, yellow raincoat, round glasses")}
          value={traits}
          onChange={(e) => setTraits(e.target.value)}
        />
      </div>
      <div className="mt-5 flex items-center justify-between gap-3">
        <p role="alert" className="text-sm text-err">
          {error}
        </p>
        <button
          type="submit"
          className="mb-btn mb-btn-primary mb-btn-lg"
          disabled={busy || !name.trim() || !traits.trim()}
        >
          {busy ? t("Saving...") : character ? t("Save") : t("Add character")}
        </button>
      </div>
    </form>
  );
};

/** The look of a cast without a server behind it. */
export const DemoCast: React.FC = () => (
  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
    {EXPRESSIONS.map((expression, i) => (
      <div key={expression} className="mb-sprite" style={backdrop(i, true)}>
        <span>
          <img src={`/cast/raka-${expression}.svg`} alt="" />
        </span>
        <span>{expressionName(expression)}</span>
      </div>
    ))}
  </div>
);

export const Cast: React.FC<{ studio: Studio }> = ({ studio }) => {
  const [form, setForm] = useState<CharacterResponse | "new" | null>(null);
  return (
    <>
      {studio.characters.length > 0 ? (
        <ul className="divide-y divide-line">
          {studio.characters.map((character) => (
            <CastMember
              key={character.id}
              studio={studio}
              character={character}
              onEdit={() => setForm(character)}
            />
          ))}
        </ul>
      ) : (
        <p className="mb-4 text-[15px] text-ink-secondary">
          {t("Nobody yet. Episodes work without a host too.")}
        </p>
      )}
      <button type="button" className="mb-btn" onClick={() => setForm("new")}>
        <Plus size={16} aria-hidden="true" />
        <span>{t("Add character")}</span>
      </button>
      <Modal
        open={form !== null}
        onOpenChange={(open) => setForm(open ? form : null)}
        title={form === "new" || !form ? t("Add character") : t("Edit {name}", { name: form.name })}
      >
        <CharacterForm
          studio={studio}
          character={form === "new" ? null : form}
          onDone={() => setForm(null)}
        />
      </Modal>
    </>
  );
};
