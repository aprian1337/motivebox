import React, { useRef, useState } from "react";
import { Thumbnail } from "@remotion/player";
import { Plus, UploadSimple } from "@phosphor-icons/react";
import { MotiveboxComposition, calculateDurationInFrames } from "@motivebox/compositions";
import type { StyleTokens, VisualStylePreset } from "@motivebox/contracts";
import { Modal } from "../components/Modal.js";
import { StyleFields } from "../components/StyleInspectorTab.js";
import { studioApi, type CharacterResponse, type IdentityVersionResponse } from "../lib/api.js";
import { STARTER_ASSET_URLS, STARTER_SCENE_DOCUMENT } from "../lib/sampleProject.js";
import type { Studio } from "../lib/useStudio.js";

const PRESETS: Array<{
  id: VisualStylePreset;
  name: string;
  surface: string;
  accent: string;
  highlight: string;
  text: string;
}> = [
  { id: "editorial_2d", name: "Editorial", surface: "#0C0E12", accent: "#3DA9F4", highlight: "#3DC2E6", text: "#EEF2F6" },
  { id: "clean_motion_graphics", name: "Clean", surface: "#F5F7FA", accent: "#0B6BB0", highlight: "#0A7592", text: "#10161F" },
  { id: "paper_cutout", name: "Paper", surface: "#F3EBDD", accent: "#B4461F", highlight: "#2F6B4F", text: "#241D16" },
  { id: "cinematic_illustration", name: "Cinematic", surface: "#14110F", accent: "#E8A33D", highlight: "#D9694A", text: "#F5EFE6" },
];

const EXPRESSIONS = ["neutral", "curious", "explaining", "surprised"];

interface Draft {
  style: StyleTokens;
  provider: string;
  modelId: string;
  voiceId: string;
  pronunciation: string;
  tone: string;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

const asText = (value: unknown) => (typeof value === "string" ? value : "");

function draftFrom(identity: IdentityVersionResponse | null): Draft {
  const voice = asRecord(identity?.voice_bible_json);
  const story = asRecord(identity?.storytelling_bible_json);
  const rules = Array.isArray(voice.pronunciation_rules)
    ? (voice.pronunciation_rules as string[][])
    : [];
  return {
    style: {
      ...STARTER_SCENE_DOCUMENT.style_tokens,
      ...(identity?.style_bible_json as Partial<StyleTokens> | undefined),
    },
    provider: asText(voice.provider),
    modelId: asText(voice.model_id),
    voiceId: asText(voice.voice_id),
    pronunciation: rules.map(([term, spoken]) => `${term} = ${spoken}`).join("\n"),
    tone: asText(story.tone_rules),
  };
}

function parsePronunciation(text: string): string[][] {
  return text
    .split("\n")
    .map((line) => line.split("=").map((part) => part.trim()))
    .filter((pair) => pair.length === 2 && pair[0] && pair[1]);
}

/** Real frames from the demo episode, drawn with the look being edited. */
const LookPreview: React.FC<{ style: StyleTokens }> = ({ style }) => {
  const document = { ...STARTER_SCENE_DOCUMENT, style_tokens: style };
  return (
    <div className="grid grid-cols-3 gap-2" aria-hidden="true">
      {[60, 235, 320].map((frame) => (
        <Thumbnail
          key={frame}
          component={MotiveboxComposition}
          inputProps={{ document, assetUrls: STARTER_ASSET_URLS, includeAudioPreview: false }}
          frameToDisplay={frame}
          durationInFrames={calculateDurationInFrames(document)}
          fps={document.canvas.fps}
          compositionWidth={document.canvas.width}
          compositionHeight={document.canvas.height}
          style={{ width: "100%", borderRadius: 2 }}
        />
      ))}
    </div>
  );
};

const CastMember: React.FC<{ studio: Studio; character: CharacterResponse }> = ({
  studio,
  character,
}) => {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const target = useRef("neutral");
  const description = asText(asRecord(character.traits_json).description);

  const upload = async (file: File) => {
    const expression = target.current;
    setBusy(expression);
    setError(null);
    try {
      studio.upsertCharacter(
        await studioApi.uploadSprite(character.project_id, character.id, expression, file)
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <li className="py-5 first:pt-0">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-semibold text-ink">{character.name}</h3>
        <span className="text-xs text-ink-muted">
          {character.role === "host" ? "Host" : "Supporting cast"}
        </span>
      </div>
      {description ? (
        <p className="mt-1 text-xs leading-relaxed text-ink-secondary">{description}</p>
      ) : null}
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
      <div className="mt-3 grid grid-cols-4 gap-2">
        {EXPRESSIONS.map((expression) => {
          const url = character.sprite_urls[expression];
          return (
            <button
              key={expression}
              type="button"
              className="mb-sprite"
              disabled={busy !== null}
              aria-label={`${url ? "Replace" : "Upload"} the ${expression} drawing of ${character.name}`}
              onClick={() => {
                target.current = expression;
                input.current?.click();
              }}
            >
              <span className="mb-sprite-art">
                {url ? (
                  <img src={url} alt="" loading="lazy" />
                ) : (
                  <UploadSimple size={16} aria-hidden="true" />
                )}
              </span>
              <span>{busy === expression ? "Uploading..." : expression}</span>
            </button>
          );
        })}
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-xs text-err">
          {error}
        </p>
      ) : null}
    </li>
  );
};

const NewCharacterForm: React.FC<{ studio: Studio; onDone: () => void }> = ({ studio, onDone }) => {
  const [name, setName] = useState("");
  const [traits, setTraits] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studio.project) return;
    setBusy(true);
    setError(null);
    try {
      studio.upsertCharacter(
        await studioApi.createCharacter(studio.project.id, {
          name: name.trim(),
          role: studio.characters.length === 0 ? "host" : "supporting",
          traits_json: { description: traits.trim() },
        })
      );
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(e) => void submit(e)}>
      <div className="mb-field-group">
        <label className="mb-label" htmlFor="character-name">
          Name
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
      <div className="mb-field-group">
        <label className="mb-label" htmlFor="character-traits">
          What never changes about them
        </label>
        <textarea
          id="character-traits"
          className="mb-textarea"
          placeholder="Clothes, hair, glasses, colors"
          value={traits}
          onChange={(e) => setTraits(e.target.value)}
        />
      </div>
      <div className="mt-5 flex items-center justify-between gap-3 border-t border-line pt-4">
        <p role="alert" className="text-xs text-err">
          {error}
        </p>
        <button
          type="submit"
          className="mb-btn mb-btn-primary mb-btn-lg"
          disabled={busy || !name.trim() || !traits.trim()}
        >
          {busy ? "Adding..." : "Add character"}
        </button>
      </div>
    </form>
  );
};

const Section: React.FC<{ title: string; hint: string; children: React.ReactNode }> = ({
  title,
  hint,
  children,
}) => (
  <section className="mb-story-section" aria-label={title}>
    <div>
      <h2 className="font-display text-[15px] font-semibold tracking-[-0.01em] text-ink">
        {title}
      </h2>
      <p className="mt-1 text-xs leading-relaxed text-ink-secondary">{hint}</p>
    </div>
    <div className="min-w-0">{children}</div>
  </section>
);

const IdentityEditor: React.FC<{ studio: Studio }> = ({ studio }) => {
  const { identity, demo } = studio;
  const [saved, setSaved] = useState(() => draftFrom(identity));
  const [draft, setDraft] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const patch = (next: Partial<Draft>) => setDraft((prev) => ({ ...prev, ...next }));

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await studio.saveIdentity({
        style: draft.style,
        voice: {
          provider: draft.provider || null,
          model_id: draft.modelId.trim() || null,
          voice_id: draft.voiceId.trim() || null,
          pronunciation_rules: parsePronunciation(draft.pronunciation),
        },
        storytelling: { tone_rules: draft.tone.trim() },
      });
      setSaved(draft);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-[1040px] px-4 pb-24 md:px-8">
      <Section title="Look" hint="Colors and fonts every new episode starts with.">
        <LookPreview style={draft.style} />
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className="mb-choice justify-between"
              data-selected={
                draft.style.surface_color === preset.surface &&
                draft.style.brand_accent === preset.accent
              }
              onClick={() =>
                patch({
                  style: {
                    ...draft.style,
                    preset: preset.id,
                    surface_color: preset.surface,
                    brand_accent: preset.accent,
                    highlight_accent: preset.highlight,
                    text_primary: preset.text,
                  },
                })
              }
            >
              <span>{preset.name}</span>
              <span className="flex border border-line-strong" aria-hidden="true">
                {[preset.surface, preset.accent, preset.text].map((color) => (
                  <span key={color} className="h-4 w-2.5" style={{ background: color }} />
                ))}
              </span>
            </button>
          ))}
        </div>
        <div className="mt-5 max-w-[420px]">
          <StyleFields
            styleTokens={draft.style}
            onChangeStyle={(style) => patch({ style: { ...draft.style, ...style } })}
          />
        </div>
      </Section>

      <Section
        title="Cast"
        hint="Transparent PNG or WebP, one drawing per expression. They are reused in every episode, so they cost nothing to show again."
      >
        {demo ? (
          <div className="grid grid-cols-4 gap-2">
            {EXPRESSIONS.map((expression) => (
              <div key={expression} className="mb-sprite">
                <span className="mb-sprite-art">
                  <img src={`/cast/raka-${expression}.svg`} alt="" />
                </span>
                <span>{expression}</span>
              </div>
            ))}
          </div>
        ) : (
          <>
            {studio.characters.length > 0 ? (
              <ul className="divide-y divide-line">
                {studio.characters.map((character) => (
                  <CastMember key={character.id} studio={studio} character={character} />
                ))}
              </ul>
            ) : (
              <p className="mb-4 text-[13px] text-ink-secondary">
                Nobody yet. Episodes work without a host too.
              </p>
            )}
            <button type="button" className="mb-btn" onClick={() => setAdding(true)}>
              <Plus size={13} aria-hidden="true" />
              <span>Add character</span>
            </button>
          </>
        )}
      </Section>

      <Section title="Voice" hint="Leave a field empty to use the server's default.">
        <div className="grid gap-x-3 sm:grid-cols-2">
          <div className="mb-field-group sm:col-span-2">
            <label className="mb-label" htmlFor="voice-provider">
              Provider
            </label>
            <select
              id="voice-provider"
              className="mb-select"
              value={draft.provider}
              onChange={(e) => patch({ provider: e.target.value, modelId: "", voiceId: "" })}
            >
              <option value="">Server default</option>
              <option value="openrouter_tts">OpenRouter</option>
              <option value="elevenlabs_direct">ElevenLabs</option>
            </select>
          </div>
          <div className="mb-field-group">
            <label className="mb-label" htmlFor="voice-id">
              Voice ID
            </label>
            <input
              id="voice-id"
              className="mb-input mb-mono"
              value={draft.voiceId}
              spellCheck={false}
              onChange={(e) => patch({ voiceId: e.target.value })}
            />
          </div>
          <div className="mb-field-group">
            <label className="mb-label" htmlFor="voice-model">
              Model
            </label>
            <input
              id="voice-model"
              className="mb-input mb-mono"
              value={draft.modelId}
              spellCheck={false}
              onChange={(e) => patch({ modelId: e.target.value })}
            />
          </div>
        </div>
        <div className="mb-field-group">
          <label className="mb-label" htmlFor="voice-pronunciation">
            Pronunciation, one per line
          </label>
          <textarea
            id="voice-pronunciation"
            className="mb-textarea mb-mono"
            placeholder="QRIS = kris"
            value={draft.pronunciation}
            onChange={(e) => patch({ pronunciation: e.target.value })}
          />
        </div>
      </Section>

      <Section title="Tone" hint="Every script is written to these rules.">
        <textarea
          aria-label="Tone"
          className="mb-textarea"
          value={draft.tone}
          onChange={(e) => patch({ tone: e.target.value })}
        />
      </Section>

      {dirty && !demo ? (
        <div className="mb-save-bar">
          <p role={error ? "alert" : undefined} className={error ? "text-err" : ""}>
            {error ?? "Finished episodes keep the version they were made with."}
          </p>
          <div className="flex shrink-0 gap-2">
            <button type="button" className="mb-btn" onClick={() => setDraft(saved)}>
              Discard
            </button>
            <button
              type="button"
              className="mb-btn mb-btn-primary"
              disabled={busy}
              onClick={() => void save()}
            >
              {busy ? "Saving..." : `Save as version ${(identity?.version_num ?? 0) + 1}`}
            </button>
          </div>
        </div>
      ) : null}

      <Modal open={adding} onOpenChange={setAdding} title="Add character">
        <NewCharacterForm studio={studio} onDone={() => setAdding(false)} />
      </Modal>
    </div>
  );
};

export const IdentityWorkspace: React.FC<{ studio: Studio }> = ({ studio }) =>
  studio.demo || studio.identity ? (
    <IdentityEditor key={studio.project?.id ?? "demo"} studio={studio} />
  ) : (
    <div role="status" className="px-5 py-20 text-sm text-ink-secondary">
      Opening identity...
    </div>
  );
