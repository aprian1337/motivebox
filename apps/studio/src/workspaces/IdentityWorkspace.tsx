import React, { useEffect, useState } from "react";
import {
  ArrowsClockwise,
  FloppyDisk,
  LockKey,
  Plus,
  UserCircleCheck,
} from "@phosphor-icons/react";
import type { SceneDocumentV1, VisualStylePreset } from "@motivebox/contracts";
import { studioApi, type CharacterResponse } from "../lib/api.js";

export interface IdentityWorkspaceProps {
  projectId: string | null;
  serverOnline: boolean;
  document: SceneDocumentV1;
  onChangeDocument: (next: SceneDocumentV1) => void;
}

const STYLE_PRESETS: Array<{
  id: VisualStylePreset;
  name: string;
  desc: string;
  surface: string;
  accent: string;
  highlight: string;
  text: string;
}> = [
  {
    id: "editorial_2d",
    name: "Editorial 2D",
    desc: "Graphite carbon canvas with signal cerulean accents and flat geometric shapes.",
    surface: "#0C0E12",
    accent: "#3DA9F4",
    highlight: "#3DC2E6",
    text: "#EEF2F6",
  },
  {
    id: "clean_motion_graphics",
    name: "Clean Motion Graphics",
    desc: "High-contrast studio backdrop tuned for quantitative charts and stat callouts.",
    surface: "#10151E",
    accent: "#3DA9F4",
    highlight: "#EEF2F6",
    text: "#EEF2F6",
  },
  {
    id: "paper_cutout",
    name: "Editorial Daylight Paper",
    desc: "Warm daylight surface with deep ocean ink and crisp editorial contrast.",
    surface: "#F5F7FA",
    accent: "#0B6BB0",
    highlight: "#0A7592",
    text: "#10161F",
  },
  {
    id: "cinematic_illustration",
    name: "Cinematic Illustration",
    desc: "Deep stage void framing full-bleed multi-scene vector compositions.",
    surface: "#080A0D",
    accent: "#3DA9F4",
    highlight: "#3DC2E6",
    text: "#EEF2F6",
  },
];

interface LocalCharacter {
  id: string;
  name: string;
  role: string;
  traits: string;
  expressions: string[];
}

const DEFAULT_CHARACTERS: LocalCharacter[] = [
  {
    id: "char-raka",
    name: "Raka",
    role: "Main Narrator Host",
    traits:
      "Male host, mid-20s, structured cerulean overshirt over charcoal tee, round dark-rimmed glasses, expressive eyebrows, clean 2D editorial linework.",
    expressions: ["neutral", "curious", "explaining", "surprised"],
  },
];

export const IdentityWorkspace: React.FC<IdentityWorkspaceProps> = ({
  projectId,
  serverOnline,
  document,
  onChangeDocument,
}) => {
  const [voiceProvider, setVoiceProvider] = useState<"openrouter_tts" | "elevenlabs_direct">(
    "openrouter_tts"
  );
  const [voiceModel, setVoiceModel] = useState("elevenlabs/eleven-v4");
  const [voiceId, setVoiceId] = useState("default");
  const [pronunciationText, setPronunciationText] = useState(
    "DOMS = doms\nLUFS = lafs\nQRIS = kris"
  );
  const [toneRules, setToneRules] = useState(
    "Conversational English (you/we), hook in first 2.5 seconds, zero clickbait exaggeration, cite peer-reviewed sources."
  );
  const [characters, setCharacters] = useState<LocalCharacter[]>(DEFAULT_CHARACTERS);
  const [newCharName, setNewCharName] = useState("");
  const [newCharTraits, setNewCharTraits] = useState("");
  const [versionNum, setVersionNum] = useState<number>(1);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ tone: "ok" | "error" | "info"; text: string } | null>(
    null
  );

  useEffect(() => {
    if (!serverOnline || !projectId) return;
    let active = true;
    studioApi
      .listCharacters(projectId)
      .then((rows: CharacterResponse[]) => {
        if (!active || rows.length === 0) return;
        setCharacters(
          rows.map((r) => ({
            id: r.id,
            name: r.name,
            role: r.role,
            traits:
              typeof r.traits_json === "object" && r.traits_json && "description" in r.traits_json
                ? String((r.traits_json as Record<string, unknown>).description)
                : JSON.stringify(r.traits_json),
            expressions: ["neutral", "curious", "explaining", "surprised"],
          }))
        );
      })
      .catch(() => {
        // Keep starter cast if project has none yet
      });
    return () => {
      active = false;
    };
  }, [projectId, serverOnline]);

  const applyPreset = (preset: (typeof STYLE_PRESETS)[number]) => {
    onChangeDocument({
      ...document,
      style_tokens: {
        ...document.style_tokens,
        preset: preset.id,
        surface_color: preset.surface,
        brand_accent: preset.accent,
        highlight_accent: preset.highlight,
        text_primary: preset.text,
      },
    });
    setNotice({
      tone: "info",
      text: `Applied "${preset.name}" style tokens live to Studio Canvas preview.`,
    });
  };

  const handleSaveIdentityVersion = async () => {
    if (!serverOnline || !projectId) {
      setVersionNum((v) => v + 1);
      setNotice({
        tone: "info",
        text: `Preview Mode: Identity snapshot v${versionNum + 1} updated locally. Connect motivebox-server to persist immutable version in PostgreSQL.`,
      });
      return;
    }

    setSaving(true);
    setNotice(null);
    try {
      const saved = await studioApi.createIdentityVersion(projectId, {
        style_bible_json: document.style_tokens as unknown as Record<string, unknown>,
        voice_bible_json: {
          provider: voiceProvider,
          model_id: voiceModel,
          voice_id: voiceId,
          pronunciation_rules: pronunciationText
            .split("\n")
            .map((l) => l.split("=").map((s) => s.trim()))
            .filter((pair) => pair.length === 2 && pair[0] && pair[1]),
        },
        storytelling_bible_json: {
          language: "en",
          tone_rules: toneRules,
        },
        locks_json: {
          enforce_palette: true,
          require_character_reference: true,
        },
      });
      setVersionNum(saved.version_num);
      setNotice({
        tone: "ok",
        text: `Saved immutable Project Identity v${saved.version_num}. Existing videos remain pinned to their original version.`,
      });
    } catch (err) {
      setNotice({
        tone: "error",
        text: `Could not save identity version: ${err instanceof Error ? err.message : "unknown error"}`,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleAddCharacter = async () => {
    const name = newCharName.trim();
    const traits = newCharTraits.trim();
    if (!name || !traits) return;

    if (serverOnline && projectId) {
      try {
        const created = await studioApi.createCharacter(projectId, {
          name,
          role: "Supporting Cast",
          traits_json: { description: traits },
        });
        setCharacters((prev) => [
          ...prev,
          {
            id: created.id,
            name: created.name,
            role: created.role,
            traits,
            expressions: ["neutral", "curious", "explaining", "surprised"],
          },
        ]);
      } catch (err) {
        setNotice({
          tone: "error",
          text: `Failed to add character: ${err instanceof Error ? err.message : "unknown error"}`,
        });
        return;
      }
    } else {
      setCharacters((prev) => [
        ...prev,
        {
          id: `char-${Date.now()}`,
          name,
          role: "Supporting Cast",
          traits,
          expressions: ["neutral", "curious", "explaining", "surprised"],
        },
      ]);
    }
    setNewCharName("");
    setNewCharTraits("");
    setNotice({ tone: "ok", text: `Added "${name}" to the locked Character Bible.` });
  };

  return (
    <section
      aria-label="Project Identity and Character Bible"
      className="flex min-h-0 flex-1 flex-col bg-canvas"
    >
      {/* Top Channel Bible Lock Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3 md:px-6">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-base font-semibold tracking-[-0.02em] text-ink sm:text-lg">
              Project Identity &amp; Character Bible
            </h1>
            <span className="inline-flex items-center gap-1 rounded-sm border border-line bg-inset px-2 py-0.5 font-mono text-[11px] text-accent-text">
              <LockKey size={12} aria-hidden="true" />
              <span>LOCKED · v{versionNum}</span>
            </span>
          </div>
          <p className="mt-0.5 text-xs text-ink-secondary">
            Immutable visual style, cast sprites, and pronunciation rules inherited by new episodes.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {/* Active Composition Swatch Specimen */}
          <div
            className="hidden items-center gap-1.5 rounded-sm border border-line bg-inset px-2.5 py-1 sm:inline-flex"
            title="Active composition tokens"
          >
            <span className="font-mono text-[10px] text-ink-muted">
              {document.style_tokens.preset}
            </span>
            {[
              document.style_tokens.surface_color,
              document.style_tokens.brand_accent,
              document.style_tokens.highlight_accent,
              document.style_tokens.text_primary,
            ].map((hex) => (
              <span
                key={hex}
                className="h-3.5 w-3.5 rounded-none border border-line-strong"
                style={{ backgroundColor: hex }}
              />
            ))}
          </div>

          <button
            type="button"
            className="mb-btn mb-btn-primary"
            disabled={saving}
            onClick={handleSaveIdentityVersion}
          >
            <FloppyDisk size={14} aria-hidden="true" />
            <span>{saving ? "Saving..." : "Save Identity Version"}</span>
          </button>
        </div>
      </div>

      {notice ? (
        <div
          role="status"
          className="border-b border-line bg-elevated px-4 py-2.5 text-xs md:px-6"
        >
          <span
            className={
              notice.tone === "error"
                ? "text-err"
                : notice.tone === "ok"
                  ? "text-ok"
                  : "text-ink-secondary"
            }
          >
            {notice.text}
          </span>
        </div>
      ) : null}

      {/* Band 1: 4-Column Contiguous Hairline Visual Style Preset Matrix */}
      <div className="border-b border-line">
        <div className="flex items-center justify-between border-b border-line bg-surface/50 px-4 py-2 font-mono text-[11px] text-ink-muted md:px-6">
          <span>01 / VISUAL STYLE PRESET MATRIX</span>
          <span>CLICK PRESET TO APPLY LIVE TO CANVAS</span>
        </div>

        <div className="grid grid-cols-1 divide-y divide-line sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
          {STYLE_PRESETS.map((preset) => {
            const active = document.style_tokens.preset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={active}
                onClick={() => applyPreset(preset)}
                className={`flex flex-col justify-between gap-3 p-4 text-left transition-colors sm:p-5 ${
                  active
                    ? "bg-surface shadow-[inset_0_2px_0_var(--mb-brand-primary)]"
                    : "bg-canvas hover:bg-surface/60"
                }`}
              >
                <div>
                  {/* Mini Live Composition Color Bar Specimen */}
                  <div
                    className="flex items-center justify-between rounded-sm border border-line-strong px-3 py-2.5"
                    style={{ backgroundColor: preset.surface }}
                  >
                    <span
                      className="font-display text-xs font-semibold"
                      style={{ color: preset.text }}
                    >
                      Aa 01
                    </span>
                    <div className="flex items-center gap-1">
                      <span
                        className="h-3.5 w-3.5 rounded-none"
                        style={{ backgroundColor: preset.accent }}
                      />
                      <span
                        className="h-3.5 w-3.5 rounded-none"
                        style={{ backgroundColor: preset.highlight }}
                      />
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2">
                    <span className="font-display text-sm font-semibold text-ink">
                      {preset.name}
                    </span>
                    {active && (
                      <span className="font-mono text-[10px] font-semibold text-accent-text">
                        ACTIVE
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-ink-secondary">{preset.desc}</p>
                </div>

                <div className="font-mono text-[10px] text-ink-muted">
                  {preset.surface} · {preset.accent}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Band 2: Lower Split — Left Cast & Vector Pose Roster | Right Voice & Editorial Guardrails */}
      <div className="grid flex-1 grid-cols-1 divide-y divide-line lg:grid-cols-12 lg:divide-x lg:divide-y-0">
        {/* Left: Character Bible & Vector Pose Roster */}
        <div className="divide-y divide-line lg:col-span-7">
          <div className="p-4 sm:p-6">
            <div className="flex items-center justify-between font-mono text-[11px] text-ink-muted">
              <span>02 / RECURRING CAST ROSTER ({characters.length})</span>
              <span>SPRITE REUSE · RP 0 / EPISODE</span>
            </div>

            <div className="mt-3 divide-y divide-line border border-line bg-surface">
              {characters.map((ch) => (
                <div key={ch.id} className="p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <UserCircleCheck
                        size={18}
                        className="mt-0.5 shrink-0 text-accent-text"
                        aria-hidden="true"
                      />
                      <div>
                        <div className="font-display text-sm font-semibold text-ink">
                          {ch.name}
                        </div>
                        <div className="font-mono text-[11px] text-ink-muted">{ch.role}</div>
                      </div>
                    </div>

                    <button
                      type="button"
                      className="mb-btn mb-btn-sm"
                      onClick={() =>
                        setNotice({
                          tone: "info",
                          text: `Vector expression kit (4 poses) for "${ch.name}" is generated once and reused across future episodes at Rp 0.`,
                        })
                      }
                    >
                      <ArrowsClockwise size={12} aria-hidden="true" />
                      <span>Verify Pose Kit</span>
                    </button>
                  </div>

                  <p className="text-xs leading-relaxed text-ink-secondary">{ch.traits}</p>

                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                    {ch.expressions.map((expr) => (
                      <div
                        key={expr}
                        className="rounded-sm border border-line bg-inset px-2.5 py-1.5 font-mono text-[11px] text-ink-secondary"
                      >
                        pose:{expr}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Add Character Form */}
          <div className="p-4 sm:p-6">
            <div className="font-mono text-[11px] text-ink-muted">
              REGISTER SUPPORTING CHARACTER
            </div>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="mb-field-group mb-0">
                <label className="mb-label" htmlFor="new-char-name">
                  <span>Character Name</span>
                </label>
                <input
                  id="new-char-name"
                  type="text"
                  className="mb-input"
                  placeholder="e.g. Dr. Nadia"
                  value={newCharName}
                  onChange={(e) => setNewCharName(e.target.value)}
                />
              </div>

              <div className="mb-field-group mb-0 flex justify-end">
                <span className="mb-label">
                  <span>Role Assignment</span>
                </span>
                <div className="flex h-[34px] items-center rounded border border-line bg-inset px-2.5 font-mono text-xs text-ink-muted">
                  Supporting Cast · 4 poses
                </div>
              </div>
            </div>

            <div className="mb-field-group mt-3">
              <label className="mb-label" htmlFor="new-char-traits">
                <span>Permanent Visual Markers (outfit, silhouette, eyewear, palette)</span>
              </label>
              <textarea
                id="new-char-traits"
                className="mb-textarea"
                placeholder="Describe permanent visual markers used for consistent Remotion 2D character scenes..."
                value={newCharTraits}
                onChange={(e) => setNewCharTraits(e.target.value)}
              />
            </div>

            <button
              type="button"
              className="mb-btn"
              disabled={!newCharName.trim() || !newCharTraits.trim()}
              onClick={handleAddCharacter}
            >
              <Plus size={13} weight="bold" aria-hidden="true" />
              <span>Add to Character Bible</span>
            </button>
          </div>
        </div>

        {/* Right: Voice Bible & Editorial Guardrails */}
        <div className="divide-y divide-line bg-surface lg:col-span-5">
          <div className="p-4 sm:p-6">
            <div className="font-mono text-[11px] text-ink-muted">
              03 / VOICE BIBLE (PROVIDER-SCOPED)
            </div>

            <div className="mt-3 space-y-3">
              <div className="mb-field-group mb-0">
                <label className="mb-label" htmlFor="voice-provider">
                  <span>TTS Adapter</span>
                </label>
                <select
                  id="voice-provider"
                  className="mb-select"
                  value={voiceProvider}
                  onChange={(e) => {
                    const next = e.target.value as "openrouter_tts" | "elevenlabs_direct";
                    setVoiceProvider(next);
                    setVoiceModel(next === "openrouter_tts" ? "elevenlabs/eleven-v4" : "eleven_v4");
                  }}
                >
                  <option value="openrouter_tts">OpenRouter TTS + Scribe STT (No Sub)</option>
                  <option value="elevenlabs_direct">ElevenLabs Direct (/with-timestamps)</option>
                </select>
              </div>

              <div className="mb-two-up">
                <div className="mb-field-group mb-0">
                  <label className="mb-label" htmlFor="voice-model">
                    <span>Model ID</span>
                  </label>
                  <input
                    id="voice-model"
                    type="text"
                    className="mb-input mb-mono"
                    value={voiceModel}
                    onChange={(e) => setVoiceModel(e.target.value)}
                  />
                </div>

                <div className="mb-field-group mb-0">
                  <label className="mb-label" htmlFor="voice-id">
                    <span>Voice ID</span>
                  </label>
                  <input
                    id="voice-id"
                    type="text"
                    className="mb-input mb-mono"
                    value={voiceId}
                    onChange={(e) => setVoiceId(e.target.value)}
                  />
                </div>
              </div>

              <div className="mb-field-group mb-0">
                <label className="mb-label" htmlFor="pronunciation-rules">
                  <span>Phonetic Overrides (term = phonetic)</span>
                </label>
                <textarea
                  id="pronunciation-rules"
                  className="mb-textarea mb-mono"
                  value={pronunciationText}
                  onChange={(e) => setPronunciationText(e.target.value)}
                />
              </div>
            </div>
          </div>

          <div className="p-4 sm:p-6">
            <div className="font-mono text-[11px] text-ink-muted">
              04 / STORYTELLING GUARDRAILS
            </div>
            <div className="mb-field-group mt-3 mb-0">
              <label className="mb-label" htmlFor="tone-rules">
                <span>Editorial Voice &amp; Citation Rules</span>
              </label>
              <textarea
                id="tone-rules"
                className="mb-textarea"
                value={toneRules}
                onChange={(e) => setToneRules(e.target.value)}
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
