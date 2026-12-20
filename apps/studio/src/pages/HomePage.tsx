import React, { useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Player, type PlayerRef } from "@remotion/player";
import {
  ArrowRight,
  ArrowUpRight,
  CaretDown,
  Check,
  Desktop,
  List,
  LockKey,
  Moon,
  Pause,
  Play,
  Sun,
  X,
} from "@phosphor-icons/react";
import {
  MotiveboxComposition,
  calculateDurationInFrames,
} from "@motivebox/compositions";
import { BrandMark } from "../components/BrandMark.js";
import { ErrorBoundary } from "../components/ErrorBoundary.js";
import { SafeZoneOverlay, type SafeZonePlatform } from "../components/SafeZoneOverlay.js";
import { StaticSceneCard } from "../components/StaticSceneCard.js";
import { HOME_CONTENT, type PipelineStage } from "../content/homeContent.js";
import { formatTimecode } from "../lib/api.js";
import { DEFAULT_BGM_ASSET_URLS } from "../lib/audioCatalog.js";
import { STARTER_RESEARCH_SOURCES, STARTER_SCENE_DOCUMENT } from "../lib/sampleProject.js";
import { watchReveals } from "../lib/scrollEngine.js";
import type { ResolvedTheme, ThemePreference } from "../lib/useTheme.js";

function scrollToSection(target: string | number): void {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const behavior: ScrollBehavior = reduced ? "instant" : "smooth";
  if (typeof target === "number") {
    window.scrollTo({ top: target, behavior });
    return;
  }
  const el = document.querySelector<HTMLElement>(target);
  el?.scrollIntoView({ behavior, block: "start" });
}

interface HomePageProps {
  themePreference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  onCycleTheme: () => void;
  onOpenStudio: () => void;
}

const TOTAL_FRAMES = calculateDurationInFrames(STARTER_SCENE_DOCUMENT);
const FPS = STARTER_SCENE_DOCUMENT.canvas.fps;
const TOTAL_DURATION_MS = STARTER_SCENE_DOCUMENT.scenes.reduce((sum, s) => sum + s.duration_ms, 0);
const TAGLINE_WORDS = HOME_CONTENT.taglineStatement.split(" ");

export const HomePage: React.FC<HomePageProps> = ({
  themePreference,
  resolvedTheme,
  onCycleTheme,
  onOpenStudio,
}) => {
  const pageRef = useRef<HTMLDivElement | null>(null);
  const heroPlayerRef = useRef<PlayerRef | null>(null);
  const taglineRef = useRef<HTMLParagraphElement | null>(null);

  const [heroPlaying, setHeroPlaying] = useState(false);
  const [heroSceneIdx, setHeroSceneIdx] = useState(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeStageId, setActiveStageId] = useState<PipelineStage["id"]>("research");
  const [demoSafeZone, setDemoSafeZone] = useState<SafeZonePlatform>("tiktok");
  const [demoHorizontal, setDemoHorizontal] = useState(false);
  const [pricingMode, setPricingMode] = useState<"monthly" | "yearly" | "payg">("yearly");
  const [openFaqId, setOpenFaqId] = useState<string>(HOME_CONTENT.faq.items[0].id);
  const [legalDialog, setLegalDialog] = useState<"privacy" | "terms" | null>(null);
  const [activeWordCount, setActiveWordCount] = useState<number>(TAGLINE_WORDS.length);

  useEffect(() => {
    const stopReveals = watchReveals(pageRef.current ?? document);
    return () => {
      stopReveals();
    };
  }, []);

  // Word-by-word scroll reveal for tagline section (rAF-throttled, reduced-motion safe)
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setActiveWordCount(TAGLINE_WORDS.length);
      return;
    }

    let rafId = 0;
    const updateWords = () => {
      rafId = 0;
      const el = taglineRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || 800;
      const start = vh * 0.86;
      const end = vh * 0.28;
      const progress = Math.max(0, Math.min(1, (start - rect.top) / Math.max(1, start - end)));
      setActiveWordCount(Math.max(1, Math.round(progress * TAGLINE_WORDS.length)));
    };

    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(updateWords);
      }
    };

    updateWords();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileMenuOpen]);

  const handleToggleHeroPlay = () => {
    const player = heroPlayerRef.current;
    if (!player) return;
    if (heroPlaying) {
      player.pause();
      setHeroPlaying(false);
    } else {
      player.play();
      setHeroPlaying(true);
    }
  };

  const handleSeekHeroScene = (idx: number) => {
    const scene = STARTER_SCENE_DOCUMENT.scenes[idx];
    if (!scene) return;
    setHeroSceneIdx(idx);
    const targetFrame = Math.round(((scene.start_ms + 300) / 1000) * FPS);
    heroPlayerRef.current?.seekTo(targetFrame);
  };

  const activeHeroScene = STARTER_SCENE_DOCUMENT.scenes[heroSceneIdx] ?? STARTER_SCENE_DOCUMENT.scenes[0];
  const activeHeroFrame = Math.round(((activeHeroScene.start_ms + 300) / 1000) * FPS);

  const themeLabel =
    themePreference === "system"
      ? `Theme: System (${resolvedTheme})`
      : themePreference === "dark"
        ? "Theme: Dark"
        : "Theme: Light";

  return (
    <div ref={pageRef} className="min-h-screen bg-canvas text-ink">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[70] focus:rounded-sm focus:bg-accent focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-[#04141a]"
      >
        Skip to main content
      </a>

      {/* Top Glass Header (Permitted Selective Glass Surface #1 — DESIGN.md §3 & §7) */}
      <header
        className="fixed inset-x-0 top-0 z-50 border-b border-line"
        style={{
          backgroundColor: "var(--mb-nav-glass)",
          backdropFilter: "blur(14px)",
          WebkitBackdropFilter: "blur(14px)",
        }}
      >
        <div className="mx-auto flex h-16 max-w-[1360px] items-center justify-between gap-3 px-4 sm:px-8">
          <div className="flex items-center gap-6 lg:gap-8">
            <a
              href="#top"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection(0);
              }}
              className="inline-flex min-h-[44px] items-center gap-2.5 text-ink no-underline"
            >
              <BrandMark size={20} />
              <span className="font-display text-sm font-semibold tracking-[0.06em] text-ink">
                {HOME_CONTENT.nav.brand}
              </span>
            </a>

            <span aria-hidden="true" className="hidden h-4 w-px bg-line-strong md:block" />

            <nav aria-label="Primary navigation" className="hidden items-center gap-6 md:flex">
              {HOME_CONTENT.nav.links.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={(e) => {
                    e.preventDefault();
                    scrollToSection(link.href);
                  }}
                  className="text-sm font-medium text-ink-secondary transition-colors duration-200 hover:text-ink"
                >
                  {link.label}
                </a>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onCycleTheme}
              title={themeLabel}
              aria-label={themeLabel}
              className="inline-flex h-11 w-11 items-center justify-center rounded-sm border border-line bg-surface text-ink-secondary transition-colors duration-200 hover:border-line-strong hover:text-ink md:h-9 md:w-9"
            >
              {themePreference === "system" ? (
                <Desktop size={16} aria-hidden="true" />
              ) : resolvedTheme === "dark" ? (
                <Sun size={16} aria-hidden="true" />
              ) : (
                <Moon size={16} aria-hidden="true" />
              )}
            </button>

            <span aria-hidden="true" className="hidden h-4 w-px bg-line md:block" />

            <button
              type="button"
              onClick={onOpenStudio}
              className="hidden h-9 items-center px-3 text-sm font-medium text-ink-secondary transition-colors duration-200 hover:text-ink md:inline-flex"
            >
              {HOME_CONTENT.nav.secondaryAction}
            </button>

            <button
              type="button"
              onClick={onOpenStudio}
              className="mb-cta-primary inline-flex min-h-[44px] items-center gap-1.5 px-3.5 text-xs sm:text-sm md:min-h-[36px] md:px-4"
            >
              <span>{HOME_CONTENT.nav.primaryCta}</span>
              <ArrowRight size={14} weight="bold" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={mobileMenuOpen}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-sm border border-line bg-surface px-3 text-xs font-medium text-ink md:hidden"
            >
              {mobileMenuOpen ? (
                <X size={16} aria-hidden="true" />
              ) : (
                <List size={16} aria-hidden="true" />
              )}
              <span>Menu</span>
            </button>
          </div>
        </div>

        {/* Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="border-t border-line bg-surface px-4 py-4 md:hidden">
            <nav aria-label="Mobile navigation" className="flex flex-col divide-y divide-line">
              {HOME_CONTENT.nav.links.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={(e) => {
                    e.preventDefault();
                    setMobileMenuOpen(false);
                    scrollToSection(link.href);
                  }}
                  className="flex min-h-[44px] items-center justify-between px-2 text-sm font-medium text-ink-secondary hover:text-ink"
                >
                  <span>{link.label}</span>
                  <ArrowRight size={14} aria-hidden="true" className="text-ink-muted" />
                </a>
              ))}
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenStudio();
                }}
                className="flex min-h-[44px] items-center justify-between px-2 text-left text-sm font-semibold text-accent-text"
              >
                <span>{HOME_CONTENT.nav.secondaryAction}</span>
                <ArrowUpRight size={15} aria-hidden="true" />
              </button>
            </nav>
          </div>
        )}
      </header>

      <main id="main-content">
        {/* SECTION 1: EDITORIAL HERO + INTERACTIVE EDITING-BAY MONITOR */}
        <section id="top" className="border-b border-line pt-20 sm:pt-24">
          {/* Technical Sequence Datum + Calibrated Ruler Ticks */}
          <div className="mx-auto max-w-[1360px] px-4 sm:px-8">
            <div className="mb-ruler flex flex-wrap items-center justify-between gap-2 pb-3.5 pt-2 font-mono text-[11px] text-ink-muted">
              <span>SEQ 01 · SCENE_DOCUMENT_V1</span>
              <span className="hidden sm:inline">1080x1920 · 30 FPS · -14.0 LUFS</span>
              <span className="mb-tabular">
                TC 00:{String(Math.floor(TOTAL_FRAMES / FPS)).padStart(2, "0")}.00
              </span>
            </div>
          </div>

          <div className="mx-auto grid max-w-[1360px] grid-cols-1 gap-10 px-4 py-10 sm:px-8 sm:py-16 lg:grid-cols-12 lg:items-end lg:gap-8 lg:py-20">
            {/* Left 7-Column Display Typography + Architecture Strip */}
            <div className="flex flex-col justify-between lg:col-span-7">
              <div>
                <h1 className="font-display text-[clamp(3.5rem,9.6vw,8.5rem)] leading-[0.9] font-semibold tracking-[-0.05em] text-ink">
                  {HOME_CONTENT.hero.headlineLines[0]}
                  <br />
                  {HOME_CONTENT.hero.headlineLines[1]}
                  <br />
                  <span className="mb-move inline-block text-accent">
                    {HOME_CONTENT.hero.headlineAccent}
                  </span>
                </h1>

                <p className="mt-8 max-w-[54ch] text-base leading-relaxed text-ink-secondary sm:text-lg">
                  {HOME_CONTENT.hero.subcopy}
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={onOpenStudio}
                    className="mb-cta-primary inline-flex min-h-[46px] items-center gap-2 px-6 text-sm"
                  >
                    <span>{HOME_CONTENT.hero.primaryCta}</span>
                    <ArrowRight size={15} weight="bold" aria-hidden="true" />
                  </button>

                  <a
                    href="#workspace"
                    onClick={(e) => {
                      e.preventDefault();
                      scrollToSection("#workspace");
                    }}
                    className="inline-flex min-h-[46px] items-center px-2 text-sm font-medium text-ink underline decoration-line-strong underline-offset-[6px] transition-colors duration-200 hover:decoration-accent"
                  >
                    {HOME_CONTENT.hero.secondaryCta}
                  </a>
                </div>
              </div>

              {/* 3-Cell Hairline Architecture Facts (Linear-inspired contiguous hairline strip) */}
              <dl className="mt-12 grid grid-cols-1 divide-y divide-line border-y border-line sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                {HOME_CONTENT.hero.architectureFacts.map((fact, idx) => (
                  <div
                    key={fact.label}
                    className={`py-3.5 ${idx > 0 ? "sm:pl-5" : ""} ${idx < 2 ? "sm:pr-5" : ""}`}
                  >
                    <dt className="font-mono text-[11px] text-ink-muted">{fact.label}</dt>
                    <dd className="mt-1 text-sm font-medium text-ink">{fact.value}</dd>
                  </div>
                ))}
              </dl>
            </div>

            {/* Right 5-Column Authentic Editing-Bay Monitor + Interactive 5-Scene Scrub Strip */}
            <div className="lg:col-span-5">
              <div
                className="mx-auto max-w-[440px] rounded-md border border-line-strong bg-surface p-3 sm:p-4"
                style={{ boxShadow: "var(--mb-shadow-preview)" }}
              >
                {/* Monitor Top Bar */}
                <div className="flex items-center justify-between gap-2 border-b border-line pb-2.5 font-mono text-[11px]">
                  <div className="flex items-center gap-2 text-ink">
                    <span aria-hidden="true" className="h-2 w-2 rounded-none bg-accent" />
                    <span>LIVE REMOCANVAS</span>
                  </div>
                  <span className="mb-tabular text-ink-muted">
                    F {String(activeHeroFrame).padStart(3, "0")} / {TOTAL_FRAMES}
                  </span>
                </div>

                {/* Monitor Stage Backdrop (Always Dark #0b0c0e per DESIGN.md §3) */}
                <div className="relative mt-3 flex justify-center rounded-sm bg-stage px-4 py-4 sm:px-6">
                  <div className="w-full max-w-[240px] overflow-hidden rounded-sm border border-white/15 bg-black">
                    <ErrorBoundary fallbackTitle="Live preview unavailable in this browser.">
                      <Player
                        ref={heroPlayerRef}
                        component={MotiveboxComposition}
                        inputProps={{
                          document: STARTER_SCENE_DOCUMENT,
                          assetUrls: DEFAULT_BGM_ASSET_URLS,
                        }}
                        initialFrame={24}
                        durationInFrames={TOTAL_FRAMES}
                        compositionWidth={STARTER_SCENE_DOCUMENT.canvas.width}
                        compositionHeight={STARTER_SCENE_DOCUMENT.canvas.height}
                        fps={FPS}
                        loop
                        controls={false}
                        acknowledgeRemotionLicense
                        numberOfSharedAudioTags={0}
                        style={{ width: "100%", aspectRatio: "9 / 16", display: "block" }}
                      />
                    </ErrorBoundary>
                  </div>

                  {/* Permitted Selective Glass Surface #2: Hero Playback Control */}
                  <button
                    type="button"
                    onClick={handleToggleHeroPlay}
                    aria-label={heroPlaying ? "Pause live hero preview" : "Play live hero preview"}
                    className="mb-glass absolute right-3 bottom-3 inline-flex min-h-[40px] items-center gap-2 rounded-sm px-3.5 text-xs font-semibold text-ink transition-transform duration-150 active:scale-[0.98]"
                  >
                    {heroPlaying ? (
                      <Pause size={14} weight="fill" aria-hidden="true" />
                    ) : (
                      <Play size={14} weight="fill" aria-hidden="true" />
                    )}
                    <span>{heroPlaying ? "Pause" : "Play"}</span>
                  </button>
                </div>

                {/* Interactive 5-Scene Sequence Selector Seeking the Live Remotion Player */}
                <div className="mt-3">
                  <div className="flex items-center justify-between font-mono text-[11px] text-ink-muted">
                    <span>CLICK SCENE TO SEEK</span>
                    <span className="mb-tabular">
                      {activeHeroScene.scene_id} · {(activeHeroScene.duration_ms / 1000).toFixed(1)}s
                    </span>
                  </div>
                  <div
                    role="group"
                    aria-label="Starter episode scenes"
                    className="mt-2 grid grid-cols-5 gap-1.5"
                  >
                    {STARTER_SCENE_DOCUMENT.scenes.map((sc, idx) => {
                      const selected = idx === heroSceneIdx;
                      return (
                        <button
                          key={sc.scene_id}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => handleSeekHeroScene(idx)}
                          className={`flex min-h-[44px] flex-col justify-between rounded-sm border p-1.5 text-left transition-colors duration-150 ${
                            selected
                              ? "border-accent bg-accent-soft text-ink"
                              : "border-line bg-inset text-ink-secondary hover:border-line-strong hover:text-ink"
                          }`}
                        >
                          <span className="font-mono text-[10px] font-semibold">
                            0{idx + 1}
                          </span>
                          <span className="mb-tabular font-mono text-[10px] text-ink-muted">
                            {(sc.duration_ms / 1000).toFixed(1)}s
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 2: INTERACTIVE 4-STAGE PRODUCTION PIPELINE (Contiguous Hairline Split) */}
        <section id="workflow" className="scroll-mt-20 border-b border-line py-20 sm:py-28">
          <div className="mx-auto max-w-[1360px] px-4 sm:px-8">
            <div className="max-w-2xl" data-reveal="">
              <p className="font-mono text-xs text-accent-text">01 / PRODUCTION PIPELINE</p>
              <h2 className="mt-3 font-display text-3xl leading-[1.08] font-semibold tracking-[-0.03em] text-ink sm:text-5xl">
                {HOME_CONTENT.pipeline.heading}
              </h2>
              <p className="mt-4 text-base leading-relaxed text-ink-secondary">
                {HOME_CONTENT.pipeline.subcopy}
              </p>
            </div>

            <div className="mt-12 grid grid-cols-1 border border-line lg:grid-cols-12">
              {/* Left 5-Col Selectable Hairline Stage Rows */}
              <div
                role="tablist"
                aria-label="Production pipeline stages"
                className="divide-y divide-line border-b border-line lg:col-span-5 lg:border-r lg:border-b-0"
              >
                {HOME_CONTENT.pipeline.stages.map((stage) => {
                  const active = stage.id === activeStageId;
                  return (
                    <button
                      key={stage.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setActiveStageId(stage.id)}
                      className={`flex w-full flex-col gap-1.5 p-5 text-left transition-colors duration-150 sm:p-6 ${
                        active
                          ? "bg-surface shadow-[inset_3px_0_0_var(--mb-brand-primary)]"
                          : "bg-canvas hover:bg-surface/60"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span
                          className={`font-mono text-xs font-semibold ${
                            active ? "text-accent-text" : "text-ink-muted"
                          }`}
                        >
                          STAGE {stage.number}
                        </span>
                        <span className="font-mono text-[11px] text-ink-muted">
                          {stage.outputSpec.split("+")[0].trim()}
                        </span>
                      </div>
                      <h3 className="font-display text-lg font-semibold text-ink">
                        {stage.title}
                      </h3>
                      <p className="text-sm leading-relaxed text-ink-secondary">
                        {stage.summary}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Right 7-Col Authentic Stage Data Specimen */}
              <div className="flex flex-col justify-between bg-surface p-5 sm:p-8 lg:col-span-7">
                {activeStageId === "research" && (
                  <div className="space-y-6">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-4">
                      <div>
                        <span className="font-mono text-xs text-accent-text">
                          WORKSPACE · STORY &amp; VOICE
                        </span>
                        <h3 className="mt-1 font-display text-xl font-semibold text-ink">
                          Cited Literature &amp; Spoken Manuscript
                        </h3>
                      </div>
                      <span className="rounded-sm border border-line bg-inset px-2.5 py-1 font-mono text-xs text-ink-secondary">
                        30 words · ~00:15.20
                      </span>
                    </div>

                    <div className="divide-y divide-line border border-line bg-canvas">
                      {STARTER_RESEARCH_SOURCES.map((src) => (
                        <div key={src.url} className="p-4">
                          <div className="flex items-center justify-between font-mono text-[11px] text-ink-muted">
                            <span>{src.domain}</span>
                            <span>CITED SOURCE</span>
                          </div>
                          <p className="mt-1 text-sm font-semibold text-ink">{src.title}</p>
                          <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                            {src.snippet}
                          </p>
                        </div>
                      ))}
                    </div>

                    <div className="rounded-sm border border-line bg-inset p-4">
                      <div className="font-mono text-[11px] text-ink-muted">
                        APPROVED SPOKEN SCRIPT
                      </div>
                      <p className="mt-2 text-sm leading-relaxed text-ink">
                        {STARTER_SCENE_DOCUMENT.scenes.map((s) => s.narration_segment).join(" ")}
                      </p>
                    </div>
                  </div>
                )}

                {activeStageId === "identity" && (
                  <div className="space-y-6">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-4">
                      <div>
                        <span className="font-mono text-xs text-accent-text">
                          WORKSPACE · IDENTITY &amp; CAST
                        </span>
                        <h3 className="mt-1 font-display text-xl font-semibold text-ink">
                          Immutable Channel Bible Snapshot
                        </h3>
                      </div>
                      <span className="inline-flex items-center gap-1.5 rounded-sm border border-line bg-inset px-2.5 py-1 font-mono text-xs text-accent-text">
                        <LockKey size={13} aria-hidden="true" />
                        <span>LOCKED · v1</span>
                      </span>
                    </div>

                    <div className="grid grid-cols-1 divide-y divide-line border border-line bg-canvas sm:grid-cols-2 sm:divide-x sm:divide-y-0">
                      <div className="p-4">
                        <div className="font-mono text-[11px] text-ink-muted">
                          RECURRING HOST CAST
                        </div>
                        <p className="mt-1.5 text-sm font-semibold text-ink">
                          Raka · Main Narrator Host
                        </p>
                        <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                          Structured cerulean overshirt, round dark-rimmed glasses, 4 reusable
                          vector expression poses at Rp 0 per episode.
                        </p>
                        <div className="mt-3 flex flex-wrap gap-1.5 font-mono text-[11px] text-ink-secondary">
                          <span className="rounded-sm border border-line bg-surface px-2 py-0.5">
                            pose:neutral
                          </span>
                          <span className="rounded-sm border border-line bg-surface px-2 py-0.5">
                            pose:explaining
                          </span>
                          <span className="rounded-sm border border-line bg-surface px-2 py-0.5">
                            pose:curious
                          </span>
                        </div>
                      </div>

                      <div className="p-4">
                        <div className="font-mono text-[11px] text-ink-muted">
                          LOCKED PALETTE &amp; PHONETICS
                        </div>
                        <div className="mt-2.5 flex items-center gap-2">
                          {[
                            STARTER_SCENE_DOCUMENT.style_tokens.surface_color,
                            STARTER_SCENE_DOCUMENT.style_tokens.brand_accent,
                            STARTER_SCENE_DOCUMENT.style_tokens.highlight_accent,
                            STARTER_SCENE_DOCUMENT.style_tokens.text_primary,
                          ].map((hex) => (
                            <div key={hex} className="flex items-center gap-1.5">
                              <span
                                className="h-5 w-5 rounded-sm border border-line-strong"
                                style={{ backgroundColor: hex }}
                              />
                            </div>
                          ))}
                        </div>
                        <div className="mt-3 space-y-1 border-t border-line pt-2.5 font-mono text-[11px] text-ink-secondary">
                          <div>DOMS = doms</div>
                          <div>LUFS = lafs</div>
                          <div>QRIS = kris</div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {activeStageId === "timeline" && (
                  <div className="space-y-6">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-4">
                      <div>
                        <span className="font-mono text-xs text-accent-text">
                          WORKSPACE · STUDIO CANVAS + CMD+K
                        </span>
                        <h3 className="mt-1 font-display text-xl font-semibold text-ink">
                          Dry-Run JSON Patch Diff &amp; Word Cues
                        </h3>
                      </div>
                      <span className="rounded-sm border border-line bg-inset px-2.5 py-1 font-mono text-xs text-ink-secondary">
                        1 cr dry-run · Undo Cmd+Z
                      </span>
                    </div>

                    <div className="rounded-sm border border-line bg-inset p-4 font-mono text-xs leading-relaxed">
                      <div className="text-ink">
                        &gt; Highlight key words in captions and set max 3 words per line
                      </div>
                      <div className="mt-3 space-y-1 border-t border-line pt-3 text-ok">
                        <div>+ captions.style = &quot;word_highlight_pill&quot;</div>
                        <div>+ captions.max_words_per_chunk = 3</div>
                        <div>+ captions.words[3].emphasis = true (&quot;muscles&quot;)</div>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {STARTER_SCENE_DOCUMENT.captions.words.slice(0, 10).map((cue, i) => (
                        <span
                          key={`${cue.word}-${i}`}
                          className={`rounded-sm border px-2 py-1 font-mono text-xs ${
                            i === 3
                              ? "border-accent bg-accent-soft font-semibold text-ink"
                              : "border-line bg-canvas text-ink-secondary"
                          }`}
                        >
                          {cue.word}{" "}
                          <span className="text-[10px] text-ink-muted">{cue.start_ms}ms</span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {activeStageId === "mastering" && (
                  <div className="space-y-6">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-4">
                      <div>
                        <span className="font-mono text-xs text-accent-text">
                          RENDER WORKER · REMOTION + FFMPEG
                        </span>
                        <h3 className="mt-1 font-display text-xl font-semibold text-ink">
                          Broadcast Loudness &amp; Schema Verification
                        </h3>
                      </div>
                      <span className="rounded-sm border border-line bg-inset px-2.5 py-1 font-mono text-xs text-ok">
                        Schema Valid · 0 errors
                      </span>
                    </div>

                    <dl className="grid grid-cols-2 divide-x divide-y divide-line border border-line bg-canvas sm:grid-cols-4 sm:divide-y-0">
                      <div className="p-3.5">
                        <dt className="font-mono text-[11px] text-ink-muted">Resolution</dt>
                        <dd className="mt-1 font-mono text-sm font-semibold text-ink">1080x1920</dd>
                      </div>
                      <div className="p-3.5">
                        <dt className="font-mono text-[11px] text-ink-muted">Frame Rate</dt>
                        <dd className="mt-1 font-mono text-sm font-semibold text-ink">30 fps</dd>
                      </div>
                      <div className="p-3.5">
                        <dt className="font-mono text-[11px] text-ink-muted">Loudness</dt>
                        <dd className="mt-1 font-mono text-sm font-semibold text-ink">-14.0 LUFS</dd>
                      </div>
                      <div className="p-3.5">
                        <dt className="font-mono text-[11px] text-ink-muted">PAYG Export</dt>
                        <dd className="mt-1 font-mono text-sm font-semibold text-accent-text">
                          6 cr / 30s
                        </dd>
                      </div>
                    </dl>
                  </div>
                )}

                <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-line pt-5">
                  <p className="max-w-[48ch] text-xs leading-relaxed text-ink-muted">
                    {HOME_CONTENT.pipeline.stages.find((s) => s.id === activeStageId)?.detail}
                  </p>
                  <button
                    type="button"
                    onClick={onOpenStudio}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-sm border border-line-strong bg-canvas px-4 text-xs font-semibold text-ink transition-colors hover:border-accent"
                  >
                    <span>{HOME_CONTENT.nav.secondaryAction}</span>
                    <ArrowUpRight size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 3: DARK EDITING-BAY WORKSTATION ANATOMY BAND (Interactive Safe-Zone & Aspect Demo) */}
        <section
          id="workspace"
          className="scroll-mt-20 border-b border-line bg-stage py-20 text-[#ecedef] sm:py-28"
        >
          <div className="mx-auto max-w-[1360px] px-4 sm:px-8">
            <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end" data-reveal="">
              <div className="max-w-2xl">
                <p className="font-mono text-xs text-[#67e0f2]">02 / WORKSTATION ANATOMY</p>
                <h2 className="mt-3 font-display text-3xl leading-[1.08] font-semibold tracking-[-0.03em] text-[#ecedef] sm:text-5xl">
                  {HOME_CONTENT.workstation.heading}
                </h2>
                <p className="mt-3 text-base leading-relaxed text-[#a1a5ab]">
                  {HOME_CONTENT.workstation.subcopy}
                </p>
              </div>

              {/* Interactive Safe-Zone & Aspect Controls */}
              <div className="flex flex-wrap items-center gap-2">
                <div
                  role="group"
                  aria-label="Preview safe zone overlay"
                  className="inline-flex rounded-sm border border-white/15 bg-[#151619] p-1"
                >
                  {(
                    [
                      { id: "off", label: "Safe: Off" },
                      { id: "tiktok", label: "TikTok" },
                      { id: "reels", label: "Reels" },
                      { id: "shorts", label: "Shorts" },
                    ] as Array<{ id: SafeZonePlatform; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={demoSafeZone === opt.id}
                      onClick={() => setDemoSafeZone(opt.id)}
                      className={`min-h-[36px] rounded-sm px-2.5 font-mono text-xs transition-colors ${
                        demoSafeZone === opt.id
                          ? "bg-[#22d3ee] font-semibold text-[#04141a]"
                          : "text-[#a1a5ab] hover:text-[#ecedef]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div
                  role="group"
                  aria-label="Preview aspect ratio"
                  className="inline-flex rounded-sm border border-white/15 bg-[#151619] p-1"
                >
                  <button
                    type="button"
                    aria-pressed={!demoHorizontal}
                    onClick={() => setDemoHorizontal(false)}
                    className={`min-h-[36px] rounded-sm px-2.5 font-mono text-xs ${
                      !demoHorizontal
                        ? "bg-[#1c1e22] font-semibold text-[#ecedef]"
                        : "text-[#a1a5ab] hover:text-[#ecedef]"
                    }`}
                  >
                    9:16
                  </button>
                  <button
                    type="button"
                    aria-pressed={demoHorizontal}
                    onClick={() => setDemoHorizontal(true)}
                    className={`min-h-[36px] rounded-sm px-2.5 font-mono text-xs ${
                      demoHorizontal
                        ? "bg-[#1c1e22] font-semibold text-[#ecedef]"
                        : "text-[#a1a5ab] hover:text-[#ecedef]"
                    }`}
                  >
                    16:9
                  </button>
                </div>
              </div>
            </div>

            {/* Authentic Workstation Frame (Riverside/Linear-inspired 3-zone NLE showcase) */}
            <div className="mt-10 overflow-hidden rounded-md border border-white/16 bg-[#151619]">
              {/* Top Workstation Header Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-2.5 font-mono text-xs">
                <div className="flex items-center gap-3">
                  <BrandMark size={16} />
                  <span className="font-sans font-semibold text-[#ecedef]">
                    Workspace / Body Science Episode 01
                  </span>
                </div>
                <div className="flex items-center gap-4 text-[#a1a5ab]">
                  <span>5 scenes · {formatTimecode(TOTAL_DURATION_MS)}</span>
                  <span className="text-[#34d399]">Sync 0ms · 30 FPS</span>
                </div>
              </div>

              {/* 3-Pane Workstation Body */}
              <div className="grid grid-cols-1 divide-y divide-white/10 lg:grid-cols-12 lg:divide-x lg:divide-y-0">
                {/* Left Scene Sequence Rail */}
                <div className="divide-y divide-white/10 lg:col-span-3">
                  <div className="px-4 py-2.5 font-mono text-[11px] text-[#a1a5ab]">
                    SCENE SEQUENCE (05)
                  </div>
                  {STARTER_SCENE_DOCUMENT.scenes.map((sc, i) => (
                    <div
                      key={sc.scene_id}
                      className={`px-4 py-3 ${
                        i === 0
                          ? "bg-[#1c1e22] shadow-[inset_2px_0_0_#22d3ee]"
                          : "bg-[#151619]"
                      }`}
                    >
                      <div className="flex items-center justify-between font-mono text-[11px]">
                        <span className={i === 0 ? "text-[#67e0f2]" : "text-[#8a9099]"}>
                          0{i + 1} · {sc.scene_id}
                        </span>
                        <span className="mb-tabular text-[#a1a5ab]">
                          {(sc.duration_ms / 1000).toFixed(1)}s
                        </span>
                      </div>
                      <p className="mt-1 truncate text-xs font-medium text-[#ecedef]">
                        {sc.overlay?.headline ?? sc.narration_segment}
                      </p>
                    </div>
                  ))}
                </div>

                {/* Center Monitor Stage with Live SafeZoneOverlay */}
                <div className="flex flex-col justify-between bg-[#0b0c0e] p-5 lg:col-span-6">
                  <div className="flex items-center justify-center py-2">
                    <div
                      className={`relative overflow-hidden rounded-sm border border-white/18 bg-[#101113] ${
                        demoHorizontal ? "aspect-video w-full max-w-[440px]" : "w-[220px]"
                      }`}
                    >
                      {demoHorizontal ? (
                        <div className="flex h-full flex-col justify-between p-5">
                          <div className="flex items-center justify-between font-mono text-[10px] text-[#a1a5ab]">
                            <span>16:9 WIDESCREEN</span>
                            <span>1920x1080</span>
                          </div>
                          <div>
                            <span className="inline-block rounded-sm bg-[#22d3ee] px-1.5 py-0.5 font-mono text-[9px] font-semibold text-[#04141a]">
                              BODY SCIENCE
                            </span>
                            <p className="mt-2 font-display text-lg font-semibold text-[#ecedef]">
                              Why Muscles Ache 2 Days Later
                            </p>
                          </div>
                          <div className="text-center text-xs font-medium text-[#ecedef]">
                            Why do{" "}
                            <span className="rounded-sm bg-[#22d3ee] px-1.5 py-0.5 font-semibold text-[#04141a]">
                              muscles
                            </span>{" "}
                            feel sore two days later?
                          </div>
                        </div>
                      ) : (
                        <StaticSceneCard variant="hook" />
                      )}
                      <SafeZoneOverlay platform={demoSafeZone} isHorizontal={demoHorizontal} />
                    </div>
                  </div>

                  {/* Proportional Multi-Scene Sequence Bar */}
                  <div className="mt-4 border-t border-white/10 pt-3">
                    <div className="flex items-center justify-between font-mono text-[10px] text-[#8a9099]">
                      <span>00:00.0</span>
                      <span>00:07.5</span>
                      <span>00:15.2</span>
                    </div>
                    <div className="relative mt-1.5 flex h-7 gap-1 rounded-sm border border-white/12 bg-[#151619] p-1">
                      <span
                        aria-hidden="true"
                        className="absolute top-0 bottom-0 left-[22%] w-0.5 bg-[#22d3ee]"
                      />
                      {STARTER_SCENE_DOCUMENT.scenes.map((sc, i) => (
                        <div
                          key={sc.scene_id}
                          style={{ flexGrow: sc.duration_ms, flexBasis: 0 }}
                          className={`flex items-center rounded-none px-1.5 font-mono text-[10px] ${
                            i === 0
                              ? "border border-[#22d3ee]/60 bg-[#22d3ee]/15 text-[#ecedef]"
                              : "bg-[#1c1e22] text-[#a1a5ab]"
                          }`}
                        >
                          0{i + 1}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Right Contextual Properties Summary */}
                <div className="flex flex-col justify-between p-5 lg:col-span-3">
                  <div className="space-y-4">
                    <div className="border-b border-white/10 pb-2.5 font-mono text-[11px] text-[#67e0f2]">
                      INSPECTOR · CAPTIONS &amp; SAFE ZONE
                    </div>
                    <div>
                      <div className="font-mono text-[11px] text-[#8a9099]">Active Overlay</div>
                      <div className="mt-1 text-sm font-semibold text-[#ecedef]">
                        {demoSafeZone === "off"
                          ? "Unmasked Frame"
                          : `${demoSafeZone.toUpperCase()} UI Margin Guide`}
                      </div>
                    </div>
                    <div>
                      <div className="font-mono text-[11px] text-[#8a9099]">Caption Offset</div>
                      <div className="mt-1 font-mono text-sm text-[#ecedef]">
                        safe_bottom_px: 300px
                      </div>
                    </div>
                    <div>
                      <div className="font-mono text-[11px] text-[#8a9099]">Audio Target</div>
                      <div className="mt-1 font-mono text-sm text-[#ecedef]">
                        -14.0 LUFS · -18 dB ducking
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={onOpenStudio}
                    className="mt-6 inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-sm bg-[#22d3ee] px-4 text-xs font-semibold text-[#04141a] transition-colors hover:bg-[#38dcf2]"
                  >
                    <span>{HOME_CONTENT.nav.secondaryAction}</span>
                    <ArrowRight size={14} weight="bold" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 4: ASYMMETRIC EDITORIAL CONTACT SHEET OF REMOCANVAS TEMPLATES */}
        <section id="templates" className="scroll-mt-20 border-b border-line py-20 sm:py-28">
          <div className="mx-auto grid max-w-[1360px] grid-cols-1 gap-12 px-4 sm:px-8 lg:grid-cols-12 lg:gap-10">
            <div className="lg:sticky lg:top-24 lg:col-span-4 lg:self-start" data-reveal="">
              <p className="font-mono text-xs text-accent-text">03 / SCENE TEMPLATES</p>
              <h2 className="mt-3 font-display text-3xl leading-[1.08] font-semibold tracking-[-0.03em] text-ink sm:text-4xl">
                {HOME_CONTENT.templates.heading}
              </h2>
              <p className="mt-4 text-sm leading-relaxed text-ink-secondary sm:text-base">
                {HOME_CONTENT.templates.subcopy}
              </p>
              <button
                type="button"
                onClick={onOpenStudio}
                className="mt-7 inline-flex min-h-[44px] items-center gap-2 rounded-sm border border-line-strong bg-surface px-4 text-sm font-semibold text-ink transition-colors hover:border-accent"
              >
                <span>{HOME_CONTENT.nav.secondaryAction}</span>
                <ArrowUpRight size={15} aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:col-span-8">
              {HOME_CONTENT.templates.specimens.map((spec, idx) => (
                <button
                  key={spec.id}
                  type="button"
                  onClick={onOpenStudio}
                  data-reveal=""
                  style={{ ["--i" as string]: idx }}
                  className={`group flex flex-col text-left ${idx % 2 === 1 ? "sm:mt-10" : ""}`}
                >
                  <div className="overflow-hidden rounded-sm border border-line transition-colors duration-200 group-hover:border-accent">
                    <StaticSceneCard
                      variant={spec.id}
                      aspectClass={idx % 2 === 0 ? "aspect-[9/12]" : "aspect-[9/13]"}
                    />
                  </div>
                  <div className="mt-3 flex items-baseline justify-between gap-2 border-b border-line pb-2">
                    <span className="font-display text-base font-semibold text-ink">
                      {spec.title}
                    </span>
                    <span className="mb-tabular font-mono text-xs text-ink-muted">
                      {spec.frame} · {spec.durationLabel}
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-ink-secondary">{spec.purpose}</p>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* SECTION 5: EDITORIAL WORD-BY-WORD TAGLINE REVEAL */}
        <section aria-label="Editorial statement" className="border-b border-line py-20 sm:py-28">
          <div className="mx-auto max-w-[1360px] px-4 sm:px-8">
            <p
              ref={taglineRef}
              className="max-w-[26ch] font-display text-3xl leading-[1.14] font-semibold tracking-[-0.03em] sm:text-5xl"
            >
              {TAGLINE_WORDS.map((word, idx) => (
                <React.Fragment key={`${word}-${idx}`}>
                  <span
                    className="transition-opacity duration-300"
                    style={{
                      opacity: idx < activeWordCount ? 1 : 0.28,
                    }}
                  >
                    {word}
                  </span>
                  {idx < TAGLINE_WORDS.length - 1 ? " " : ""}
                </React.Fragment>
              ))}
            </p>
          </div>
        </section>

        {/* SECTION 6: PRICING (Preserved Commercial Model, Architectural Table, Zero Decorative Icon Tiles) */}
        <section id="pricing" className="scroll-mt-20 border-b border-line py-20 sm:py-28">
          <div className="mx-auto max-w-[1360px] px-4 sm:px-8">
            <div
              className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end"
              data-reveal=""
            >
              <div className="max-w-2xl">
                <p className="font-mono text-xs text-accent-text">04 / COMMERCIAL PLANS</p>
                <h2 className="mt-3 font-display text-3xl leading-[1.08] font-semibold tracking-[-0.03em] text-ink sm:text-5xl">
                  {HOME_CONTENT.pricing.heading}
                </h2>
                <p className="mt-3 text-base leading-relaxed text-ink-secondary">
                  {HOME_CONTENT.pricing.subcopy}
                </p>
              </div>

              {/* 3-Way Billing & Model Switch */}
              <div
                role="radiogroup"
                aria-label="Billing cycle and pricing model"
                className="inline-flex flex-wrap items-center gap-1 self-start rounded-sm border border-line bg-surface p-1 lg:self-auto"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={pricingMode === "monthly"}
                  onClick={() => setPricingMode("monthly")}
                  className={`min-h-[40px] rounded-sm px-4 text-sm font-medium transition-colors ${
                    pricingMode === "monthly"
                      ? "mb-cta-primary"
                      : "text-ink-secondary hover:text-ink"
                  }`}
                >
                  Monthly
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={pricingMode === "yearly"}
                  onClick={() => setPricingMode("yearly")}
                  className={`inline-flex min-h-[40px] items-center gap-2 rounded-sm px-4 text-sm font-medium transition-colors ${
                    pricingMode === "yearly"
                      ? "mb-cta-primary"
                      : "text-ink-secondary hover:text-ink"
                  }`}
                >
                  <span>Yearly</span>
                  <span
                    className={`rounded-sm px-1.5 py-0.5 font-mono text-[11px] font-semibold ${
                      pricingMode === "yearly"
                        ? "bg-black/20 text-current"
                        : "bg-accent-soft text-accent-text"
                    }`}
                  >
                    -20%
                  </span>
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={pricingMode === "payg"}
                  onClick={() => setPricingMode("payg")}
                  className={`min-h-[40px] rounded-sm px-4 text-sm font-medium transition-colors ${
                    pricingMode === "payg"
                      ? "mb-cta-primary"
                      : "text-ink-secondary hover:text-ink"
                  }`}
                >
                  PAYG QRIS
                </button>
              </div>
            </div>

            {pricingMode !== "payg" ? (
              <div className="mt-12 grid grid-cols-1 gap-6 lg:grid-cols-3">
                {HOME_CONTENT.pricing.passPlans.map((plan, idx) => {
                  const isFeatured = Boolean(plan.featured);
                  const displayPrice =
                    pricingMode === "yearly" ? plan.yearlyPrice : plan.monthlyPrice;

                  return (
                    <div
                      key={plan.id}
                      className={`flex flex-col justify-between rounded-md p-6 sm:p-8 ${
                        isFeatured
                          ? "mb-featured-tier border border-[#22d3ee]/40 text-white"
                          : "border border-line bg-surface text-ink"
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`font-mono text-xs ${
                              isFeatured ? "text-[#a5f3fc]" : "text-ink-muted"
                            }`}
                          >
                            0{idx + 1} / PASS
                          </span>
                          {isFeatured && (
                            <span className="rounded-sm border border-white/30 bg-white/12 px-2 py-0.5 font-mono text-[11px] font-semibold text-white">
                              RECOMMENDED
                            </span>
                          )}
                        </div>

                        <h3
                          className={`mt-4 font-display text-2xl font-semibold ${
                            isFeatured ? "text-white" : "text-ink"
                          }`}
                        >
                          {plan.name}
                        </h3>
                        <p
                          className={`mt-1.5 min-h-[40px] text-sm ${
                            isFeatured ? "text-white/85" : "text-ink-secondary"
                          }`}
                        >
                          {plan.tagline}
                        </p>

                        <div className="mt-6 flex items-baseline gap-2">
                          <span
                            className={`mb-tabular font-display text-4xl font-semibold tracking-[-0.03em] sm:text-5xl ${
                              isFeatured ? "text-white" : "text-ink"
                            }`}
                          >
                            {displayPrice}
                          </span>
                          <span
                            className={`text-xs ${
                              isFeatured ? "text-white/80" : "text-ink-muted"
                            }`}
                          >
                            / month{pricingMode === "yearly" ? " (billed yearly)" : ""}
                          </span>
                        </div>

                        <div
                          className={`my-6 h-px w-full ${
                            isFeatured ? "bg-white/20" : "bg-line"
                          }`}
                        />

                        <ul className="space-y-3">
                          {plan.features.map((feat) => (
                            <li
                              key={feat.label}
                              className={`flex items-start gap-2.5 text-sm ${
                                feat.included
                                  ? isFeatured
                                    ? "text-white"
                                    : "text-ink-secondary"
                                  : isFeatured
                                    ? "text-white/50"
                                    : "text-ink-muted"
                              }`}
                            >
                              <span
                                className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-sm ${
                                  feat.included
                                    ? isFeatured
                                      ? "bg-white/20 text-white"
                                      : "bg-accent-soft text-accent-text"
                                    : "border border-current/25"
                                }`}
                              >
                                {feat.included ? (
                                  <Check size={11} weight="bold" aria-hidden="true" />
                                ) : (
                                  <X size={10} weight="bold" aria-hidden="true" />
                                )}
                              </span>
                              <span>{feat.label}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <button
                        type="button"
                        onClick={onOpenStudio}
                        className={`mt-8 flex min-h-[46px] w-full items-center justify-center rounded-sm px-5 text-sm font-semibold transition-colors ${
                          isFeatured
                            ? "bg-white text-[#083344] hover:bg-white/90"
                            : "border border-line-strong bg-canvas text-ink hover:border-accent"
                        }`}
                      >
                        {plan.ctaLabel}
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="mt-12 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
                {HOME_CONTENT.pricing.creditPacks.map((pack, idx) => {
                  const isFeatured = Boolean(pack.featured);
                  return (
                    <div
                      key={pack.id}
                      className={`flex flex-col justify-between rounded-md p-6 ${
                        isFeatured
                          ? "mb-featured-tier border border-[#22d3ee]/40 text-white"
                          : "border border-line bg-surface text-ink"
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 font-mono text-xs">
                          <span className={isFeatured ? "text-[#a5f3fc]" : "text-ink-muted"}>
                            PACK 0{idx + 1}
                          </span>
                          {isFeatured && (
                            <span className="rounded-sm border border-white/30 bg-white/12 px-2 py-0.5 text-[10px] font-semibold text-white">
                              POPULAR
                            </span>
                          )}
                        </div>

                        <h3
                          className={`mt-3 font-display text-xl font-semibold ${
                            isFeatured ? "text-white" : "text-ink"
                          }`}
                        >
                          {pack.name}
                        </h3>
                        <p
                          className={`mt-1 min-h-[36px] text-xs leading-relaxed ${
                            isFeatured ? "text-white/85" : "text-ink-secondary"
                          }`}
                        >
                          {pack.tagline}
                        </p>

                        <div className="mt-5 flex items-baseline gap-2">
                          <span
                            className={`mb-tabular font-display text-3xl font-semibold tracking-[-0.03em] ${
                              isFeatured ? "text-white" : "text-ink"
                            }`}
                          >
                            {pack.priceIdr}
                          </span>
                          <span
                            className={`font-mono text-xs ${
                              isFeatured ? "text-[#a5f3fc]" : "text-accent-text"
                            }`}
                          >
                            {pack.credits}
                          </span>
                        </div>
                        <p
                          className={`mt-1 font-mono text-[11px] ${
                            isFeatured ? "text-white/80" : "text-ink-muted"
                          }`}
                        >
                          {pack.videoEstimate}
                        </p>

                        <div
                          className={`my-5 h-px w-full ${
                            isFeatured ? "bg-white/20" : "bg-line"
                          }`}
                        />

                        <ul className="space-y-2.5">
                          {pack.features.map((feat) => (
                            <li
                              key={feat.label}
                              className={`flex items-start gap-2 text-xs ${
                                isFeatured ? "text-white" : "text-ink-secondary"
                              }`}
                            >
                              <Check
                                size={13}
                                weight="bold"
                                aria-hidden="true"
                                className={`mt-0.5 shrink-0 ${
                                  isFeatured ? "text-[#a5f3fc]" : "text-accent-text"
                                }`}
                              />
                              <span>{feat.label}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <button
                        type="button"
                        onClick={onOpenStudio}
                        className={`mt-7 flex min-h-[44px] w-full items-center justify-center rounded-sm px-4 text-xs font-semibold transition-colors ${
                          isFeatured
                            ? "bg-white text-[#083344] hover:bg-white/90"
                            : "border border-line-strong bg-canvas text-ink hover:border-accent"
                        }`}
                      >
                        Select {pack.name}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Commercial Guarantees Hairline Strip */}
            <div className="mt-10 grid grid-cols-1 divide-y divide-line border border-line bg-surface sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
              {HOME_CONTENT.pricing.trustRow.map((item) => (
                <div key={item} className="flex items-center gap-2.5 px-4 py-3.5 text-xs text-ink-secondary">
                  <Check size={14} weight="bold" aria-hidden="true" className="shrink-0 text-accent-text" />
                  <span>{item}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* SECTION 7: 2-COLUMN HAIRLINE FAQ (Descript / Runway-inspired Sticky Heading + Flush Rows) */}
        <section id="faq" className="scroll-mt-20 border-b border-line py-20 sm:py-28">
          <div className="mx-auto grid max-w-[1360px] grid-cols-1 gap-10 px-4 sm:px-8 lg:grid-cols-12">
            <div className="lg:sticky lg:top-24 lg:col-span-4 lg:self-start">
              <p className="font-mono text-xs text-accent-text">05 / FAQ</p>
              <h2 className="mt-3 font-display text-3xl leading-[1.1] font-semibold tracking-[-0.03em] text-ink">
                {HOME_CONTENT.faq.heading}
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
                {HOME_CONTENT.faq.subcopy}
              </p>
            </div>

            <div className="divide-y divide-line border-y border-line lg:col-span-8">
              {HOME_CONTENT.faq.items.map((item, idx) => {
                const isOpen = openFaqId === item.id;
                return (
                  <div key={item.id}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaqId(isOpen ? "" : item.id)}
                      className="flex min-h-[60px] w-full items-center justify-between gap-4 py-4 text-left"
                    >
                      <span className="flex items-baseline gap-3">
                        <span className="font-mono text-xs text-ink-muted">0{idx + 1}</span>
                        <span className="text-base font-semibold text-ink">{item.question}</span>
                      </span>
                      <CaretDown
                        size={17}
                        aria-hidden="true"
                        className={`shrink-0 text-ink-secondary transition-transform duration-200 ${
                          isOpen ? "rotate-180" : ""
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <p className="pb-5 pl-7 text-sm leading-relaxed text-ink-secondary sm:pr-8">
                        {item.answer}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* SECTION 8: FULL-WIDTH CLOSING BAND */}
        <section className="py-20 sm:py-28">
          <div className="mx-auto flex max-w-[1360px] flex-col items-start justify-between gap-8 px-4 sm:px-8 lg:flex-row lg:items-end">
            <div>
              <p className="font-mono text-xs text-accent-text">READY IN BROWSER OR LOCAL DOCKER</p>
              <h2 className="mt-3 font-display text-4xl leading-[1.02] font-semibold tracking-[-0.04em] text-ink sm:text-6xl">
                {HOME_CONTENT.closing.heading}
              </h2>
              <p className="mt-4 max-w-[52ch] text-base leading-relaxed text-ink-secondary">
                {HOME_CONTENT.closing.subcopy}
              </p>
            </div>

            <button
              type="button"
              onClick={onOpenStudio}
              className="mb-cta-primary inline-flex min-h-[48px] shrink-0 items-center gap-2 px-7 text-sm"
            >
              <span>{HOME_CONTENT.closing.cta}</span>
              <ArrowRight size={15} weight="bold" aria-hidden="true" />
            </button>
          </div>
        </section>
      </main>

      {/* STRUCTURED FOOTER */}
      <footer className="border-t border-line bg-surface px-4 py-12 sm:px-8">
        <div className="mx-auto grid max-w-[1360px] grid-cols-1 gap-8 sm:grid-cols-12">
          <div className="sm:col-span-6">
            <div className="flex items-center gap-2.5">
              <BrandMark size={18} />
              <span className="font-display text-sm font-semibold tracking-[0.06em] text-ink">
                MOTIVEBOX
              </span>
            </div>
            <p className="mt-3 max-w-[38ch] text-xs leading-relaxed text-ink-secondary">
              Local-first, cloud-ready animated video workstation powered by Rust, PostgreSQL,
              declarative Remotion compositions, and -14 LUFS FFmpeg mastering.
            </p>
          </div>

          <div className="sm:col-span-3">
            <p className="font-mono text-[11px] text-ink-muted">SECTIONS</p>
            <ul className="mt-3 space-y-2 text-xs">
              {HOME_CONTENT.nav.links.map((link) => (
                <li key={link.href}>
                  <a
                    href={link.href}
                    onClick={(e) => {
                      e.preventDefault();
                      scrollToSection(link.href);
                    }}
                    className="text-ink-secondary hover:text-ink"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div className="sm:col-span-3">
            <p className="font-mono text-[11px] text-ink-muted">PRODUCT &amp; LEGAL</p>
            <ul className="mt-3 space-y-2 text-xs">
              <li>
                <button
                  type="button"
                  onClick={onOpenStudio}
                  className="font-semibold text-accent-text hover:underline"
                >
                  {HOME_CONTENT.nav.secondaryAction}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => setLegalDialog("privacy")}
                  className="text-ink-secondary hover:text-ink"
                >
                  Privacy Policy
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => setLegalDialog("terms")}
                  className="text-ink-secondary hover:text-ink"
                >
                  Terms of Service
                </button>
              </li>
            </ul>
          </div>
        </div>

        <div className="mx-auto mt-10 flex max-w-[1360px] flex-wrap items-center justify-between gap-3 border-t border-line pt-6 font-mono text-[11px] text-ink-muted">
          <span>{HOME_CONTENT.footer.copyright}</span>
          <span>SCENE_DOCUMENT_V1 · EBU R128 -14.0 LUFS</span>
        </div>
      </footer>

      <Dialog.Root open={legalDialog !== null} onOpenChange={(o) => !o && setLegalDialog(null)}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/70" />
          <Dialog.Content
            className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-md border border-line-strong bg-surface p-6 text-ink"
            style={{ boxShadow: "var(--mb-modal-shadow)" }}
          >
            <div className="flex items-center justify-between">
              <Dialog.Title className="font-display text-lg font-semibold text-ink">
                {legalDialog === "privacy" ? "Privacy Policy" : "Terms of Service"}
              </Dialog.Title>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Close dialog"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-sm text-ink-secondary hover:bg-elevated hover:text-ink"
                >
                  <X size={18} aria-hidden="true" />
                </button>
              </Dialog.Close>
            </div>
            <Dialog.Description className="mt-4 text-sm leading-relaxed text-ink-secondary">
              {legalDialog === "privacy"
                ? HOME_CONTENT.footer.privacyBody
                : HOME_CONTENT.footer.termsBody}
            </Dialog.Description>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
};
