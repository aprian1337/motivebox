import React, { useEffect, useMemo, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Player, type PlayerRef } from "@remotion/player";
import {
  ArrowsLeftRight,
  CaretDown,
  CaretLeft,
  CaretRight,
  Check,
  List,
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
import type { CaptionStyle, SceneDocumentV1 } from "@motivebox/contracts";
import { BrandMark } from "../components/BrandMark.js";
import { HOME_CONTENT } from "../content/homeContent.js";
import { DEFAULT_BGM_ASSET_URLS } from "../lib/audioCatalog.js";
import { STARTER_SCENE_DOCUMENT } from "../lib/sampleProject.js";
import { scrollToTarget, startScroll, watchReveals } from "../lib/scrollEngine.js";

interface HomePageProps {
  theme: "dark" | "light";
  onToggleTheme: () => void;
  onOpenStudio: (initialPrompt?: string) => void;
}

type ThemePresetKey = "dark" | "daylight" | "navy";

const THEME_PRESETS: Record<
  ThemePresetKey,
  { label: string; surface_color: string; brand_accent: string; text_primary: string }
> = {
  dark: {
    label: "Cinema Dark",
    surface_color: "#0C0E12",
    brand_accent: "#38BDF8",
    text_primary: "#FFFFFF",
  },
  daylight: {
    label: "Daylight",
    surface_color: "#F5F6F8",
    brand_accent: "#0284C7",
    text_primary: "#0B0B0F",
  },
  navy: {
    label: "Deep Navy",
    surface_color: "#0B1626",
    brand_accent: "#38BDF8",
    text_primary: "#F8FAFC",
  },
};

const CAPTION_STYLES: Array<{ id: CaptionStyle; label: string }> = [
  { id: "word_highlight_pill", label: "Word Highlight" },
  { id: "clean_subtitle_bar", label: "Clean Subtitle" },
  { id: "kinetic_pop", label: "Kinetic Pop" },
];

const TOTAL_FRAMES = calculateDurationInFrames(STARTER_SCENE_DOCUMENT);
const FPS = STARTER_SCENE_DOCUMENT.canvas.fps;
const TOTAL_SECONDS = STARTER_SCENE_DOCUMENT.scenes.reduce((sum, s) => sum + s.duration_ms / 1000, 0);

function formatSec(sec: number): string {
  const m = String(Math.floor(sec / 60)).padStart(2, "0");
  const s = (sec % 60).toFixed(1).padStart(4, "0");
  return `${m}:${s}`;
}

export const HomePage: React.FC<HomePageProps> = ({
  theme,
  onToggleTheme,
  onOpenStudio,
}) => {
  const pageRef = useRef<HTMLDivElement | null>(null);
  const mainPlayerRef = useRef<PlayerRef | null>(null);
  const taglineRef = useRef<HTMLDivElement | null>(null);
  const carouselRef = useRef<HTMLDivElement | null>(null);

  const [topicInput, setTopicInput] = useState("");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Hero Cinema Reel state
  const [activeSceneIdx, setActiveSceneIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [presetKey, setPresetKey] = useState<ThemePresetKey>("dark");
  const [captionStyle, setCaptionStyle] = useState<CaptionStyle>("word_highlight_pill");

  // Interactive Split Comparison Slider (0..100%)
  const [splitPct, setSplitPct] = useState(52);

  // CapCut-style 01-04 Interactive Capability Accordion
  const [activeCapabilityId, setActiveCapabilityId] = useState<
    "identity" | "captions" | "coeditor" | "export"
  >("identity");

  // Pricing & FAQ & Legal dialogs
  const [selectedPackId, setSelectedPackId] = useState(HOME_CONTENT.pricing.payg.packs[1].id);
  const [selectedTierId, setSelectedTierId] = useState(HOME_CONTENT.pricing.pass.tiers[1].id);
  const [openFaqId, setOpenFaqId] = useState<string>(HOME_CONTENT.faq.items[0].id);
  const [legalDialog, setLegalDialog] = useState<"privacy" | "terms" | null>(null);

  // Word-by-word scroll tagline reveal
  const taglineWords = useMemo(() => HOME_CONTENT.taglineReveal.split(" "), []);
  const [revealedWordCount, setRevealedWordCount] = useState<number>(taglineWords.length);

  useEffect(() => {
    const stopScroll = startScroll();
    const stopReveals = watchReveals(pageRef.current ?? document);
    return () => {
      stopReveals();
      stopScroll();
    };
  }, []);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setRevealedWordCount(taglineWords.length);
      return;
    }

    let rafId = 0;
    const updateReveal = () => {
      const el = taglineRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight;
      const start = vh * 0.85;
      const end = vh * 0.25;
      const progress = Math.min(1, Math.max(0, (start - rect.top) / Math.max(1, start - end)));
      const nextCount = Math.max(1, Math.round(progress * taglineWords.length));
      setRevealedWordCount((prev) => (prev === nextCount ? prev : nextCount));
    };

    const onScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        updateReveal();
      });
    };

    updateReveal();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [taglineWords.length]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileMenuOpen]);

  const liveDocument: SceneDocumentV1 = useMemo(() => {
    const preset = THEME_PRESETS[presetKey];
    return {
      ...STARTER_SCENE_DOCUMENT,
      style_tokens: {
        ...STARTER_SCENE_DOCUMENT.style_tokens,
        surface_color: preset.surface_color,
        brand_accent: preset.brand_accent,
        text_primary: preset.text_primary,
      },
      captions: {
        ...STARTER_SCENE_DOCUMENT.captions,
        style: captionStyle,
      },
    };
  }, [presetKey, captionStyle]);

  const handleSelectScene = (idx: number) => {
    setActiveSceneIdx(idx);
    const scene = HOME_CONTENT.scenes[idx];
    if (scene && mainPlayerRef.current) {
      mainPlayerRef.current.seekTo(scene.seekFrame);
    }
  };

  const handleTogglePlay = () => {
    const player = mainPlayerRef.current;
    if (!player) return;
    if (isPlaying) {
      player.pause();
      setIsPlaying(false);
    } else {
      player.play();
      setIsPlaying(true);
    }
  };

  const handleHeroSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onOpenStudio(topicInput.trim() || undefined);
  };

  const scrollCarousel = (dir: -1 | 1) => {
    if (!carouselRef.current) return;
    carouselRef.current.scrollBy({ left: dir * 320, behavior: "smooth" });
  };

  const activeScene = HOME_CONTENT.scenes[activeSceneIdx] ?? HOME_CONTENT.scenes[0];
  const selectedPack =
    HOME_CONTENT.pricing.payg.packs.find((p) => p.id === selectedPackId) ??
    HOME_CONTENT.pricing.payg.packs[0];
  const selectedTier =
    HOME_CONTENT.pricing.pass.tiers.find((t) => t.id === selectedTierId) ??
    HOME_CONTENT.pricing.pass.tiers[0];

  return (
    <div ref={pageRef} className="min-h-screen bg-canvas text-ink">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[60] focus:rounded-full focus:bg-cta focus:px-4 focus:py-2 focus:text-cta-ink"
      >
        Skip to main content
      </a>

      {/* Floating 3-Zone Header (OpusClip / Kling Studio style) */}
      <header className="fixed inset-x-0 top-4 z-50 px-4">
        <div
          className="mx-auto flex h-14 max-w-5xl items-center justify-between rounded-full border border-line px-4 sm:px-5"
          style={{
            backgroundColor: "var(--mb-nav-glass)",
            backdropFilter: "blur(16px)",
            WebkitBackdropFilter: "blur(16px)",
          }}
        >
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              scrollToTarget(0);
            }}
            className="inline-flex min-h-[44px] items-center gap-2 text-ink no-underline"
          >
            <BrandMark size={22} />
            <span className="title-3 font-semibold tracking-[-0.02em] text-ink">
              {HOME_CONTENT.nav.brand}
            </span>
          </a>

          <nav aria-label="Primary navigation" className="hidden items-center gap-7 md:flex">
            {HOME_CONTENT.nav.links.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={(e) => {
                  e.preventDefault();
                  scrollToTarget(link.href);
                }}
                className="title-4 text-ink-secondary transition-colors duration-300 hover:text-ink"
              >
                {link.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-line bg-surface text-ink-secondary transition-colors duration-300 hover:border-line-strong hover:text-ink md:h-9 md:w-9"
            >
              {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
            </button>

            <button
              type="button"
              onClick={() => onOpenStudio()}
              className="button-sm hidden h-9 items-center rounded-full bg-cta px-4 text-cta-ink transition-opacity duration-300 hover:opacity-90 active:scale-[0.98] md:inline-flex"
            >
              {HOME_CONTENT.nav.cta}
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={mobileMenuOpen}
              className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-line bg-surface text-ink md:hidden"
            >
              {mobileMenuOpen ? <X size={19} /> : <List size={19} />}
            </button>
          </div>
        </div>
      </header>

      {/* Full-Height Mobile Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 flex flex-col justify-between px-6 pt-24 pb-8 md:hidden"
          style={{
            backgroundColor: "var(--mb-nav-glass)",
            backdropFilter: "blur(20px)",
            WebkitBackdropFilter: "blur(20px)",
          }}
        >
          <nav aria-label="Mobile navigation" className="flex flex-col gap-3">
            {HOME_CONTENT.nav.links.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={(e) => {
                  e.preventDefault();
                  setMobileMenuOpen(false);
                  scrollToTarget(link.href);
                }}
                className="heading-4 flex min-h-[48px] items-center text-ink"
              >
                {link.label}
              </a>
            ))}
          </nav>

          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              onOpenStudio();
            }}
            className="button-md flex min-h-[48px] w-full items-center justify-center rounded-full bg-cta px-6 text-cta-ink"
          >
            {HOME_CONTENT.hero.primaryCta}
          </button>
        </div>
      )}

      <main id="main-content">
        {/* HERO SECTION (OpusClip / Kling Cinema Atmosphere + Pill Launch Bar + Staggered Multi-Card Reel) */}
        <section id="top" className="relative overflow-hidden px-4 pt-32 pb-20 sm:px-6 sm:pt-40 sm:pb-28">
          <div
            aria-hidden="true"
            className="mb-cinema-spotlight pointer-events-none absolute inset-x-0 top-0 h-[760px]"
          />

          <div className="relative mx-auto flex max-w-7xl flex-col items-center text-center">
            <h1 className="heading-1 mb-hero-gradient max-w-[700px]">
              {HOME_CONTENT.hero.headlineLine1}
              <br />
              {HOME_CONTENT.hero.headlineLine2}
            </h1>

            <p className="body-3 mt-6 max-w-[620px] text-ink-secondary">
              {HOME_CONTENT.hero.subheadline}
            </p>

            {/* OpusClip-style Interactive Pill Launch Bar */}
            <form
              onSubmit={handleHeroSubmit}
              className="mt-8 flex w-full max-w-2xl flex-col gap-2 rounded-3xl border border-line-strong bg-surface p-2 sm:flex-row sm:items-center sm:rounded-full"
              style={{ boxShadow: "var(--mb-shadow-md)" }}
            >
              <label htmlFor="hero-story-input" className="sr-only">
                Story idea or script
              </label>
              <input
                id="hero-story-input"
                type="text"
                value={topicInput}
                onChange={(e) => setTopicInput(e.target.value)}
                placeholder={HOME_CONTENT.hero.inputPlaceholder}
                className="body-6 min-h-[44px] flex-1 bg-transparent px-4 text-ink placeholder:text-ink-muted focus:outline-none"
              />
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  className="button-sm inline-flex min-h-[44px] flex-1 shrink-0 items-center justify-center rounded-full bg-cta px-6 text-cta-ink transition-opacity duration-300 hover:opacity-90 active:scale-[0.98] sm:flex-initial"
                >
                  {HOME_CONTENT.hero.primaryCta}
                </button>
                <button
                  type="button"
                  onClick={() => onOpenStudio()}
                  className="button-sm hidden min-h-[44px] shrink-0 items-center justify-center rounded-full border border-line-strong bg-elevated px-4 text-ink transition-colors duration-300 hover:border-accent sm:inline-flex"
                >
                  {HOME_CONTENT.hero.secondaryCta}
                </button>
              </div>
            </form>

            {/* Quick Story Presets */}
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              {HOME_CONTENT.hero.presets.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setTopicInput(preset.prompt)}
                  className="caption-4 min-h-[34px] rounded-full border border-line bg-surface px-3.5 py-1 text-ink-secondary transition-colors duration-300 hover:border-line-strong hover:text-ink"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <p className="caption-4 mt-4 text-ink-muted">{HOME_CONTENT.hero.proofLine}</p>

            {/* STAGGERED MULTI-FRAME CINEMA STAGE + LIVE FILMSTRIP SCRUBBER (#showcase) */}
            <div
              id="showcase"
              className="mt-14 w-full scroll-mt-24 rounded-3xl border border-line-strong bg-surface p-3 sm:p-5"
              style={{ boxShadow: "var(--mb-shadow-md)" }}
            >
              {/* Stage Top Controls */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4 text-left">
                <div className="flex items-center gap-3">
                  <span className="h-2.5 w-2.5 rounded-full bg-accent" />
                  <span className="title-4 text-ink">Live Episode Preview</span>
                  <span className="caption-4 hidden font-mono text-ink-muted sm:inline">
                    1080x1920 · 30 fps · -14 LUFS
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {(Object.keys(THEME_PRESETS) as ThemePresetKey[]).map((key) => {
                    const active = key === presetKey;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setPresetKey(key)}
                        className={`caption-4 min-h-[32px] rounded-full px-3 transition-colors duration-300 ${
                          active
                            ? "bg-cta text-cta-ink"
                            : "border border-line bg-elevated text-ink-secondary hover:text-ink"
                        }`}
                      >
                        {THEME_PRESETS[key].label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 3-Card Staggered Vertical Reel (OpusClip signature hero depth) */}
              <div className="relative mt-6 flex flex-col items-center justify-center gap-6 py-4 lg:flex-row lg:items-center lg:gap-8">
                {/* Left Flanking Scene Card (desktop) */}
                <button
                  type="button"
                  onClick={() => handleSelectScene(1)}
                  className="group hidden w-[205px] shrink-0 -rotate-2 flex-col overflow-hidden rounded-2xl border border-line bg-inset p-2 text-left opacity-75 transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] hover:rotate-0 hover:border-line-strong hover:opacity-100 lg:flex"
                >
                  <div className="overflow-hidden rounded-xl border border-line bg-black">
                    <Player
                      component={MotiveboxComposition}
                      inputProps={{
                        document: liveDocument,
                        assetUrls: DEFAULT_BGM_ASSET_URLS,
                      }}
                      initialFrame={125}
                      durationInFrames={TOTAL_FRAMES}
                      compositionWidth={liveDocument.canvas.width}
                      compositionHeight={liveDocument.canvas.height}
                      fps={FPS}
                      controls={false}
                      style={{ width: "100%", aspectRatio: "9 / 16", display: "block", pointerEvents: "none" }}
                    />
                  </div>
                  <div className="mt-2 flex items-center justify-between px-1">
                    <span className="caption-4 text-ink">02 Split Compare</span>
                    <span className="caption-5 font-mono text-ink-muted">2.5s</span>
                  </div>
                </button>

                {/* Center Primary Interactive 9:16 Monitor */}
                <div className="flex w-full max-w-[290px] shrink-0 flex-col items-center">
                  <div className="w-full overflow-hidden rounded-2xl border-2 border-accent bg-black p-1.5">
                    <div className="overflow-hidden rounded-xl bg-black">
                      <Player
                        ref={mainPlayerRef}
                        component={MotiveboxComposition}
                        inputProps={{
                          document: liveDocument,
                          assetUrls: DEFAULT_BGM_ASSET_URLS,
                        }}
                        initialFrame={24}
                        durationInFrames={TOTAL_FRAMES}
                        compositionWidth={liveDocument.canvas.width}
                        compositionHeight={liveDocument.canvas.height}
                        fps={FPS}
                        loop
                        controls={false}
                        style={{ width: "100%", aspectRatio: "9 / 16", display: "block" }}
                      />
                    </div>
                  </div>

                  {/* Quick Caption Style Switcher directly below center frame */}
                  <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
                    {CAPTION_STYLES.map((item) => {
                      const active = item.id === captionStyle;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setCaptionStyle(item.id)}
                          className={`caption-4 min-h-[30px] rounded-full px-3 transition-colors duration-300 ${
                            active
                              ? "bg-accent-soft text-accent border border-accent"
                              : "border border-line bg-elevated text-ink-secondary hover:text-ink"
                          }`}
                        >
                          {item.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Right Flanking Scene Card (desktop) */}
                <button
                  type="button"
                  onClick={() => handleSelectScene(3)}
                  className="group hidden w-[205px] shrink-0 rotate-2 flex-col overflow-hidden rounded-2xl border border-line bg-inset p-2 text-left opacity-75 transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] hover:rotate-0 hover:border-line-strong hover:opacity-100 lg:flex"
                >
                  <div className="overflow-hidden rounded-xl border border-line bg-black">
                    <Player
                      component={MotiveboxComposition}
                      inputProps={{
                        document: liveDocument,
                        assetUrls: DEFAULT_BGM_ASSET_URLS,
                      }}
                      initialFrame={295}
                      durationInFrames={TOTAL_FRAMES}
                      compositionWidth={liveDocument.canvas.width}
                      compositionHeight={liveDocument.canvas.height}
                      fps={FPS}
                      controls={false}
                      style={{ width: "100%", aspectRatio: "9 / 16", display: "block", pointerEvents: "none" }}
                    />
                  </div>
                  <div className="mt-2 flex items-center justify-between px-1">
                    <span className="caption-4 text-ink">04 Kinetic Stat</span>
                    <span className="caption-5 font-mono text-ink-muted">3.3s</span>
                  </div>
                </button>
              </div>

              {/* Real Interactive Filmstrip Timeline Scrubber Bar */}
              <div className="mt-4 rounded-2xl border border-line bg-inset p-3 text-left">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={handleTogglePlay}
                      className="button-sm inline-flex min-h-[36px] items-center gap-2 rounded-full bg-cta px-4 text-cta-ink transition-opacity hover:opacity-90"
                    >
                      {isPlaying ? <Pause size={14} weight="fill" /> : <Play size={14} weight="fill" />}
                      <span>{isPlaying ? "Pause" : "Play Preview"}</span>
                    </button>
                    <span className="caption-4 mb-tabular font-mono text-ink-secondary">
                      {activeScene.index} · {activeScene.template}
                    </span>
                  </div>

                  <span className="caption-4 mb-tabular font-mono text-ink-muted">
                    {formatSec(activeScene.seekFrame / FPS)} / {formatSec(TOTAL_SECONDS)}
                  </span>
                </div>

                <div className="grid grid-cols-5 gap-1.5">
                  {HOME_CONTENT.scenes.map((scene, idx) => {
                    const active = idx === activeSceneIdx;
                    return (
                      <button
                        key={scene.id}
                        type="button"
                        onClick={() => handleSelectScene(idx)}
                        className={`flex min-h-[44px] flex-col justify-center rounded-lg border px-2.5 py-1.5 text-left transition-colors duration-300 ${
                          active
                            ? "border-accent bg-accent-soft text-ink"
                            : "border-line bg-surface text-ink-secondary hover:border-line-strong hover:text-ink"
                        }`}
                      >
                        <span className="caption-3 font-mono text-accent">{scene.index}</span>
                        <span className="caption-4 truncate text-ink">{scene.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* WORD-BY-WORD SCROLL TAGLINE REVEAL */}
        <section className="px-4 py-24 sm:px-6 sm:py-32">
          <div ref={taglineRef} className="mx-auto max-w-[740px] text-center">
            <p className="heading-2">
              {taglineWords.map((word, idx) => {
                const active = idx < revealedWordCount;
                return (
                  <span
                    key={`${word}-${idx}`}
                    className="inline-block transition-opacity duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                    style={{ opacity: active ? 1 : 0.25, marginRight: "0.26em" }}
                  >
                    {word}
                  </span>
                );
              })}
            </p>
          </div>
        </section>

        {/* INTERACTIVE SPLIT COMPARISON SLIDER (OpusClip / CapCut Signature Widget) */}
        <section className="px-4 py-16 sm:px-6 sm:py-24">
          <div className="mx-auto max-w-7xl">
            <div className="mx-auto max-w-[640px] text-center" data-reveal="">
              <h2 className="heading-3 text-ink">{HOME_CONTENT.splitCompare.heading}</h2>
              <p className="body-3 mt-4 text-ink-secondary">
                {HOME_CONTENT.splitCompare.subheading}
              </p>
            </div>

            <div
              data-reveal=""
              className="mx-auto mt-10 max-w-4xl rounded-3xl border border-line-strong bg-surface p-4 sm:p-6"
            >
              <div className="relative h-[420px] overflow-hidden rounded-2xl border border-line bg-inset sm:h-[460px]">
                {/* Right Layer: Animated Scene Output */}
                <div className="absolute inset-0 flex items-center justify-center bg-[#080A0F]">
                  <div className="w-[220px] overflow-hidden rounded-xl border border-white/15 sm:w-[240px]">
                    <Player
                      component={MotiveboxComposition}
                      inputProps={{
                        document: liveDocument,
                        assetUrls: DEFAULT_BGM_ASSET_URLS,
                      }}
                      initialFrame={24}
                      durationInFrames={TOTAL_FRAMES}
                      compositionWidth={liveDocument.canvas.width}
                      compositionHeight={liveDocument.canvas.height}
                      fps={FPS}
                      controls={false}
                      style={{ width: "100%", aspectRatio: "9 / 16", display: "block", pointerEvents: "none" }}
                    />
                  </div>
                  <span className="caption-3 absolute top-4 right-4 rounded-full bg-black/70 px-3 py-1 text-white">
                    {HOME_CONTENT.splitCompare.rightLabel}
                  </span>
                </div>

                {/* Left Clipped Layer: Structured Script & Timing */}
                <div
                  className="absolute inset-0 flex flex-col justify-center bg-surface px-6 py-8 sm:px-10"
                  style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
                >
                  <span className="caption-3 absolute top-4 left-4 rounded-full border border-line bg-elevated px-3 py-1 text-ink">
                    {HOME_CONTENT.splitCompare.leftLabel}
                  </span>
                  <div className="max-w-md space-y-3 text-left font-mono text-xs sm:text-sm">
                    <div className="text-accent">SCENE 01 · HOOK TITLE CARD (3.5s)</div>
                    <div className="rounded-xl border border-line bg-elevated p-4 text-ink">
                      <div className="text-ink-muted">Headline:</div>
                      <div className="mt-1 font-sans text-base font-semibold text-ink">
                        Why Do Muscles Ache 2 Days Later?
                      </div>
                      <div className="mt-3 text-ink-muted">MotionCanvas Elements:</div>
                      <div className="mt-1 text-accent">
                        progress_ring (72%, spin) · bezier_wave (draw_stroke)
                      </div>
                      <div className="mt-3 text-ink-muted">Captions:</div>
                      <div className="mt-1 text-ink">
                        word_highlight_pill · safe_bottom: 300px
                      </div>
                    </div>
                  </div>
                </div>

                {/* Vertical Divider Handle */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-accent"
                  style={{ left: `${splitPct}%` }}
                >
                  <div className="absolute top-1/2 left-1/2 flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-accent bg-canvas text-accent">
                    <ArrowsLeftRight size={18} weight="bold" />
                  </div>
                </div>

                {/* Accessible Interactive Range Overlay */}
                <input
                  type="range"
                  min={12}
                  max={88}
                  value={splitPct}
                  onChange={(e) => setSplitPct(Number(e.target.value))}
                  aria-label="Compare structured script with animated frame"
                  className="absolute inset-0 z-20 h-full w-full cursor-ew-resize opacity-0"
                />
              </div>
            </div>
          </div>
        </section>

        {/* CAPCUT-STYLE 01-04 INTERACTIVE CAPABILITY ACCORDION + LIVE STAGE (#capabilities) */}
        <section id="capabilities" className="scroll-mt-24 px-4 py-20 sm:px-6 sm:py-28">
          <div className="mx-auto max-w-7xl">
            <div className="max-w-[640px]" data-reveal="">
              <h2 className="heading-3 text-ink">{HOME_CONTENT.capabilities.heading}</h2>
              <p className="body-3 mt-4 text-ink-secondary">
                {HOME_CONTENT.capabilities.subheading}
              </p>
            </div>

            <div className="mt-12 grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
              {/* Left: 01-04 Numbered Accordion */}
              <div className="flex flex-col gap-3 lg:col-span-5">
                {HOME_CONTENT.capabilities.items.map((item) => {
                  const active = item.id === activeCapabilityId;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveCapabilityId(item.id)}
                      className={`w-full rounded-2xl border p-5 text-left transition-colors duration-300 ${
                        active
                          ? "border-accent bg-surface"
                          : "border-line bg-transparent hover:border-line-strong hover:bg-surface/60"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className={`caption-3 font-mono ${
                            active ? "text-accent" : "text-ink-muted"
                          }`}
                        >
                          {item.number}
                        </span>
                        <span className="title-2 text-ink">{item.title}</span>
                      </div>
                      <p className="body-6 mt-2 text-ink-secondary">{item.summary}</p>
                      {active && (
                        <p className="caption-4 mt-3 border-t border-line pt-3 text-ink-muted">
                          {item.detail}
                        </p>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Right: Live Capability Preview Panel */}
              <div className="rounded-3xl border border-line-strong bg-surface p-6 sm:p-8 lg:col-span-7">
                {activeCapabilityId === "identity" && (
                  <div className="space-y-5">
                    <div className="flex items-center justify-between border-b border-line pb-4">
                      <div>
                        <span className="caption-4 font-mono text-accent">PROJECT IDENTITY</span>
                        <h3 className="heading-6 mt-1 text-ink">Locked Channel Bible</h3>
                      </div>
                      <span className="caption-4 rounded-full border border-line bg-elevated px-3 py-1 font-mono text-ink-secondary">
                        v1.4 Approved
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div className="rounded-2xl border border-line bg-elevated p-4">
                        <span className="caption-4 text-ink-muted">Host Character</span>
                        <p className="title-3 mt-1 text-ink">Raka · Science Explainer</p>
                        <p className="caption-5 mt-2 text-ink-secondary">
                          Consistent character framing, calm pacing at 145 words per minute.
                        </p>
                      </div>
                      <div className="rounded-2xl border border-line bg-elevated p-4">
                        <span className="caption-4 text-ink-muted">Brand Palette</span>
                        <div className="mt-3 flex items-center gap-2.5">
                          <span className="h-8 w-8 rounded-lg border border-line bg-[#0C0E12]" />
                          <span className="h-8 w-8 rounded-lg border border-line bg-[#38BDF8]" />
                          <span className="h-8 w-8 rounded-lg border border-line bg-[#FFFFFF]" />
                        </div>
                        <p className="caption-5 mt-2 font-mono text-ink-secondary">
                          Contrast checked against WCAG AA
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {activeCapabilityId === "captions" && (
                  <div className="space-y-5">
                    <div className="flex items-center justify-between border-b border-line pb-4">
                      <div>
                        <span className="caption-4 font-mono text-accent">KARAOKE CAPTIONS</span>
                        <h3 className="heading-6 mt-1 text-ink">Word Timed & Safe Zone Ready</h3>
                      </div>
                      <span className="caption-4 rounded-full bg-accent-soft px-3 py-1 font-mono text-accent">
                        300px Safe Margin
                      </span>
                    </div>
                    <div className="flex flex-col items-center justify-center rounded-2xl border border-line bg-inset py-12 px-6 text-center">
                      <div className="flex flex-wrap items-center justify-center gap-2 text-2xl font-semibold text-white">
                        <span>Why</span>
                        <span className="rounded-lg bg-accent px-2.5 py-0.5 text-[#07121C]">
                          muscles
                        </span>
                        <span>feel</span>
                        <span>sore</span>
                      </div>
                      <p className="caption-4 mt-6 font-mono text-ink-muted">
                        Sync accuracy within 200ms · TikTok, Reels & Shorts safe
                      </p>
                    </div>
                  </div>
                )}

                {activeCapabilityId === "coeditor" && (
                  <div className="space-y-5">
                    <div className="flex items-center justify-between border-b border-line pb-4">
                      <div>
                        <span className="caption-4 font-mono text-accent">CMD+K CO EDITOR</span>
                        <h3 className="heading-6 mt-1 text-ink">Prompted Patch Diffs</h3>
                      </div>
                      <span className="caption-4 rounded-full border border-line bg-elevated px-3 py-1 font-mono text-ink-secondary">
                        1 credit / proposal
                      </span>
                    </div>
                    <div className="rounded-2xl border border-line bg-inset p-4 font-mono text-xs leading-relaxed text-ink-secondary">
                      <div className="text-ink">&gt; Highlight key words and switch to Daylight theme</div>
                      <div className="mt-3 space-y-1.5 border-t border-line pt-3">
                        <div className="text-ok">+ captions.style = &quot;word_highlight_pill&quot;</div>
                        <div className="text-ok">+ style_tokens.surface_color = &quot;#F5F6F8&quot;</div>
                        <div className="text-ok">+ style_tokens.brand_accent = &quot;#0284C7&quot;</div>
                      </div>
                    </div>
                  </div>
                )}

                {activeCapabilityId === "export" && (
                  <div className="space-y-5">
                    <div className="flex items-center justify-between border-b border-line pb-4">
                      <div>
                        <span className="caption-4 font-mono text-accent">DETERMINISTIC MASTERING</span>
                        <h3 className="heading-6 mt-1 text-ink">Broadcast Loudness MP4</h3>
                      </div>
                      <span className="caption-4 rounded-full bg-ok/15 px-3 py-1 font-mono text-ok">
                        -14.0 LUFS
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                      <div className="rounded-xl border border-line bg-elevated p-4">
                        <span className="caption-5 text-ink-muted">Resolution</span>
                        <p className="title-3 mt-1 font-mono text-ink">1080x1920</p>
                      </div>
                      <div className="rounded-xl border border-line bg-elevated p-4">
                        <span className="caption-5 text-ink-muted">Frame Rate</span>
                        <p className="title-3 mt-1 font-mono text-ink">30 fps</p>
                      </div>
                      <div className="rounded-xl border border-line bg-elevated p-4">
                        <span className="caption-5 text-ink-muted">Runtime</span>
                        <p className="title-3 mt-1 font-mono text-ink">Local or Cloud</p>
                      </div>
                    </div>
                  </div>
                )}

                <div className="mt-6 flex justify-end">
                  <button
                    type="button"
                    onClick={() => onOpenStudio()}
                    className="button-sm inline-flex min-h-[40px] items-center rounded-full bg-cta px-5 text-cta-ink transition-opacity hover:opacity-90"
                  >
                    Try in Motivebox Studio
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* KLING-STYLE HORIZONTAL TEMPLATE CAROUSEL (#templates) */}
        <section id="templates" className="scroll-mt-24 px-4 py-20 sm:px-6 sm:py-28">
          <div className="mx-auto max-w-7xl">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div className="max-w-[600px]">
                <h2 className="heading-3 text-ink">{HOME_CONTENT.templates.heading}</h2>
                <p className="body-3 mt-3 text-ink-secondary">
                  {HOME_CONTENT.templates.subheading}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => scrollCarousel(-1)}
                  aria-label="Previous template"
                  className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-line-strong bg-surface text-ink hover:border-accent"
                >
                  <CaretLeft size={18} />
                </button>
                <button
                  type="button"
                  onClick={() => scrollCarousel(1)}
                  aria-label="Next template"
                  className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-line-strong bg-surface text-ink hover:border-accent"
                >
                  <CaretRight size={18} />
                </button>
              </div>
            </div>

            <div
              ref={carouselRef}
              className="mt-10 flex gap-5 overflow-x-auto pb-4"
              style={{ scrollbarWidth: "none" }}
            >
              {HOME_CONTENT.templates.slides.map((slide) => (
                <article
                  key={slide.id}
                  className="flex w-[270px] shrink-0 flex-col rounded-2xl border border-line bg-surface p-3 sm:w-[290px]"
                >
                  <div className="overflow-hidden rounded-xl border border-line bg-black">
                    <Player
                      component={MotiveboxComposition}
                      inputProps={{
                        document: liveDocument,
                        assetUrls: DEFAULT_BGM_ASSET_URLS,
                      }}
                      initialFrame={slide.previewFrame}
                      durationInFrames={TOTAL_FRAMES}
                      compositionWidth={liveDocument.canvas.width}
                      compositionHeight={liveDocument.canvas.height}
                      fps={FPS}
                      controls={false}
                      style={{ width: "100%", aspectRatio: "9 / 16", display: "block", pointerEvents: "none" }}
                    />
                  </div>
                  <div className="mt-3.5 px-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="title-3 text-ink">{slide.name}</h3>
                      <span className="caption-5 rounded-full border border-line bg-elevated px-2.5 py-0.5 text-ink-secondary">
                        {slide.tag}
                      </span>
                    </div>
                    <p className="caption-4 mt-1.5 text-ink-secondary">{slide.description}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* PRICING SECTION (#pricing) */}
        <section id="pricing" className="scroll-mt-24 px-4 py-20 sm:px-6 sm:py-28">
          <div className="mx-auto max-w-7xl">
            <div className="max-w-[660px]" data-reveal="">
              <h2 className="heading-3 text-ink">{HOME_CONTENT.pricing.heading}</h2>
              <p className="body-3 mt-4 text-ink-secondary">{HOME_CONTENT.pricing.subheading}</p>
            </div>

            <div className="mt-12 grid grid-cols-1 gap-6 lg:grid-cols-2">
              {/* Track 1: PAYG QRIS Credits */}
              <div className="flex flex-col justify-between rounded-3xl border border-line bg-surface p-6 sm:p-8">
                <div>
                  <h3 className="heading-5 text-ink">{HOME_CONTENT.pricing.payg.title}</h3>
                  <p className="body-6 mt-2 min-h-[42px] text-ink-secondary">
                    {HOME_CONTENT.pricing.payg.subtitle}
                  </p>

                  <div
                    role="radiogroup"
                    aria-label="QRIS credit pack size"
                    className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-4"
                  >
                    {HOME_CONTENT.pricing.payg.packs.map((pack) => {
                      const active = pack.id === selectedPack.id;
                      return (
                        <button
                          key={pack.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => setSelectedPackId(pack.id)}
                          className={`flex min-h-[56px] flex-col items-start justify-center rounded-xl border px-3 py-2 text-left transition-colors duration-300 ${
                            active
                              ? "border-accent bg-accent-soft text-ink"
                              : "border-line bg-elevated text-ink-secondary hover:border-line-strong hover:text-ink"
                          }`}
                        >
                          <span className="body-5 mb-tabular font-mono text-ink">{pack.priceIdr}</span>
                          <span className="caption-5 text-ink-muted">{pack.credits}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-4 rounded-2xl border border-line bg-elevated p-4">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="title-4 text-ink">{selectedPack.name} Pack</span>
                      <span className="heading-6 mb-tabular font-mono text-accent">
                        {selectedPack.priceIdr}
                      </span>
                    </div>
                    <p className="caption-4 mt-1 text-ink-secondary">{selectedPack.estimate}</p>
                  </div>

                  <ul className="mt-6 space-y-3">
                    {HOME_CONTENT.pricing.payg.rules.map((rule) => (
                      <li key={rule} className="body-6 flex items-start gap-2.5 text-ink-secondary">
                        <Check size={16} weight="bold" className="mt-1 shrink-0 text-accent" />
                        <span>{rule}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenStudio()}
                  className="button-sm mt-8 flex min-h-[46px] w-full items-center justify-center rounded-full border border-line-strong bg-elevated px-5 text-ink transition-colors duration-300 hover:border-accent"
                >
                  {HOME_CONTENT.pricing.payg.cta}
                </button>
              </div>

              {/* Track 2: Studio Pass + BYOK */}
              <div className="flex flex-col justify-between rounded-3xl border border-line-strong bg-surface p-6 sm:p-8">
                <div>
                  <h3 className="heading-5 text-ink">{HOME_CONTENT.pricing.pass.title}</h3>
                  <p className="body-6 mt-2 min-h-[42px] text-ink-secondary">
                    {HOME_CONTENT.pricing.pass.subtitle}
                  </p>

                  <div
                    role="radiogroup"
                    aria-label="Studio Pass tier"
                    className="mt-6 grid grid-cols-3 gap-2"
                  >
                    {HOME_CONTENT.pricing.pass.tiers.map((tier) => {
                      const active = tier.id === selectedTier.id;
                      return (
                        <button
                          key={tier.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => setSelectedTierId(tier.id)}
                          className={`flex min-h-[56px] flex-col items-start justify-center rounded-xl border px-3 py-2 text-left transition-colors duration-300 ${
                            active
                              ? "border-accent bg-accent-soft text-ink"
                              : "border-line bg-elevated text-ink-secondary hover:border-line-strong hover:text-ink"
                          }`}
                        >
                          <span className="body-5 text-ink">{tier.name}</span>
                          <span className="caption-5 mb-tabular font-mono text-ink-muted">
                            {tier.priceIdr}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-4 rounded-2xl border border-line bg-elevated p-4">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="title-4 text-ink">Studio Pass: {selectedTier.name}</span>
                      <span className="heading-6 mb-tabular font-mono text-accent">
                        {selectedTier.priceIdr}
                        <span className="caption-5 ml-1 font-sans text-ink-muted">/ mo</span>
                      </span>
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-1.5 font-mono text-xs text-ink-secondary">
                      <span>{selectedTier.projects}</span>
                      <span>{selectedTier.storage}</span>
                      <span>{selectedTier.renderCap}</span>
                      <span>{selectedTier.byokNote}</span>
                    </div>
                  </div>

                  <ul className="mt-6 space-y-3">
                    {HOME_CONTENT.pricing.pass.rules.map((rule) => (
                      <li key={rule} className="body-6 flex items-start gap-2.5 text-ink-secondary">
                        <Check size={16} weight="bold" className="mt-1 shrink-0 text-accent" />
                        <span>{rule}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenStudio()}
                  className="button-sm mt-8 flex min-h-[46px] w-full items-center justify-center rounded-full bg-cta px-5 text-cta-ink transition-opacity duration-300 hover:opacity-90"
                >
                  {HOME_CONTENT.pricing.pass.cta}
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* FAQ ACCORDION */}
        <section id="faq" className="scroll-mt-24 px-4 py-20 sm:px-6 sm:py-24">
          <div className="mx-auto max-w-3xl">
            <h2 className="heading-3 text-center text-ink">{HOME_CONTENT.faq.heading}</h2>

            <div className="mt-10 flex flex-col gap-3">
              {HOME_CONTENT.faq.items.map((item) => {
                const isOpen = openFaqId === item.id;
                return (
                  <div key={item.id} className="rounded-2xl border border-line bg-surface">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaqId(isOpen ? "" : item.id)}
                      className="title-3 flex min-h-[56px] w-full items-center justify-between gap-4 px-5 py-4 text-left text-ink"
                    >
                      <span>{item.question}</span>
                      <CaretDown
                        size={18}
                        className={`shrink-0 text-ink-secondary transition-transform duration-300 ${
                          isOpen ? "rotate-180" : ""
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div className="body-6 border-t border-line px-5 py-4 text-ink-secondary">
                        {item.answer}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* FINAL CINEMA CTA */}
        <section className="px-4 py-20 sm:px-6 sm:py-28">
          <div className="mx-auto flex max-w-5xl flex-col items-center rounded-3xl border border-line-strong bg-surface px-6 py-16 text-center sm:px-12">
            <h2 className="heading-2 max-w-[640px] text-ink">{HOME_CONTENT.finalCta.heading}</h2>
            <p className="body-3 mt-4 max-w-[540px] text-ink-secondary">
              {HOME_CONTENT.finalCta.subheading}
            </p>
            <button
              type="button"
              onClick={() => onOpenStudio()}
              className="button-md mt-8 inline-flex min-h-[48px] items-center justify-center rounded-full bg-cta px-7 text-cta-ink transition-opacity duration-300 hover:opacity-90 active:scale-[0.98]"
            >
              {HOME_CONTENT.finalCta.cta}
            </button>
          </div>
        </section>
      </main>

      {/* COMPLETE FOOTER WITH WORKING LEGAL DIALOGS */}
      <footer className="border-t border-line px-4 py-10 sm:px-6">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2.5">
            <BrandMark size={18} />
            <span className="caption-4 text-ink-muted">{HOME_CONTENT.footer.copyright}</span>
          </div>

          <div className="flex flex-wrap items-center gap-6">
            <button
              type="button"
              onClick={() => setLegalDialog("privacy")}
              className="caption-4 text-ink-secondary hover:text-ink"
            >
              Privacy Policy
            </button>
            <button
              type="button"
              onClick={() => setLegalDialog("terms")}
              className="caption-4 text-ink-secondary hover:text-ink"
            >
              Terms of Service
            </button>
            <button
              type="button"
              onClick={() => onOpenStudio()}
              className="caption-3 text-accent hover:underline"
            >
              Motivebox Studio
            </button>
          </div>
        </div>
      </footer>

      <Dialog.Root open={legalDialog !== null} onOpenChange={(o) => !o && setLegalDialog(null)}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/75" />
          <Dialog.Content
            className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-3xl border border-line-strong bg-surface p-6 text-ink"
            style={{ boxShadow: "var(--mb-modal-shadow)" }}
          >
            <div className="flex items-center justify-between">
              <Dialog.Title className="heading-6 text-ink">
                {legalDialog === "privacy" ? "Privacy Policy" : "Terms of Service"}
              </Dialog.Title>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Close dialog"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full text-ink-secondary hover:bg-elevated hover:text-ink"
                >
                  <X size={18} />
                </button>
              </Dialog.Close>
            </div>
            <Dialog.Description className="body-6 mt-4 text-ink-secondary">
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
