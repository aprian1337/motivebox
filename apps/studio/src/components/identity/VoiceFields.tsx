import React, { useState } from "react";
import {
  BUILT_IN_PROVIDER,
  DEFAULT_BUILT_IN_VOICE,
  ELEVENLABS_VOICES,
  testLine,
} from "../../lib/voices.js";
import { useVoicePreview, type VoiceLine } from "../../lib/useVoicePreview.js";
import { t } from "../../lib/i18n.js";
import { BuiltInVoices } from "./BuiltInVoices.js";
import { TEST, VoiceTest } from "./VoiceTest.js";

export interface VoiceDraft {
  provider: string;
  modelId: string;
  voiceId: string;
  pronunciation: string;
}

/** Who speaks, how some words are said, and a line to hear it. */
export const VoiceFields: React.FC<{
  draft: VoiceDraft;
  voice: Omit<VoiceLine, "text">;
  /** Absent in the demo, which has no server to speak. */
  project: { id: string; language: string } | null;
  paid: boolean;
  onChange: (next: Partial<VoiceDraft>) => void;
  onSpent: () => void;
}> = ({ draft, voice, project, paid, onChange, onSpent }) => {
  const [text, setText] = useState(() => testLine(project?.language ?? "en"));
  const preview = useVoicePreview(project?.id ?? "", onSpent);
  const builtIn = draft.provider === BUILT_IN_PROVIDER;
  const hear = (name: string, voiceId: string | null) =>
    void preview.play(name, {
      ...voice,
      voice_id: voiceId,
      text: text.trim() || testLine(project?.language ?? "en"),
    });
  return (
    <>
      <div className="mb-field">
        <label className="mb-label" htmlFor="voice-provider">
          {t("Provider")}
        </label>
        <select
          id="voice-provider"
          className="mb-select"
          value={draft.provider}
          onChange={(e) => {
            const provider = e.target.value;
            const voiceId = provider === BUILT_IN_PROVIDER ? DEFAULT_BUILT_IN_VOICE : "";
            preview.stop();
            onChange({ provider, modelId: "", voiceId });
          }}
        >
          <option value={BUILT_IN_PROVIDER}>{t("Motivebox, free")}</option>
          {draft.provider ? null : <option value="">{t("Server default")}</option>}
          <option value="openrouter_tts">{t("OpenRouter")}</option>
          <option value="elevenlabs_direct">{t("ElevenLabs")}</option>
        </select>
      </div>
      {builtIn ? (
        <BuiltInVoices
          value={draft.voiceId}
          onChange={(voiceId) => onChange({ voiceId })}
          preview={preview}
          onHear={(id) => hear(id, id)}
        />
      ) : (
        <div className="grid gap-x-3 sm:grid-cols-2">
          <div className="mb-field">
            <label className="mb-label" htmlFor="voice-id">
              {t("Voice name or ID")}
            </label>
            <input
              id="voice-id"
              className="mb-input"
              value={draft.voiceId}
              list="known-voices"
              placeholder={t("Server default")}
              spellCheck={false}
              onChange={(e) => onChange({ voiceId: e.target.value })}
            />
            <datalist id="known-voices">
              {ELEVENLABS_VOICES.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </div>
          <div className="mb-field">
            <label className="mb-label" htmlFor="voice-model">
              {t("Model")}
            </label>
            <input
              id="voice-model"
              className="mb-input"
              value={draft.modelId}
              placeholder={t("Server default")}
              spellCheck={false}
              onChange={(e) => onChange({ modelId: e.target.value })}
            />
          </div>
        </div>
      )}
      <div className="mb-field">
        <label className="mb-label" htmlFor="voice-pronunciation">
          {t("Pronunciation, one per line")}
        </label>
        <textarea
          id="voice-pronunciation"
          className="mb-textarea mb-mono"
          placeholder={t("QRIS = kris")}
          value={draft.pronunciation}
          onChange={(e) => onChange({ pronunciation: e.target.value })}
        />
      </div>
      {project ? (
        <VoiceTest
          text={text}
          onText={setText}
          paid={paid && !builtIn}
          preview={preview}
          onHear={() => hear(TEST, voice.voice_id)}
        />
      ) : null}
    </>
  );
};
