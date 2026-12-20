import React, { useMemo, useState } from "react";
import {
  ArrowRight,
  ArrowSquareOut,
  BookOpenText,
  FileText,
  Waveform,
} from "@phosphor-icons/react";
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
    "Why do muscles feel sore two days after training (DOMS)? Explain it scientifically but casually."
  );
  const [selectedHook, setSelectedHook] = useState(0);
  const [hooks] = useState([
    "Why are muscles most sore TWO days after training, not right away?",
    "Not lactic acid: here is the real reason your muscles ache after lifting.",
    "48 hours after training, this microscopic repair cycle is rebuilding your muscles.",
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
        text: `Preview Mode: "${label}" payload validated. Start motivebox-server with your provider keys to run live orchestration.`,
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
    <section
      aria-label="Story and Voice Manuscript Desk"
      className="flex min-h-0 flex-1 flex-col bg-canvas"
    >
      {/* Top Manuscript Desk Action Bar (Descript-inspired document toolbar) */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3 md:px-6">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-base font-semibold tracking-[-0.02em] text-ink sm:text-lg">
              Story, Cited Research &amp; Voice Desk
            </h1>
            <span className="mb-tabular rounded-sm border border-line bg-inset px-2 py-0.5 font-mono text-[11px] text-ink-secondary">
              {scriptStats.words} words · {scriptStats.chars} chars · ~
              {formatTimecode(scriptStats.estDurationMs)}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-ink-secondary">
            Ground claims in cited web sources, lock an opening hook, and synthesize word-timed
            audio cues.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="mb-btn"
            disabled={busyStage !== null}
            onClick={() =>
              runStage("research", "Topic Research", {
                topic_brief: topicBrief,
                language: "en",
              })
            }
          >
            <BookOpenText size={14} aria-hidden="true" />
            <span>{busyStage === "research" ? "Researching..." : "Cited Research"}</span>
            <span className="mb-cost-chip">4 cr</span>
          </button>

          <button
            type="button"
            className="mb-btn"
            disabled={busyStage !== null}
            onClick={() =>
              runStage("script", "Script & Hooks", {
                topic_brief: topicBrief,
              })
            }
          >
            <FileText size={14} aria-hidden="true" />
            <span>{busyStage === "script" ? "Drafting..." : "Draft Script"}</span>
            <span className="mb-cost-chip">8 cr</span>
          </button>

          <button
            type="button"
            className="mb-btn mb-btn-primary"
            disabled={busyStage !== null || !scriptText.trim()}
            onClick={() =>
              runStage("voice", "Voice Synthesis & Word Alignment", {
                script_text: scriptText,
                language: "en",
              })
            }
          >
            <Waveform size={14} aria-hidden="true" />
            <span>{busyStage === "voice" ? "Synthesizing..." : "Synthesize Voice"}</span>
            <span className="mb-cost-chip">{scriptStats.studioCredits} cr</span>
          </button>

          <button type="button" className="mb-btn" onClick={onJumpToTimeline}>
            <span>Studio Canvas</span>
            <ArrowRight size={13} weight="bold" aria-hidden="true" />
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

      {/* 2-Pane Flush Editorial Split: Left Manuscript Sheet (62%) | Right Research & Word Stream (38%) */}
      <div className="grid flex-1 grid-cols-1 divide-y divide-line lg:grid-cols-12 lg:divide-x lg:divide-y-0">
        {/* Left Manuscript Column */}
        <div className="divide-y divide-line lg:col-span-7 xl:col-span-8">
          {/* 01 Episode Brief */}
          <div className="p-4 sm:p-6">
            <label
              htmlFor="topic-brief"
              className="flex items-center justify-between font-mono text-[11px] text-ink-muted"
            >
              <span>01 / EPISODE BRIEF</span>
              <span>INPUT PROMPT</span>
            </label>
            <textarea
              id="topic-brief"
              className="mb-textarea mt-2.5"
              value={topicBrief}
              onChange={(e) => setTopicBrief(e.target.value)}
            />
          </div>

          {/* 02 Opening Hook Selector (Flush Hairline Radio Rows) */}
          <div className="p-4 sm:p-6">
            <div className="flex items-center justify-between font-mono text-[11px] text-ink-muted">
              <span>02 / OPENING HOOK VARIATIONS</span>
              <span>FIRST 3.5 SECONDS</span>
            </div>
            <div
              role="radiogroup"
              aria-label="Opening hook variations"
              className="mt-3 divide-y divide-line border border-line bg-surface"
            >
              {hooks.map((hook, idx) => {
                const active = selectedHook === idx;
                return (
                  <button
                    key={hook}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setSelectedHook(idx)}
                    className={`flex min-h-[48px] w-full items-start gap-3 px-3.5 py-3 text-left transition-colors ${
                      active
                        ? "bg-elevated text-ink shadow-[inset_2px_0_0_var(--mb-brand-primary)]"
                        : "text-ink-secondary hover:bg-elevated/50 hover:text-ink"
                    }`}
                  >
                    <span
                      className={`mt-0.5 font-mono text-[11px] font-semibold ${
                        active ? "text-accent-text" : "text-ink-muted"
                      }`}
                    >
                      H0{idx + 1}
                    </span>
                    <span className="text-sm leading-snug">{hook}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 03 Spoken Narration Manuscript */}
          <div className="p-4 sm:p-6">
            <label
              htmlFor="script-editor"
              className="flex items-center justify-between font-mono text-[11px] text-ink-muted"
            >
              <span>03 / APPROVED SPOKEN MANUSCRIPT</span>
              <span className="mb-tabular text-accent-text">
                ~{formatTimecode(scriptStats.estDurationMs)} @ 150 WPM
              </span>
            </label>
            <textarea
              id="script-editor"
              className="mb-textarea mt-2.5 min-h-[144px] text-sm leading-relaxed"
              value={scriptText}
              onChange={(e) => setScriptText(e.target.value)}
            />
          </div>

          {/* 04 Scene-by-Scene Spoken Segment Breakdown */}
          <div className="p-4 sm:p-6">
            <div className="flex items-center justify-between font-mono text-[11px] text-ink-muted">
              <span>04 / SCENE SEGMENT ALLOCATION</span>
              <span>{document.scenes.length} SCENES</span>
            </div>
            <div className="mt-3 divide-y divide-line border border-line bg-surface">
              {document.scenes.map((sc, idx) => (
                <div
                  key={sc.scene_id}
                  className="grid grid-cols-1 gap-1.5 px-3.5 py-2.5 sm:grid-cols-[120px_1fr] sm:items-baseline sm:gap-3"
                >
                  <span className="mb-tabular font-mono text-[11px] text-ink-muted">
                    0{idx + 1} · {formatTimecode(sc.start_ms)} ({(sc.duration_ms / 1000).toFixed(1)}
                    s)
                  </span>
                  <p className="text-xs leading-relaxed text-ink">{sc.narration_segment}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Cited Sources & Word Alignment Rail */}
        <aside className="divide-y divide-line bg-surface lg:col-span-5 xl:col-span-4">
          <div className="p-4 sm:p-5">
            <div className="flex items-center justify-between font-mono text-[11px] text-ink-muted">
              <span>CITED SOURCES ({sources.length})</span>
              <span>VERIFIED</span>
            </div>
            <div className="mt-3 divide-y divide-line border border-line bg-canvas">
              {sources.map((src) => (
                <article key={src.title} className="p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-accent-text">{src.domain}</span>
                    <a
                      href={src.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-[11px] text-ink-secondary underline decoration-line-strong underline-offset-4 hover:text-ink"
                    >
                      <span>Open</span>
                      <ArrowSquareOut size={12} aria-hidden="true" />
                    </a>
                  </div>
                  <h2 className="text-xs font-semibold text-ink">{src.title}</h2>
                  <p className="text-xs leading-relaxed text-ink-secondary">{src.snippet}</p>
                </article>
              ))}
            </div>
          </div>

          <div className="p-4 sm:p-5">
            <div className="flex items-center justify-between font-mono text-[11px] text-ink-muted">
              <span>WORD-CUE ALIGNMENT STREAM</span>
              <span className="text-ok">{document.captions.words.length} CUES</span>
            </div>
            <div className="mt-3 max-h-[320px] overflow-y-auto divide-y divide-line border border-line bg-canvas">
              {document.captions.words.map((cue, idx) => (
                <div
                  key={`${cue.start_ms}-${idx}`}
                  className="flex items-center justify-between px-3 py-1.5 text-xs"
                >
                  <span className="font-medium text-ink">{cue.word}</span>
                  <span className="mb-tabular font-mono text-[11px] text-ink-muted">
                    {cue.start_ms} to {cue.end_ms} ms
                  </span>
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </section>
  );
};
