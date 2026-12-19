import React, { useMemo, useRef, useState } from "react";
import { Player, type PlayerRef } from "@remotion/player";
import { ArrowRight, Check, Moon, Pause, Play, Sun } from "lucide-react";
import { MotiveboxComposition, calculateDurationInFrames } from "@motivebox/compositions";
import { DEFAULT_BGM_ASSET_URLS } from "../lib/audioCatalog.js";
import { STARTER_SCENE_DOCUMENT } from "../lib/sampleProject.js";

export interface HomePageProps {
  theme: "dark" | "light";
  onToggleTheme: () => void;
  onOpenStudio: () => void;
}

const PREVIEW_CHAPTERS = [
  { id: "sc_01", label: "01 Hook", frame: 22 },
  { id: "sc_02", label: "02 Compare", frame: 120 },
  { id: "sc_04", label: "04 DOMS Curve", frame: 280 },
] as const;

const VALUE_PILLARS = [
  {
    index: "01",
    title: "Identity that holds across every episode.",
    body: "Lock characters, color palettes, typography, and voice pronunciation rules in a versioned Project Identity so episode fifty feels unmistakably yours.",
  },
  {
    index: "02",
    title: "Editable by design, never a black box.",
    body: "Review cited research, refine Bahasa Indonesia scripts, preview Remotion motion frames live in your browser, and edit scenes directly or with Cmd+K patches.",
  },
  {
    index: "03",
    title: "Pay the way you actually work.",
    body: "Start with prepaid QRIS credits and zero monthly commitment, or unlock Studio Pass to connect your own AI providers with predictable workspace limits.",
  },
] as const;

const PIPELINE_STEPS = [
  {
    step: "01",
    name: "Project Identity",
    detail: "Versioned Style Bible, Character Bible, and Voice rules bound to every episode.",
  },
  {
    step: "02",
    name: "Research & Voice",
    detail: "Source-backed script drafting with word-level timestamp alignment for crisp captions.",
  },
  {
    step: "03",
    name: "Live Motion & Cmd+K",
    detail: "Deterministic Remotion MotionCanvas vector animations with live dry-run JSON diffs.",
  },
  {
    step: "04",
    name: "Mastered 1080p Export",
    detail: "H.264 / AAC MP4 mastered to -14 LUFS broadcast loudness with CC0 BGM ducking.",
  },
] as const;

const ECOSYSTEM_PRODUCTS = [
  {
    name: "Motivebox Studio",
    status: "Active",
    active: true,
    desc: "Animated storytelling & explainer production workstation with local-first preview and mastered exports.",
  },
  {
    name: "Motivebox Labs",
    status: "Future",
    active: false,
    desc: "Experimental creative workflows, procedural motion studies, and R&D tools.",
  },
  {
    name: "Motivebox Cloud",
    status: "Future",
    active: false,
    desc: "Managed render farm, Cloudflare R2 media delivery, and team workspace infrastructure.",
  },
  {
    name: "Motivebox API",
    status: "Future",
    active: false,
    desc: "Programmable SceneDocumentV1 rendering and structured creative automation endpoints.",
  },
] as const;

export const HomePage: React.FC<HomePageProps> = ({ theme, onToggleTheme, onOpenStudio }) => {
  const playerRef = useRef<PlayerRef>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [activeChapter, setActiveChapter] = useState<string>(PREVIEW_CHAPTERS[0].id);

  const durationInFrames = useMemo(() => calculateDurationInFrames(STARTER_SCENE_DOCUMENT), []);

  const handleTogglePlay = () => {
    const player = playerRef.current;
    if (!player) return;
    if (isPlaying) {
      player.pause();
      setIsPlaying(false);
    } else {
      player.play();
      setIsPlaying(true);
    }
  };

  const handleSelectChapter = (id: string, frame: number) => {
    setActiveChapter(id);
    playerRef.current?.seekTo(frame);
  };

  return (
    <div className="mb-home">
      {/* Calm 56px Top Navigation */}
      <header className="mb-home-nav">
        <div className="mb-home-nav-inner">
          <a href="/" className="mb-home-brand" onClick={(e) => e.preventDefault()}>
            <svg
              viewBox="0 0 64 64"
              width="24"
              height="24"
              fill="none"
              role="img"
              aria-label="Motivebox"
            >
              <path
                d="M18 8H42C44.2091 8 46 9.79086 46 12C46 14.2091 44.2091 16 42 16H20C17.7909 16 16 17.7909 16 20V42C16 44.2091 14.2091 46 12 46C9.79086 46 8 44.2091 8 42V18C8 12.4772 12.4772 8 18 8Z"
                fill="var(--mb-ink-primary)"
              />
              <path
                d="M56 22V46C56 51.5228 51.5228 56 46 56H22C19.7909 56 18 54.2091 18 52C18 49.7909 19.7909 48 22 48H44C46.2091 48 48 46.2091 48 44V22C48 19.7909 49.7909 18 52 18C54.2091 18 56 19.7909 56 22Z"
                fill="var(--mb-brand-primary)"
              />
              <rect x="24" y="24" width="16" height="16" rx="4.5" fill="var(--mb-brand-primary)" />
            </svg>
            <span className="mb-home-wordmark">Motivebox</span>
          </a>

          <nav className="mb-home-links" aria-label="Homepage sections">
            <a href="#workflow" className="mb-home-link">
              Workflow
            </a>
            <a href="#pipeline" className="mb-home-link">
              Pipeline
            </a>
            <a href="#pricing" className="mb-home-link">
              Pricing
            </a>
            <a href="#ecosystem" className="mb-home-link">
              Platform
            </a>
          </nav>

          <div className="mb-home-nav-actions">
            <button
              type="button"
              className="mb-btn mb-btn-icon"
              aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
              onClick={onToggleTheme}
            >
              {theme === "dark" ? (
                <Sun size={15} strokeWidth={1.75} />
              ) : (
                <Moon size={15} strokeWidth={1.75} />
              )}
            </button>

            <a
              href="/studio"
              className="mb-btn mb-btn-primary"
              onClick={(e) => {
                e.preventDefault();
                onOpenStudio();
              }}
            >
              <span>Open Studio</span>
              <ArrowRight size={14} strokeWidth={2} />
            </a>
          </div>
        </div>
      </header>

      <main className="mb-home-main">
        {/* Editorial Hero with Live Remotion Composition Preview */}
        <section className="mb-hero">
          <div className="mb-hero-copy">
            <div className="mb-hero-eyebrow">
              <span className="mb-status-dot" />
              <span>Motivebox Studio · Phase 0 Preview</span>
            </div>

            <h1 className="mb-hero-title">
              Ideas into <span className="mb-hero-title-accent">something real.</span>
            </h1>

            <p className="mb-hero-subtitle">
              Motivebox Studio gives creators and small studios a structured workspace to produce
              consistent animated storytelling—with locked character identities, editable scenes,
              and full creative control.
            </p>

            <div className="mb-hero-cta">
              <a
                href="/studio"
                className="mb-btn mb-btn-primary mb-btn-lg"
                onClick={(e) => {
                  e.preventDefault();
                  onOpenStudio();
                }}
              >
                <span>Launch Motivebox Studio</span>
                <ArrowRight size={15} strokeWidth={2} />
              </a>

              <a href="#pricing" className="mb-btn mb-btn-lg">
                <span>Explore Pricing (IDR)</span>
              </a>
            </div>

            <div className="mb-hero-specs">
              <div className="mb-hero-spec">
                <span className="mb-mono mb-hero-spec-val">1080p · 30 FPS</span>
                <span className="mb-hero-spec-label">Remotion H.264 Export</span>
              </div>
              <div className="mb-hero-spec-div" />
              <div className="mb-hero-spec">
                <span className="mb-mono mb-hero-spec-val">-14 LUFS</span>
                <span className="mb-hero-spec-label">Broadcast Audio Master</span>
              </div>
              <div className="mb-hero-spec-div" />
              <div className="mb-hero-spec">
                <span className="mb-mono mb-hero-spec-val">Local + Cloud</span>
                <span className="mb-hero-spec-label">AI-Provider Agnostic</span>
              </div>
            </div>
          </div>

          <div className="mb-hero-stage" aria-label="Live Motivebox Studio composition preview">
            <div className="mb-hero-stage-bar">
              <div className="mb-hero-stage-title">
                <span className="mb-mono">Sains Tubuh ID</span>
                <span className="mb-hero-stage-sep">·</span>
                <span>Live Remotion Canvas</span>
              </div>
              <button
                type="button"
                className="mb-btn mb-btn-sm"
                onClick={handleTogglePlay}
              >
                {isPlaying ? (
                  <>
                    <Pause size={12} strokeWidth={1.75} />
                    <span>Pause</span>
                  </>
                ) : (
                  <>
                    <Play
                      size={12}
                      strokeWidth={1.75}
                      style={{ color: "var(--mb-brand-primary-text)" }}
                    />
                    <span>Play</span>
                  </>
                )}
              </button>
            </div>

            <div className="mb-hero-viewport">
              <div className="mb-hero-player-shell">
                <Player
                  ref={playerRef}
                  component={MotiveboxComposition}
                  inputProps={{
                    document: STARTER_SCENE_DOCUMENT,
                    assetUrls: DEFAULT_BGM_ASSET_URLS,
                    includeAudioPreview: true,
                  }}
                  initialFrame={22}
                  durationInFrames={durationInFrames}
                  fps={STARTER_SCENE_DOCUMENT.canvas.fps}
                  compositionWidth={STARTER_SCENE_DOCUMENT.canvas.width}
                  compositionHeight={STARTER_SCENE_DOCUMENT.canvas.height}
                  style={{ width: "100%", height: "100%" }}
                  controls={false}
                  loop
                />
              </div>
            </div>

            <div className="mb-hero-stage-foot">
              <div className="mb-hero-chapters" role="group" aria-label="Preview chapters">
                {PREVIEW_CHAPTERS.map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    className="mb-chapter-btn"
                    aria-pressed={activeChapter === ch.id}
                    onClick={() => handleSelectChapter(ch.id, ch.frame)}
                  >
                    {ch.label}
                  </button>
                ))}
              </div>

              <a
                href="/studio"
                className="mb-hero-edit-link"
                onClick={(e) => {
                  e.preventDefault();
                  onOpenStudio();
                }}
              >
                <span>Open in Timeline</span>
                <ArrowRight size={12} strokeWidth={2} />
              </a>
            </div>
          </div>
        </section>

        {/* Core Value Pillars */}
        <section id="workflow" className="mb-home-section">
          <div className="mb-section-head">
            <span className="mb-micro-label">Why Motivebox</span>
            <h2 className="mb-section-title">Built for recurring craft, not one-off prompts.</h2>
          </div>

          <div className="mb-pillar-grid">
            {VALUE_PILLARS.map((pillar) => (
              <article key={pillar.index} className="mb-pillar-card">
                <span className="mb-mono mb-pillar-num">{pillar.index}</span>
                <h3 className="mb-pillar-title">{pillar.title}</h3>
                <p className="mb-pillar-body">{pillar.body}</p>
              </article>
            ))}
          </div>
        </section>

        {/* 4-Stage Deterministic Pipeline */}
        <section id="pipeline" className="mb-home-section">
          <div className="mb-section-head">
            <span className="mb-micro-label">Production Workflow</span>
            <h2 className="mb-section-title">
              From topic brief to mastered MP4 with human checkpoints.
            </h2>
          </div>

          <div className="mb-pipeline-grid">
            {PIPELINE_STEPS.map((item) => (
              <div key={item.step} className="mb-pipeline-card">
                <div className="mb-pipeline-top">
                  <span className="mb-mono mb-pipeline-step">{item.step}</span>
                  <h3 className="mb-pipeline-name">{item.name}</h3>
                </div>
                <p className="mb-pipeline-detail">{item.detail}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Indonesia-First Transparent Pricing */}
        <section id="pricing" className="mb-home-section">
          <div className="mb-section-head">
            <span className="mb-micro-label">Commercial Model · Indonesia First</span>
            <h2 className="mb-section-title">Two clear ways to produce, zero surprise bills.</h2>
            <p className="mb-section-desc">
              Every AI operation and 1080p export displays its exact credit and Rupiah estimate
              before execution (<span className="mb-mono">1 Credit = Rp 200</span>).
            </p>
          </div>

          <div className="mb-pricing-grid">
            <div className="mb-price-card">
              <div className="mb-price-head">
                <div>
                  <span className="mb-badge">Zero Monthly Commitment</span>
                  <h3 className="mb-price-title">PAYG QRIS Credits</h3>
                </div>
                <div className="mb-price-anchor">
                  <span className="mb-mono mb-price-num">Rp 50k</span>
                  <span className="mb-price-unit">starting pack</span>
                </div>
              </div>

              <p className="mb-price-desc">
                Top up instantly via Indonesian QRIS and start producing with Managed AI routing.
                Packs available at <span className="mb-mono">Rp 50k / 99k / 249k / 499k</span>.
              </p>

              <ul className="mb-price-list">
                <li>
                  <Check size={14} strokeWidth={2} />
                  <span>Full Motivebox Studio editor &amp; Cmd+K AI Co-Editor included</span>
                </li>
                <li>
                  <Check size={14} strokeWidth={2} />
                  <span>12-month rolling credit validity (renews on any top-up)</span>
                </li>
                <li>
                  <Check size={14} strokeWidth={2} />
                  <span>1 active project with 90-day rolling asset retention</span>
                </li>
                <li>
                  <Check size={14} strokeWidth={2} />
                  <span>Automatic credit refund on failed AI or render jobs</span>
                </li>
              </ul>

              <a
                href="/studio"
                className="mb-btn mb-btn-lg"
                style={{ width: "100%" }}
                onClick={(e) => {
                  e.preventDefault();
                  onOpenStudio();
                }}
              >
                <span>Try Studio Preview</span>
                <ArrowRight size={14} strokeWidth={2} />
              </a>
            </div>

            <div className="mb-price-card mb-price-card-featured">
              <div className="mb-price-head">
                <div>
                  <span className="mb-badge mb-badge-ok">For Active Channels &amp; Studios</span>
                  <h3 className="mb-price-title">Studio Pass (BYOK)</h3>
                </div>
                <div className="mb-price-anchor">
                  <span className="mb-mono mb-price-num">Rp 99k</span>
                  <span className="mb-price-unit">/ month</span>
                </div>
              </div>

              <p className="mb-price-desc">
                Connect your own OpenRouter, ElevenLabs, or OpenAI-compatible API keys directly.
                Tiers at <span className="mb-mono">Rp 99k / 199k / 399k</span> per month.
              </p>

              <ul className="mb-price-list">
                <li>
                  <Check size={14} strokeWidth={2} />
                  <span>Bring Your Own Keys (BYOK) across all supported AI providers</span>
                </li>
                <li>
                  <Check size={14} strokeWidth={2} />
                  <span>Permanent project storage &amp; multi-channel workspaces</span>
                </li>
                <li>
                  <Check size={14} strokeWidth={2} />
                  <span>Included monthly 1080p render minutes &amp; priority queue</span>
                </li>
                <li>
                  <Check size={14} strokeWidth={2} />
                  <span>Local-first mode runs on your own machine with Docker Compose</span>
                </li>
              </ul>

              <a
                href="/studio"
                className="mb-btn mb-btn-primary mb-btn-lg"
                style={{ width: "100%" }}
                onClick={(e) => {
                  e.preventDefault();
                  onOpenStudio();
                }}
              >
                <span>Launch Motivebox Studio</span>
                <ArrowRight size={14} strokeWidth={2} />
              </a>
            </div>
          </div>
        </section>

        {/* Brand Architecture */}
        <section id="ecosystem" className="mb-home-section">
          <div className="mb-section-head">
            <span className="mb-micro-label">Motivebox Platform</span>
            <h2 className="mb-section-title">A home for creative possibilities.</h2>
          </div>

          <div className="mb-eco-grid">
            {ECOSYSTEM_PRODUCTS.map((item) => (
              <div key={item.name} className="mb-eco-card" data-active={item.active}>
                <div className="mb-eco-top">
                  <h3 className="mb-eco-name">{item.name}</h3>
                  <span className={`mb-badge ${item.active ? "mb-badge-ok" : ""}`}>
                    {item.status}
                  </span>
                </div>
                <p className="mb-eco-desc">{item.desc}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="mb-home-footer">
        <div className="mb-home-footer-inner">
          <div className="mb-home-footer-brand">
            <span className="mb-home-wordmark">Motivebox</span>
            <span className="mb-home-footer-tag">A home for creative possibilities.</span>
          </div>

          <div className="mb-home-footer-links">
            <a
              href="/studio"
              className="mb-home-link"
              onClick={(e) => {
                e.preventDefault();
                onOpenStudio();
              }}
            >
              Motivebox Studio
            </a>
            <a
              href="https://github.com/aprian1337/motivebox"
              target="_blank"
              rel="noreferrer"
              className="mb-home-link"
            >
              GitHub
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
};
