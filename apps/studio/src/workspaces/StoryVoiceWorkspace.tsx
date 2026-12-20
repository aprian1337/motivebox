import React, { useMemo, useState } from "react";
import { AudioWaveform, BookOpen, ExternalLink, FileText } from "lucide-react";
import type { SceneDocumentV1 } from "@motivebox/contracts";
import { formatTimecode, studioApi } from "../lib/api.js";
import { STARTER_RESEARCH_SOURCES } from "../lib/sampleProject.js";

export interface StoryVoiceWorkspaceProps {
  serverOnline: boolean;
  activeVideoId: string | null;
  document: SceneDocumentV1;
  onJumpToTimeline: () => void;
}

export const StoryVoiceWorkspace: React.FC<StoryVoiceWorkspaceProps> = ({
  serverOnline,
  activeVideoId,
  document,
  onJumpToTimeline,
}) => {
  const [topicBrief, setTopicBrief] = useState(
    "Kenapa otot terasa pegal dua hari setelah latihan (DOMS)? Jelaskan secara ilmiah tapi santai untuk audiens Indonesia."
  );
  const [selectedHook, setSelectedHook] = useState<number | null>(null);
  const [hooks] = useState([
    "Kenapa otot justru paling pegal DUA hari setelah olahraga, bukan langsung saat latihan?",
    "Bukan asam laktat! Ini alasan sebenarnya ototmu sakit setelah angkat beban.",
    "48 jam setelah latihan, hal tak terlihat ini sedang membangun ulang ototmu.",
  ]);
  const [scriptText, setScriptText] = useState(
    document.scenes.map((scene) => scene.narration_segment).join(" ")
  );
  const [sources] = useState(STARTER_RESEARCH_SOURCES);
  const [busyStage, setBusyStage] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "ok" | "error" | "info"; text: string } | null>(null);

  const canRunLiveStages = serverOnline && Boolean(activeVideoId);

  const scriptStats = useMemo(() => {
    const trimmed = scriptText.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    const chars = trimmed.length;
    const estDurationMs = Math.round((words / 150) * 60_000);
    const ttsBlocks = Math.max(1, Math.ceil(chars / 500));
    return {
      words,
      chars,
      estDurationMs,
      studioCredits: ttsBlocks * 10,
    };
  }, [scriptText]);

  const selectHook = (hook: string, index: number) => {
    setSelectedHook(index);
    setScriptText((current) => {
      const firstSentenceEnd = current.search(/[.!?](?:\s|$)/);
      const remaining = firstSentenceEnd >= 0 ? current.slice(firstSentenceEnd + 1).trim() : "";
      return remaining ? `${hook}\n\n${remaining}` : hook;
    });
  };

  const runStage = async (
    stage: "research" | "script" | "voice",
    label: string,
    payload: Record<string, unknown>
  ) => {
    if (!canRunLiveStages || !activeVideoId) {
      setNotice({
        tone: "info",
        text: "This is a local preview. Connect the server and open an active video to run production stages.",
      });
      return;
    }
    setBusyStage(stage);
    setNotice(null);
    try {
      const job = await studioApi.enqueueStage(activeVideoId, stage, payload);
      setNotice({ tone: "ok", text: `${label} queued (Job ${job.id.slice(0, 8)}).` });
    } catch (err) {
      setNotice({
        tone: "error",
        text: `${label} failed: ${err instanceof Error ? err.message : "unknown error"}`,
      });
    } finally {
      setBusyStage(null);
    }
  };

  return (
    <main className="mb-workspace mb-story-workspace" aria-label="Story and Voice workspace">
      <header className="mb-workspace-header mb-editorial-workspace-header">
        <div className="mb-workspace-intro">
          <span className="mb-workspace-eyebrow">01 / STORY DEVELOPMENT</span>
          <h1 className="mb-workspace-title">Give the story a voice.</h1>
          <p className="mb-workspace-desc">
            Research the subject, shape the spoken narrative, then prepare word-aligned voice for the edit.
          </p>
        </div>
        <button type="button" className="mb-btn mb-btn-primary" onClick={onJumpToTimeline}>
          <span>Continue to timeline</span>
        </button>
      </header>

      {notice ? (
        <div className="mb-inline-banner" role="status" aria-live="polite">
          <span data-tone={notice.tone}>{notice.text}</span>
        </div>
      ) : null}

      {!canRunLiveStages ? (
        <div className="mb-workspace-mode-note" role="note">
          <span className="mb-workspace-mode-dot" aria-hidden="true" />
          <span>Preview mode. Editing stays local; production actions need a connected server and an active video.</span>
        </div>
      ) : null}

      <div className="mb-story-layout">
        <div className="mb-story-main">
          <section className="mb-editorial-section mb-story-brief">
            <div className="mb-section-heading">
              <span className="mb-section-index">01</span>
              <div>
                <h2>Start with the subject</h2>
                <p>Give research and scripting a clear editorial brief.</p>
              </div>
            </div>

            <div className="mb-field-group">
              <label className="mb-label" htmlFor="topic-brief">Episode brief</label>
              <textarea
                id="topic-brief"
                className="mb-textarea mb-story-brief-input"
                value={topicBrief}
                onChange={(event) => setTopicBrief(event.target.value)}
              />
            </div>

            <div className="mb-story-action-row">
              <button
                type="button"
                className="mb-btn"
                disabled={!canRunLiveStages || busyStage !== null || !topicBrief.trim()}
                title={!canRunLiveStages ? "Connect the server and open an active video first" : undefined}
                onClick={() => runStage("research", "Topic research", { topic_brief: topicBrief, language: "id" })}
              >
                <BookOpen size={14} aria-hidden="true" />
                <span>{busyStage === "research" ? "Researching..." : "Run cited research"}</span>
                <span className="mb-cost-chip">4 cr</span>
              </button>
              <button
                type="button"
                className="mb-btn mb-btn-primary"
                disabled={!canRunLiveStages || busyStage !== null || !topicBrief.trim()}
                title={!canRunLiveStages ? "Connect the server and open an active video first" : undefined}
                onClick={() => runStage("script", "Script and hooks", { topic_brief: topicBrief })}
              >
                <FileText size={14} aria-hidden="true" />
                <span>{busyStage === "script" ? "Drafting..." : "Draft script and hooks"}</span>
                <span className="mb-cost-chip">8 cr</span>
              </button>
            </div>
          </section>

          <section className="mb-editorial-section mb-story-script">
            <div className="mb-section-heading">
              <span className="mb-section-index">02</span>
              <div>
                <h2>Shape the spoken story</h2>
                <p>Choose an opening direction, then refine the narration in your own words.</p>
              </div>
            </div>

            <div className="mb-story-hook-block">
              <div className="mb-story-subheading">
                <span>Opening directions</span>
                <span className="mb-mono">{hooks.length} variations</span>
              </div>
              <div className="mb-story-hook-list">
                {hooks.map((hook, index) => (
                  <button
                    key={index}
                    type="button"
                    className="mb-story-hook"
                    data-selected={selectedHook === index}
                    aria-pressed={selectedHook === index}
                    onClick={() => selectHook(hook, index)}
                  >
                    <span className="mb-story-hook-index">0{index + 1}</span>
                    <span>{hook}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="mb-field-group mb-story-script-field">
              <div className="mb-story-subheading">
                <label htmlFor="script-editor">Narration script</label>
                <div className="mb-story-script-stats">
                  <span>{scriptStats.words} words</span>
                  <span>{scriptStats.chars} chars</span>
                  <strong>~{formatTimecode(scriptStats.estDurationMs)}</strong>
                </div>
              </div>
              <textarea
                id="script-editor"
                className="mb-textarea mb-story-script-input"
                value={scriptText}
                onChange={(event) => setScriptText(event.target.value)}
                spellCheck
              />
            </div>

            <div className="mb-story-action-row">
              <button
                type="button"
                className="mb-btn mb-btn-primary"
                disabled={!canRunLiveStages || busyStage !== null || !scriptText.trim()}
                title={!canRunLiveStages ? "Connect the server and open an active video first" : undefined}
                onClick={() => runStage("voice", "Voice synthesis and word alignment", {
                  script_text: scriptText,
                  language: "id",
                })}
              >
                <AudioWaveform size={15} aria-hidden="true" />
                <span>{busyStage === "voice" ? "Synthesizing..." : "Generate voice and word cues"}</span>
                <span className="mb-cost-chip">{scriptStats.studioCredits} cr</span>
              </button>
            </div>
          </section>
        </div>

        <aside className="mb-story-reference-rail" aria-label="Research and timing references">
          <section className="mb-editorial-section mb-story-sources">
            <div className="mb-section-heading mb-section-heading-compact">
              <span className="mb-section-index">03</span>
              <div>
                <h2>Research references</h2>
                <p>Starter sources attached to this sample project.</p>
              </div>
            </div>
            <div className="mb-source-list">
              {sources.map((source) => (
                <article key={source.title} className="mb-source-item">
                  <div className="mb-source-meta">
                    <span className="mb-mono">{source.domain}</span>
                    <a href={source.url} target="_blank" rel="noreferrer" aria-label={`Open source: ${source.title}`}>
                      <ExternalLink size={13} aria-hidden="true" />
                    </a>
                  </div>
                  <h3>{source.title}</h3>
                  <p>{source.snippet}</p>
                </article>
              ))}
            </div>
          </section>

          <section className="mb-editorial-section mb-story-alignment">
            <div className="mb-section-heading mb-section-heading-compact">
              <span className="mb-section-index">04</span>
              <div>
                <h2>Word alignment</h2>
                <p>Timing cues currently in the project.</p>
              </div>
            </div>
            <div className="mb-word-preview-meta">
              <strong className="mb-mono">{document.captions.words.length}</strong>
              <span>caption cues</span>
            </div>
            {document.captions.words.length > 0 ? (
              <div className="mb-word-preview-list">
                {document.captions.words.slice(0, 18).map((cue, index) => (
                  <span key={`${cue.start_ms}-${index}`} className="mb-word-preview-token">
                    <span>{cue.word}</span>
                    <time className="mb-mono">{cue.start_ms}ms</time>
                  </span>
                ))}
              </div>
            ) : (
              <p className="mb-workspace-empty-note">Word timing will appear here after voice alignment.</p>
            )}
          </section>
        </aside>
      </div>
    </main>
  );
};
