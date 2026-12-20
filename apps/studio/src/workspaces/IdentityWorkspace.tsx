import React, { useEffect, useState } from "react";
import { Lock, Plus, Save, UserCheck } from "lucide-react";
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
    desc: "Cool carbon canvas with clean, flat shapes for explainers.",
    surface: "#0C0E12",
    accent: "#3DA9F4",
    highlight: "#3DC2E6",
    text: "#EEF2F6",
  },
  {
    id: "clean_motion_graphics",
    name: "Clean Motion Graphics",
    desc: "High contrast layouts for kinetic data and callouts.",
    surface: "#10151E",
    accent: "#3DA9F4",
    highlight: "#EEF2F6",
    text: "#EEF2F6",
  },
  {
    id: "paper_cutout",
    name: "Editorial Daylight Paper",
    desc: "Cool paper surface with deep blue ink and slate typography.",
    surface: "#F5F7FA",
    accent: "#0B6BB0",
    highlight: "#0A7592",
    text: "#10161F",
  },
  {
    id: "cinematic_illustration",
    name: "Cinematic Illustration",
    desc: "Dark framing for layered, illustrated scenes.",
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
  const [notice, setNotice] = useState<{ tone: "ok" | "error" | "info"; text: string } | null>(null);

  useEffect(() => {
    if (!serverOnline || !projectId) return;
    let active = true;
    studioApi
      .listCharacters(projectId)
      .then((rows: CharacterResponse[]) => {
        if (!active || rows.length === 0) return;
        setCharacters(
          rows.map((row) => ({
            id: row.id,
            name: row.name,
            role: row.role,
            traits:
              typeof row.traits_json === "object" && row.traits_json && "description" in row.traits_json
                ? String((row.traits_json as Record<string, unknown>).description)
                : JSON.stringify(row.traits_json),
            expressions: ["neutral", "curious", "explaining", "surprised"],
          }))
        );
      })
      .catch(() => {
        // Keep the starter cast when the project has no saved characters.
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
      text: `Applied "${preset.name}" to the live Timeline Studio preview.`,
    });
  };

  const handleSaveIdentityVersion = async () => {
    if (!serverOnline || !projectId) {
      setVersionNum((current) => current + 1);
      setNotice({
        tone: "info",
        text: `Preview only: local identity snapshot v${versionNum + 1} updated. Connect the server to persist a version.`,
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
            .map((line) => line.split("=").map((part) => part.trim()))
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
        text: `Saved Project Identity v${saved.version_num}. Existing videos remain pinned to their original version.`,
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

  const activePreset =
    STYLE_PRESETS.find((preset) => preset.id === document.style_tokens.preset) ?? STYLE_PRESETS[0];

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
        setCharacters((previous) => [
          ...previous,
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
          text: `Could not add character: ${err instanceof Error ? err.message : "unknown error"}`,
        });
        return;
      }
    } else {
      setCharacters((previous) => [
        ...previous,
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
    setNotice({ tone: "ok", text: `Added "${name}" to the local Character Bible.` });
  };

  return (
    <main className="mb-workspace mb-identity-workspace" aria-label="Project identity and character bible">
      <header className="mb-workspace-header mb-editorial-workspace-header">
        <div className="mb-workspace-intro">
          <span className="mb-workspace-eyebrow">03 / PROJECT SYSTEM</span>
          <div className="mb-identity-title-row">
            <h1 className="mb-workspace-title">Build a world that stays consistent.</h1>
            <span className="mb-identity-version" aria-label={`Identity version ${versionNum}`}>
              <Lock size={11} aria-hidden="true" />
              <span className="mb-mono">v{versionNum}</span>
            </span>
          </div>
          <p className="mb-workspace-desc">
            Set the visual language, recurring cast, voice configuration, and editorial rules that carry across episodes.
          </p>
        </div>
        <button
          type="button"
          className="mb-btn mb-btn-primary"
          disabled={saving}
          onClick={handleSaveIdentityVersion}
        >
          <Save size={14} aria-hidden="true" />
          <span>{saving ? "Saving..." : "Save identity version"}</span>
        </button>
      </header>

      {notice ? (
        <div className="mb-inline-banner" role="status" aria-live="polite">
          <span data-tone={notice.tone}>{notice.text}</span>
        </div>
      ) : null}

      <div className="mb-identity-layout">
        <div className="mb-identity-settings">
          <section className="mb-editorial-section">
            <div className="mb-section-heading">
              <span className="mb-section-index">01</span>
              <div>
                <h2>Visual language</h2>
                <p>Choose the base treatment inherited by each scene.</p>
              </div>
            </div>

            <div className="mb-identity-style-list">
              {STYLE_PRESETS.map((preset) => {
                const selected = document.style_tokens.preset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    className="mb-identity-style-choice"
                    data-selected={selected}
                    aria-pressed={selected}
                    onClick={() => applyPreset(preset)}
                  >
                    <span className="mb-identity-style-swatches" aria-hidden="true">
                      <span style={{ background: preset.surface }} />
                      <span style={{ background: preset.accent }} />
                      <span style={{ background: preset.highlight }} />
                    </span>
                    <span className="mb-identity-style-copy">
                      <strong>{preset.name}</strong>
                      <span>{preset.desc}</span>
                    </span>
                    <span className="mb-identity-style-check" aria-hidden="true">
                      {selected ? "SELECTED" : ""}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="mb-editorial-section">
            <div className="mb-section-heading">
              <span className="mb-section-index">02</span>
              <div>
                <h2>Voice configuration</h2>
                <p>Provider and pronunciation settings for narration synthesis.</p>
              </div>
            </div>

            <div className="mb-identity-form-grid">
              <div className="mb-field-group">
                <label className="mb-label" htmlFor="voice-provider">TTS provider</label>
                <select
                  id="voice-provider"
                  className="mb-select"
                  value={voiceProvider}
                  onChange={(event) => {
                    const next = event.target.value as "openrouter_tts" | "elevenlabs_direct";
                    setVoiceProvider(next);
                    setVoiceModel(next === "openrouter_tts" ? "elevenlabs/eleven-v4" : "eleven_v4");
                  }}
                >
                  <option value="openrouter_tts">OpenRouter TTS + Scribe STT</option>
                  <option value="elevenlabs_direct">ElevenLabs Direct</option>
                </select>
              </div>
              <div className="mb-field-group">
                <label className="mb-label" htmlFor="voice-model">Model ID</label>
                <input
                  id="voice-model"
                  type="text"
                  className="mb-input mb-mono"
                  value={voiceModel}
                  onChange={(event) => setVoiceModel(event.target.value)}
                />
              </div>
              <div className="mb-field-group mb-identity-full">
                <label className="mb-label" htmlFor="voice-id">Provider voice ID</label>
                <input
                  id="voice-id"
                  type="text"
                  className="mb-input mb-mono"
                  value={voiceId}
                  onChange={(event) => setVoiceId(event.target.value)}
                />
              </div>
              <div className="mb-field-group mb-identity-full">
                <label className="mb-label" htmlFor="pronunciation-rules">Pronunciation rules <span className="mb-label-hint">term = phonetic</span></label>
                <textarea
                  id="pronunciation-rules"
                  className="mb-textarea mb-mono"
                  value={pronunciationText}
                  onChange={(event) => setPronunciationText(event.target.value)}
                />
              </div>
            </div>
          </section>

          <section className="mb-editorial-section">
            <div className="mb-section-heading">
              <span className="mb-section-index">03</span>
              <div>
                <h2>Editorial guardrails</h2>
                <p>Keep the tone and factual standards consistent between episodes.</p>
              </div>
            </div>
            <div className="mb-field-group">
              <label className="mb-label" htmlFor="tone-rules">Voice and content rules</label>
              <textarea
                id="tone-rules"
                className="mb-textarea mb-identity-tone"
                value={toneRules}
                onChange={(event) => setToneRules(event.target.value)}
              />
            </div>
          </section>
        </div>

        <aside className="mb-identity-cast">
          <section className="mb-identity-specimen" aria-label="Current identity style specimen">
            <div className="mb-identity-specimen-heading">
              <div>
                <span className="mb-workspace-eyebrow">LIVE STYLE SPECIMEN</span>
                <h2>Visual signature</h2>
              </div>
              <span className="mb-mono">01 / 04</span>
            </div>
            <div
              className="mb-identity-specimen-canvas"
              style={{
                background: document.style_tokens.surface_color,
                color: document.style_tokens.text_primary,
              }}
            >
              <div className="mb-identity-specimen-meta">
                <span>MOTIVEBOX STUDIO</span>
                <span>16:9 / {activePreset.id.replaceAll("_", " ").toUpperCase()}</span>
              </div>
              <div className="mb-identity-specimen-copy">
                <span>THE STORY, IN FRAME</span>
                <h3 style={{ fontFamily: document.style_tokens.font_display }}>
                  Make the idea<br />impossible to miss.
                </h3>
                <p style={{ fontFamily: document.style_tokens.font_body }}>
                  A consistent visual language gives every episode its own point of view.
                </p>
                <span
                  className="mb-identity-specimen-signal"
                  style={{ background: document.style_tokens.brand_accent, color: "#FFFFFF" }}
                >
                  PRIMARY SIGNAL
                </span>
              </div>
              <div className="mb-identity-specimen-footer">
                <span>STYLE / {activePreset.name.toUpperCase()}</span>
                <span>V{versionNum}</span>
              </div>
            </div>
            <div className="mb-identity-token-row" aria-label="Current color tokens">
              {[
                { label: "Surface", value: document.style_tokens.surface_color },
                { label: "Accent", value: document.style_tokens.brand_accent },
                { label: "Signal", value: document.style_tokens.highlight_accent },
                { label: "Ink", value: document.style_tokens.text_primary },
              ].map((token) => (
                <div className="mb-identity-token" key={token.label}>
                  <span style={{ background: token.value }} />
                  <div>
                    <strong>{token.label}</strong>
                    <code>{token.value.toUpperCase()}</code>
                  </div>
                </div>
              ))}
            </div>
          </section>
          <section className="mb-editorial-section">
            <div className="mb-section-heading">
              <span className="mb-section-index">04</span>
              <div>
                <h2>Recurring cast</h2>
                <p>Character descriptions and expression vocabulary for visual continuity.</p>
              </div>
              <span className="mb-identity-cast-count mb-mono">{characters.length}</span>
            </div>

            <div className="mb-identity-character-list">
              {characters.map((character) => (
                <article key={character.id} className="mb-identity-character">
                  <div className="mb-identity-character-heading">
                    <div className="mb-identity-character-mark" aria-hidden="true">
                      <UserCheck size={16} />
                    </div>
                    <div>
                      <h3>{character.name}</h3>
                      <p>{character.role}</p>
                    </div>
                    {character.id === "char-raka" ? (
                      <span className="mb-identity-character-origin">STARTER</span>
                    ) : null}
                  </div>
                  <p className="mb-identity-character-traits">{character.traits}</p>
                  <div className="mb-identity-expressions" aria-label="Defined expressions">
                    {character.expressions.map((expression) => (
                      <span key={expression}>{expression}</span>
                    ))}
                  </div>
                </article>
              ))}
            </div>

            <div className="mb-identity-add">
              <h3>Add a recurring character</h3>
              <div className="mb-field-group">
                <label className="mb-label" htmlFor="new-char-name">Character name</label>
                <input
                  id="new-char-name"
                  type="text"
                  className="mb-input"
                  placeholder="e.g. Dr. Nadia"
                  value={newCharName}
                  onChange={(event) => setNewCharName(event.target.value)}
                />
              </div>
              <div className="mb-field-group">
                <label className="mb-label" htmlFor="new-char-traits">Permanent visual traits</label>
                <textarea
                  id="new-char-traits"
                  className="mb-textarea"
                  placeholder="Describe the outfit, silhouette, palette, and other recurring visual markers."
                  value={newCharTraits}
                  onChange={(event) => setNewCharTraits(event.target.value)}
                />
              </div>
              <button
                type="button"
                className="mb-btn"
                disabled={!newCharName.trim() || !newCharTraits.trim()}
                onClick={handleAddCharacter}
              >
                <Plus size={14} aria-hidden="true" />
                <span>Add to character bible</span>
              </button>
            </div>
          </section>
        </aside>
      </div>
    </main>
  );
};
