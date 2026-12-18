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
  const [selectedHook, setSelectedHook] = useState(0);
  const [hooks] = useState([
    "Kenapa otot justru paling pegal DUA hari setelah olahraga, bukan langsung saat latihan?",
    "Bukan asam laktat! Ini alasan sebenarnya ototmu sakit setelah angkat beban.",
    "48 jam setelah latihan, hal tak terlihat ini sedang membangun ulang ototmu.",
  ]);
  const [scriptText, setScriptText] = useState(
    document.scenes.map((s) => s.narration_segment).join(" ")
  );
  const [sources] = useState(STARTER_RESEARCH_SOURCES);
  const [busyStage, setBusyStage] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "ok" | "error" | "info"; text: string } | null>(
    null
  );

  const scriptStats = useMemo(() => {
    const trimmed = scriptText.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    const chars = trimmed.length;
    // Indonesian conversational narration averages ~145–155 wpm
    const estDurationMs = Math.round((words / 150) * 60_000);
    const ttsBlocks = Math.max(1, Math.ceil(chars / 500));
    return { words, chars, estDurationMs, fastCredits: ttsBlocks * 5, studioCredits: ttsBlocks * 10 };
  }, [scriptText]);

  const runStage = async (
    stage: "research" | "script" | "voice",
    label: string,
    payload: Record<string, unknown>
  ) => {
    if (!serverOnline || !activeVideoId) {
      setNotice({
        tone: "info",
        text: `Preview Mode: "${label}" payload validated. Start motivebox-server with your provider keys to run live AI orchestration.`,
      });
      return;
    }
    setBusyStage(stage);
    setNotice(null);
    try {
      const job = await studioApi.enqueueStage(activeVideoId, stage, payload);
      setNotice({
        tone: "ok",
        text: `${label} queued (Job ${job.id.slice(0, 8)}). Progress streams live via PostgreSQL SSE.`,
      });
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
    <main className="mb-workspace" aria-label="Story and Voice workspace">
      <div className="mb-workspace-header">
        <div>
          <h1 className="mb-workspace-title">Story, Cited Research & Voice</h1>
          <p className="mb-workspace-desc">
            Verify facts with real web sources, refine the Bahasa Indonesia spoken script, and
            synthesize word-aligned narration before assembling scenes.
          </p>
        </div>

        <button type="button" className="mb-btn" onClick={onJumpToTimeline}>
          <span>Open in Timeline Studio</span>
        </button>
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
        {/* Left: Topic Brief + Hook Picker + Script Editor */}
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <section className="mb-panel">
            <h2 className="mb-panel-title">1. Topic Brief & Fact Research</h2>
            <div className="mb-field-group">
              <label className="mb-label" htmlFor="topic-brief">
                <span>Episode Brief</span>
              </label>
              <textarea
                id="topic-brief"
                className="mb-textarea"
                value={topicBrief}
                onChange={(e) => setTopicBrief(e.target.value)}
              />
            </div>

            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button
                type="button"
                className="mb-btn"
                disabled={busyStage !== null}
                onClick={() =>
                  runStage("research", "Topic Research", {
                    topic_brief: topicBrief,
                    language: "id",
                  })
                }
              >
                <BookOpen size={14} strokeWidth={1.75} />
                <span>{busyStage === "research" ? "Researching..." : "Run Cited Research"}</span>
                <span className="mb-cost-chip">4 cr</span>
              </button>

              <button
                type="button"
                className="mb-btn mb-btn-primary"
                disabled={busyStage !== null}
                onClick={() =>
                  runStage("script", "Script & Hooks", {
                    topic_brief: topicBrief,
                  })
                }
              >
                <FileText size={14} strokeWidth={1.75} />
                <span>{busyStage === "script" ? "Drafting..." : "Draft Script & 3 Hooks"}</span>
                <span className="mb-cost-chip">8 cr</span>
              </button>
            </div>
          </section>

          <section className="mb-panel">
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: 12,
              }}
            >
              <h2 className="mb-panel-title" style={{ margin: 0 }}>
                2. Spoken Narration Script
              </h2>
              <div style={{ display: "flex", gap: 8 }}>
                <span className="mb-badge mb-mono">{scriptStats.words} words</span>
                <span className="mb-badge mb-mono">{scriptStats.chars} chars</span>
                <span className="mb-badge mb-mono" style={{ color: "var(--mb-accent-ochre)" }}>
                  ~{formatTimecode(scriptStats.estDurationMs)}
                </span>
              </div>
            </div>

            <div className="mb-field-group">
              <div className="mb-label">
                <span>Opening Hook Variations</span>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {hooks.map((hook, idx) => (
                  <button
                    key={idx}
                    type="button"
                    className="mb-scene-strip"
                    data-selected={selectedHook === idx}
                    onClick={() => setSelectedHook(idx)}
                  >
                    <span className="mb-scene-index">Hook 0{idx + 1}</span>
                    <span style={{ fontSize: 13 }}>{hook}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="mb-field-group">
              <label className="mb-label" htmlFor="script-editor">
                <span>Approved Narration Copy (Bahasa Indonesia)</span>
              </label>
              <textarea
                id="script-editor"
                className="mb-textarea"
                style={{ minHeight: 140 }}
                value={scriptText}
                onChange={(e) => setScriptText(e.target.value)}
              />
            </div>

            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button
                type="button"
                className="mb-btn mb-btn-primary"
                disabled={busyStage !== null || !scriptText.trim()}
                onClick={() =>
                  runStage("voice", "Voice Synthesis & Word Alignment", {
                    script_text: scriptText,
                    language: "id",
                  })
                }
              >
                <AudioWaveform size={15} strokeWidth={1.75} />
                <span>
                  {busyStage === "voice" ? "Synthesizing..." : "Generate Voice & Word Cues"}
                </span>
                <span className="mb-cost-chip">{scriptStats.studioCredits} cr</span>
              </button>
            </div>
          </section>
        </div>

        {/* Right: Cited Sources & Word Timestamp Check */}
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <section className="mb-panel">
            <h2 className="mb-panel-title">Cited Sources ({sources.length})</h2>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {sources.map((src) => (
                <article
                  key={src.title}
                  style={{
                    padding: 12,
                    borderRadius: "var(--mb-radius-sm)",
                    border: "1px solid var(--mb-border-subtle)",
                    background: "var(--mb-bg-canvas)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 6,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                    }}
                  >
                    <span className="mb-badge mb-mono">{src.domain}</span>
                    <a
                      href={src.url}
                      target="_blank"
                      rel="noreferrer"
                      style={{
                        color: "var(--mb-brand-primary-text)",
                        fontSize: 12,
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        textDecoration: "none",
                      }}
                    >
                      <span>Source</span>
                      <ExternalLink size={12} strokeWidth={1.75} />
                    </a>
                  </div>
                  <strong style={{ fontSize: 13 }}>{src.title}</strong>
                  <p style={{ margin: 0, fontSize: 12, color: "var(--mb-ink-secondary)" }}>
                    {src.snippet}
                  </p>
                </article>
              ))}
            </div>
          </section>

          <section className="mb-panel">
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: 12,
              }}
            >
              <h2 className="mb-panel-title" style={{ margin: 0 }}>
                Word Alignment Preview
              </h2>
              <span className="mb-badge mb-badge-ok mb-mono">
                {document.captions.words.length} cues
              </span>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {document.captions.words.slice(0, 18).map((cue, idx) => (
                <span
                  key={`${cue.start_ms}-${idx}`}
                  className="mb-badge"
                  style={{ gap: 6, padding: "4px 8px" }}
                >
                  <span style={{ color: "var(--mb-ink-primary)" }}>{cue.word}</span>
                  <span className="mb-mono" style={{ color: "var(--mb-ink-muted)" }}>
                    {cue.start_ms}ms
                  </span>
                </span>
              ))}
            </div>
          </section>
        </div>
      </div>
    </main>
  );
};
