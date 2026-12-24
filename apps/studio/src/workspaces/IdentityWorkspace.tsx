import React, { useMemo, useState } from "react";
import { ClockCounterClockwise } from "@phosphor-icons/react";
import type { StyleTokens } from "@motivebox/contracts";
import { SceneStill } from "../components/SceneStill.js";
import { StyleFields } from "../components/editor/StylePanel.js";
import { Cast, DemoCast } from "../components/identity/Cast.js";
import { ProjectSettings } from "../components/identity/ProjectSettings.js";
import { VersionHistory } from "../components/identity/VersionHistory.js";
import { VoiceTest } from "../components/identity/VoiceTest.js";
import type { IdentityVersionResponse } from "../lib/api.js";
import { STARTER_ASSET_URLS, STARTER_SCENE_DOCUMENT } from "../lib/sampleProject.js";
import type { Studio } from "../lib/useStudio.js";

/** Voices every ElevenLabs account can use. Any other voice works by its ID. */
const VOICES = ["george", "sarah", "alice", "brian", "charlie", "jessica", "laura", "lily", "will"];

interface Draft {
  style: StyleTokens;
  provider: string;
  modelId: string;
  voiceId: string;
  pronunciation: string;
  tone: string;
  avoid: string;
  signOff: string;
  lockLook: boolean;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

const asText = (value: unknown) => (typeof value === "string" ? value : "");

function draftFrom(identity: IdentityVersionResponse | null): Draft {
  const voice = asRecord(identity?.voice_bible_json);
  const story = asRecord(identity?.storytelling_bible_json);
  const content = asRecord(identity?.content_rules_json);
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
    avoid: asText(content.avoid),
    signOff: asText(content.sign_off),
    lockLook: asRecord(identity?.locks_json).enforce_palette === true,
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
  const document = useMemo(() => ({ ...STARTER_SCENE_DOCUMENT, style_tokens: style }), [style]);
  return (
    <div className="grid grid-cols-3 items-start gap-3" aria-hidden="true">
      {[2000, 7800, 10_700].map((ms) => (
        <div key={ms} className="overflow-hidden rounded-md">
          <SceneStill document={document} assetUrls={STARTER_ASSET_URLS} atMs={ms} />
        </div>
      ))}
    </div>
  );
};

const Section: React.FC<{
  title: string;
  hint: string;
  children: React.ReactNode;
}> = ({ title, hint, children }) => (
  <section aria-label={title} className="mb-step">
    <h2>{title}</h2>
    <p className="mt-2 mb-6 max-w-[60ch] text-[15px] text-ink-secondary">{hint}</p>
    {children}
  </section>
);

const IdentityEditor: React.FC<{ studio: Studio }> = ({ studio }) => {
  const { identity, demo } = studio;
  const [saved] = useState(() => draftFrom(identity));
  const [draft, setDraft] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState(false);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const patch = (next: Partial<Draft>) => setDraft((prev) => ({ ...prev, ...next }));

  const voice = {
    provider: draft.provider || null,
    model_id: draft.modelId.trim() || null,
    voice_id: draft.voiceId.trim() || null,
    pronunciation_rules: parsePronunciation(draft.pronunciation),
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await studio.saveIdentity({
        style: draft.style,
        voice,
        storytelling: { tone_rules: draft.tone.trim() },
        rules: { avoid: draft.avoid.trim(), sign_off: draft.signOff.trim() },
        locks: { enforce_palette: draft.lockLook },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-[860px]">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="font-display text-[clamp(2.5rem,6vw,4.5rem)] leading-none font-extrabold tracking-[-0.045em]">
          Identity
        </h1>
        {identity && !demo ? (
          <button type="button" className="mb-btn" onClick={() => setHistory(true)}>
            <ClockCounterClockwise size={16} aria-hidden="true" />
            Version {identity.version_num}
          </button>
        ) : null}
      </div>
      <Section title="Look" hint="Colors and fonts every new episode starts with.">
        <div className="grid gap-8 md:grid-cols-[minmax(0,1fr)_300px]">
          <LookPreview style={draft.style} />
          <div>
            <StyleFields
              styleTokens={draft.style}
              onChangeStyle={(style) => patch({ style: { ...draft.style, ...style } })}
            />
            <label className="mb-check">
              <input
                type="checkbox"
                checked={draft.lockLook}
                onChange={(e) => patch({ lockLook: e.target.checked })}
              />
              Same look in every episode, no exceptions
            </label>
          </div>
        </div>
      </Section>

      <Section
        title="Cast"
        hint="Transparent PNG or WebP, one drawing per expression. They are reused in every episode, so they cost nothing to show again."
      >
        {demo ? <DemoCast /> : <Cast studio={studio} />}
      </Section>

      <Section title="Voice" hint="Leave a field empty to use the server's default.">
        <div className="grid gap-x-3 sm:grid-cols-2">
          <div className="mb-field sm:col-span-2">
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
          <div className="mb-field">
            <label className="mb-label" htmlFor="voice-id">
              Voice name or ID
            </label>
            <input
              id="voice-id"
              className="mb-input"
              value={draft.voiceId}
              list="known-voices"
              placeholder="Server default"
              spellCheck={false}
              onChange={(e) => patch({ voiceId: e.target.value })}
            />
            <datalist id="known-voices">
              {VOICES.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </div>
          <div className="mb-field">
            <label className="mb-label" htmlFor="voice-model">
              Model
            </label>
            <input
              id="voice-model"
              className="mb-input"
              value={draft.modelId}
              placeholder="Server default"
              spellCheck={false}
              onChange={(e) => patch({ modelId: e.target.value })}
            />
          </div>
        </div>
        <div className="mb-field">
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
        {studio.project ? (
          <VoiceTest
            projectId={studio.project.id}
            language={studio.project.language}
            voice={voice}
            paid={Boolean(
              studio.billing?.pays_with_credits && !studio.billing.pass?.own_keys_active
            )}
            onSpent={() => void studio.reloadBilling().catch(() => undefined)}
          />
        ) : null}
      </Section>

      <Section title="Script" hint="Every script is written to these rules.">
        <div className="mb-field">
          <label className="mb-label" htmlFor="script-tone">
            Tone
          </label>
          <textarea
            id="script-tone"
            className="mb-textarea"
            value={draft.tone}
            onChange={(e) => patch({ tone: e.target.value })}
          />
        </div>
        <div className="mb-field">
          <label className="mb-label" htmlFor="script-avoid">
            Never say
          </label>
          <textarea
            id="script-avoid"
            className="mb-textarea"
            placeholder="Medical advice, miracle results, competitors by name"
            value={draft.avoid}
            onChange={(e) => patch({ avoid: e.target.value })}
          />
        </div>
        <div className="mb-field">
          <label className="mb-label" htmlFor="script-sign-off">
            Last line of every episode
          </label>
          <input
            id="script-sign-off"
            className="mb-input"
            maxLength={200}
            placeholder="Save this for your next workout."
            value={draft.signOff}
            onChange={(e) => patch({ signOff: e.target.value })}
          />
        </div>
      </Section>

      {studio.project ? (
        <Section title="Project" hint="These are saved as soon as you change them.">
          <ProjectSettings studio={studio} />
        </Section>
      ) : null}

      {dirty && !demo ? (
        <div className="mb-save-bar">
          <p role={error ? "alert" : undefined} className="min-w-0 flex-1 basis-60">
            {error ?? "Finished episodes keep the version they were made with."}
          </p>
          <div className="flex shrink-0 gap-2">
            <button
              type="button"
              className="mb-btn !bg-transparent !text-white"
              onClick={() => setDraft(saved)}
            >
              Discard
            </button>
            <button
              type="button"
              className="mb-btn !bg-white !text-night"
              disabled={busy}
              onClick={() => void save()}
            >
              {busy ? "Saving..." : `Save as version ${(identity?.version_num ?? 0) + 1}`}
            </button>
          </div>
        </div>
      ) : null}

      <VersionHistory studio={studio} open={history} onOpenChange={setHistory} />
    </div>
  );
};

export const IdentityWorkspace: React.FC<{ studio: Studio }> = ({ studio }) =>
  studio.demo || studio.identity ? (
    <IdentityEditor key={studio.identity?.id ?? "demo"} studio={studio} />
  ) : (
    <div role="status" className="text-ink-secondary">
      Opening identity...
    </div>
  );
