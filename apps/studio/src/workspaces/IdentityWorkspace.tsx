import React, { useEffect, useState } from "react";
import { Lock, Plus, RefreshCw, Save, UserCheck } from "lucide-react";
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
    desc: "Cool carbon canvas, Motive Cerulean key accent, clean flat shapes for explainers.",
    surface: "#0C0E12",
    accent: "#3DA9F4",
    highlight: "#3DC2E6",
    text: "#EEF2F6",
  },
  {
    id: "clean_motion_graphics",
    name: "Clean Motion Graphics",
    desc: "High-contrast deep carbon backdrop with luminous cerulean-cyan stat callouts.",
    surface: "#10151E",
    accent: "#3DA9F4",
    highlight: "#EEF2F6",
    text: "#EEF2F6",
  },
  {
    id: "paper_cutout",
    name: "Editorial Daylight Paper",
    desc: "Crisp cool mist surface with deep cerulean ink and high-contrast slate typography.",
    surface: "#F5F7FA",
    accent: "#0B6BB0",
    highlight: "#0A7592",
    text: "#10161F",
  },
  {
    id: "cinematic_illustration",
    name: "Cinematic Illustration",
    desc: "Deep studio void framing full-bleed multi-reference illustrated scenes.",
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
      "Indonesian male host, mid-20s, structured cerulean overshirt over charcoal tee, round dark-rimmed glasses, expressive eyebrows, clean 2D editorial linework.",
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
    "Conversational Bahasa Indonesia (aku/kamu), hook in first 2.5 seconds, zero clickbait exaggeration, cite peer-reviewed sources."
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
      text: `Applied "${preset.name}" style tokens live to Timeline Studio preview.`,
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
          language: "id",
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
    <main className="mb-workspace" aria-label="Project Identity and Character Bible">
      <div className="mb-workspace-header">
        <div>
          <h1 className="mb-workspace-title">Project Identity & Character Bible</h1>
          <p className="mb-workspace-desc">
            Lock visual style, recurring characters, voice identity, and storytelling rules as
            immutable versions. Edits apply live to Timeline Studio without mutating past episodes.
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span className="mb-badge">
            <Lock size={12} strokeWidth={1.75} />
            <span className="mb-mono">Identity v{versionNum}</span>
          </span>
          <button
            type="button"
            className="mb-btn mb-btn-primary"
            disabled={saving}
            onClick={handleSaveIdentityVersion}
          >
            <Save size={15} strokeWidth={1.75} />
            <span>{saving ? "Saving..." : "Save Identity Version"}</span>
          </button>
        </div>
      </div>

      {notice ? (
        <div className="mb-inline-banner" role="status">
          <span
            style={{
              color:
                notice.tone === "error"
                  ? "var(--mb-semantic-danger)"
                  : notice.tone === "ok"
                    ? "var(--mb-semantic-success)"
                    : "var(--mb-ink-secondary)",
            }}
          >
            {notice.text}
          </span>
        </div>
      ) : null}

      <div className="mb-two-col">
        {/* Left: Style Bible + Voice Bible + Storytelling Rules */}
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <section className="mb-panel">
            <h2 className="mb-panel-title">Visual Style Bible</h2>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              {STYLE_PRESETS.map((preset) => {
                const active = document.style_tokens.preset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    className="mb-scene-strip"
                    data-selected={active}
                    onClick={() => applyPreset(preset)}
                  >
                    <div className="mb-scene-strip-top">
                      <span className="mb-scene-title">{preset.name}</span>
                      <div style={{ display: "flex", gap: 4 }}>
                        <span
                          style={{
                            width: 12,
                            height: 12,
                            borderRadius: 5,
                            background: preset.surface,
                            border: "1px solid var(--mb-border-strong)",
                          }}
                        />
                        <span
                          style={{
                            width: 12,
                            height: 12,
                            borderRadius: 5,
                            background: preset.accent,
                          }}
                        />
                        <span
                          style={{
                            width: 12,
                            height: 12,
                            borderRadius: 5,
                            background: preset.highlight,
                          }}
                        />
                      </div>
                    </div>
                    <span style={{ fontSize: 12, color: "var(--mb-ink-secondary)" }}>
                      {preset.desc}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="mb-panel">
            <h2 className="mb-panel-title">Voice Bible (Provider-Scoped)</h2>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div className="mb-field-group">
                <label className="mb-label" htmlFor="voice-provider">
                  <span>TTS Provider</span>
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

              <div className="mb-field-group">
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
            </div>

            <div className="mb-field-group">
              <label className="mb-label" htmlFor="voice-id">
                <span>Provider Voice ID</span>
              </label>
              <input
                id="voice-id"
                type="text"
                className="mb-input mb-mono"
                value={voiceId}
                onChange={(e) => setVoiceId(e.target.value)}
              />
            </div>

            <div className="mb-field-group" style={{ marginBottom: 0 }}>
              <label className="mb-label" htmlFor="pronunciation-rules">
                <span>Bahasa Indonesia Pronunciation Rules (term = phonetic)</span>
              </label>
              <textarea
                id="pronunciation-rules"
                className="mb-textarea mb-mono"
                value={pronunciationText}
                onChange={(e) => setPronunciationText(e.target.value)}
              />
            </div>
          </section>

          <section className="mb-panel">
            <h2 className="mb-panel-title">Storytelling Bible & Content Rules</h2>
            <div className="mb-field-group" style={{ marginBottom: 0 }}>
              <label className="mb-label" htmlFor="tone-rules">
                <span>Editorial Voice & Guardrails</span>
              </label>
              <textarea
                id="tone-rules"
                className="mb-textarea"
                value={toneRules}
                onChange={(e) => setToneRules(e.target.value)}
              />
            </div>
          </section>
        </div>

        {/* Right: Character Bible & Sprite Pack */}
        <section className="mb-panel">
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: 14,
            }}
          >
            <h2 className="mb-panel-title" style={{ margin: 0 }}>
              Character Bible ({characters.length})
            </h2>
            <span className="mb-badge">Sprite-Reuse Ready</span>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {characters.map((ch) => (
              <div
                key={ch.id}
                style={{
                  padding: 14,
                  borderRadius: "var(--mb-radius-md)",
                  border: "1px solid var(--mb-border-subtle)",
                  background: "var(--mb-bg-canvas)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <UserCheck size={15} strokeWidth={1.75} />
                    <strong>{ch.name}</strong>
                    <span className="mb-badge">{ch.role}</span>
                  </div>
                  <button
                    type="button"
                    className="mb-btn"
                    style={{ padding: "5px 10px" }}
                    onClick={() =>
                      setNotice({
                        tone: "info",
                        text: `Turnaround sheet + 4 transparent BiRefNet sprites for "${ch.name}" costs 20 cr (Rp 4.000). Reused across all future episodes at Rp 0.`,
                      })
                    }
                  >
                    <RefreshCw size={13} strokeWidth={1.75} />
                    <span>Turnaround Sheet</span>
                    <span className="mb-cost-chip">20 cr</span>
                  </button>
                </div>

                <p style={{ margin: 0, fontSize: 13, color: "var(--mb-ink-secondary)" }}>
                  {ch.traits}
                </p>

                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {ch.expressions.map((expr) => (
                    <span key={expr} className="mb-badge mb-mono">
                      sprite:{expr}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div
            style={{
              marginTop: 18,
              paddingTop: 16,
              borderTop: "1px solid var(--mb-border-subtle)",
            }}
          >
            <div className="mb-field-group">
              <label className="mb-label" htmlFor="new-char-name">
                <span>Add Recurring Character</span>
              </label>
              <input
                id="new-char-name"
                type="text"
                className="mb-input"
                placeholder="Character name (e.g. Dr. Nadia)"
                value={newCharName}
                onChange={(e) => setNewCharName(e.target.value)}
              />
            </div>

            <div className="mb-field-group">
              <label className="mb-label" htmlFor="new-char-traits">
                <span>Locked Visual Traits (outfit, hair, silhouette, palette)</span>
              </label>
              <textarea
                id="new-char-traits"
                className="mb-textarea"
                placeholder="Describe permanent visual markers used for fal.ai FLUX turnaround reference conditioning..."
                value={newCharTraits}
                onChange={(e) => setNewCharTraits(e.target.value)}
              />
            </div>

            <button
              type="button"
              className="mb-btn"
              style={{ width: "100%" }}
              disabled={!newCharName.trim() || !newCharTraits.trim()}
              onClick={handleAddCharacter}
            >
              <Plus size={14} strokeWidth={1.75} />
              <span>Add to Character Bible</span>
            </button>
          </div>
        </section>
      </div>
    </main>
  );
};
