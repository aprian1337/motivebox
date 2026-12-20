import React, { useEffect, useMemo, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Player, type PlayerRef } from "@remotion/player";
import {
  CaretDown,
  Check,
  List,
  Moon,
  Pause,
  Play,
  SlidersHorizontal,
  Sparkle,
  Sun,
  VideoCamera,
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

type ShowcasePresetKey = "dark" | "daylight" | "cerulean";

const SHOWCASE_PRESETS: Record<
  ShowcasePresetKey,
  { label: string; surface_color: string; brand_accent: string; text_primary: string }
> = {
  dark: {
    label: "Editorial Dark",
    surface_color: "#0C0E12",
    brand_accent: "#2B8AE3",
    text_primary: "#FFFFFF",
  },
  daylight: {
    label: "Daylight Paper",
    surface_color: "#F5F5F7",
    brand_accent: "#0B66B8",
    text_primary: "#09090B",
  },
  cerulean: {
    label: "Studio Navy",
    surface_color: "#0B1626",
    brand_accent: "#38BDF8",
    text_primary: "#F8FAFC",
  },
};

const CAPTION_PRESETS: Array<{ id: CaptionStyle; label: string }> = [
  { id: "word_highlight_pill", label: "Word Highlight" },
  { id: "clean_subtitle_bar", label: "Clean Subtitle Bar" },
  { id: "kinetic_pop", label: "Kinetic Pop" },
];

const COEDITOR_DEMOS = [
  {
    id: "highlight",
    command: "Sorot kata kunci penting di caption",
    patches: [
      "captions.emphasis_words -> [otot, mikro, 48]",
      "captions.style -> word_highlight_pill",
      "captions.font_scale_pct -> 108",
    ],
  },
  {
    id: "daylight",
    command: "Ubah tema episode ke Daylight terang",
    patches: [
      "style_tokens.surface_color -> #F5F5F7",
      "style_tokens.text_primary -> #09090B",
      "style_tokens.brand_accent -> #0B66B8",
    ],
  },
  {
    id: "hook",
    command: "Sembunyikan caption di adegan pembuka",
    patches: [
      "scenes[0].hide_captions -> true",
      "scenes[0].overlay.badge -> SAINS TUBUH",
    ],
  },
];

const TOTAL_FRAMES = calculateDurationInFrames(STARTER_SCENE_DOCUMENT);
const FPS = STARTER_SCENE_DOCUMENT.canvas.fps;

export const HomePage: React.FC<HomePageProps> = ({
  theme,
  onToggleTheme,
  onOpenStudio,
}) => {
  const pageRef = useRef<HTMLDivElement | null>(null);
  const showcasePlayerRef = useRef<PlayerRef | null>(null);
  const taglineRef = useRef<HTMLDivElement | null>(null);

  const [topicInput, setTopicInput] = useState("");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Interactive Studio Showcase state
  const [activeSceneIdx, setActiveSceneIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [presetKey, setPresetKey] = useState<ShowcasePresetKey>("dark");
  const [captionStyle, setCaptionStyle] = useState<CaptionStyle>("word_highlight_pill");
  const [showSafeZone, setShowSafeZone] = useState(false);

  // Interactive Capability & Pricing & FAQ state
  const [coEditorDemoId, setCoEditorDemoId] = useState(COEDITOR_DEMOS[0].id);
  const [selectedPackId, setSelectedPackId] = useState(HOME_CONTENT.pricing.payg.packs[1].id);
  const [selectedTierId, setSelectedTierId] = useState(HOME_CONTENT.pricing.pass.tiers[1].id);
  const [openFaqId, setOpenFaqId] = useState<string>(HOME_CONTENT.faq.items[0].id);
  const [legalDialog, setLegalDialog] = useState<"privacy" | "terms" | null>(null);

  // Word-by-word tagline reveal progress (B11)
  const taglineWords = useMemo(() => HOME_CONTENT.taglineReveal.split(" "), []);
  const [revealedWordCount, setRevealedWordCount] = useState<number>(taglineWords.length);

  // Single rAF + Lenis scroll loop and progressive reveals
  useEffect(() => {
    const stopScroll = startScroll();
    const stopReveals = watchReveals(pageRef.current ?? document);
    return () => {
      stopReveals();
      stopScroll();
    };
  }, []);

  // B11: Word-by-word scroll activation throttled via requestAnimationFrame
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
    const preset = SHOWCASE_PRESETS[presetKey];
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
    const scene = HOME_CONTENT.showcase.scenes[idx];
    if (scene && showcasePlayerRef.current) {
      showcasePlayerRef.current.seekTo(scene.seekFrame);
    }
  };

  const handleTogglePlay = () => {
    const player = showcasePlayerRef.current;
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

  const activeCoEditorDemo =
    COEDITOR_DEMOS.find((d) => d.id === coEditorDemoId) ?? COEDITOR_DEMOS[0];
  const selectedPack =
    HOME_CONTENT.pricing.payg.packs.find((p) => p.id === selectedPackId) ??
    HOME_CONTENT.pricing.payg.packs[0];
  const selectedTier =
    HOME_CONTENT.pricing.pass.tiers.find((t) => t.id === selectedTierId) ??
    HOME_CONTENT.pricing.pass.tiers[0];

  return (
    <div ref={pageRef} className="min-h-screen bg-canvas text-ink">
      {/* Skip to content link (B10) */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[60] focus:rounded-lg focus:bg-accent focus:px-4 focus:py-2 focus:text-white"
      >
        Langsung ke konten utama
      </a>

      {/* Floating Compact Navigation Bar (B7) */}
      <header className="fixed inset-x-0 top-4 z-50 px-4">
        <div
          className="mx-auto flex h-14 max-w-4xl items-center justify-between rounded-2xl border border-line px-4"
          style={{
            backgroundColor: "var(--mb-nav-glass)",
            backdropFilter: "blur(14px)",
            WebkitBackdropFilter: "blur(14px)",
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
            <span className="title-3 font-semibold text-ink">{HOME_CONTENT.nav.brand}</span>
          </a>

          <nav aria-label="Navigasi utama" className="hidden items-center gap-6 md:flex">
            {HOME_CONTENT.nav.links.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={(e) => {
                  e.preventDefault();
                  scrollToTarget(link.href);
                }}
                className="title-4 text-ink-secondary transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:text-ink"
              >
                {link.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === "dark" ? "Ganti ke mode terang" : "Ganti ke mode gelap"}
              className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-line bg-elevated text-ink-secondary transition-colors duration-300 hover:border-line-strong hover:text-ink active:scale-[0.98] md:h-9 md:w-9"
            >
              {theme === "dark" ? <Sun size={18} weight="regular" /> : <Moon size={18} weight="regular" />}
            </button>

            <button
              type="button"
              onClick={() => onOpenStudio()}
              className="button-sm hidden h-9 items-center rounded-lg bg-accent px-3 py-2 text-white transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-accent-hover active:scale-[0.98] md:inline-flex"
            >
              {HOME_CONTENT.nav.cta}
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? "Tutup menu navigasi" : "Buka menu navigasi"}
              aria-expanded={mobileMenuOpen}
              className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-line bg-elevated text-ink md:hidden"
            >
              {mobileMenuOpen ? <X size={20} weight="regular" /> : <List size={20} weight="regular" />}
            </button>
          </div>
        </div>
      </header>

      {/* Full-height Mobile Menu Panel (B7: staggered 60ms link entrance) */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 flex flex-col justify-between px-6 pt-24 pb-8 md:hidden"
          style={{
            backgroundColor: "var(--mb-nav-glass)",
            backdropFilter: "blur(20px)",
            WebkitBackdropFilter: "blur(20px)",
          }}
        >
          <nav aria-label="Menu mobile" className="flex flex-col gap-3">
            {HOME_CONTENT.nav.links.map((link, idx) => (
              <a
                key={link.href}
                href={link.href}
                onClick={(e) => {
                  e.preventDefault();
                  setMobileMenuOpen(false);
                  scrollToTarget(link.href);
                }}
                style={{ transitionDelay: `${idx * 60}ms` }}
                className="heading-4 flex min-h-[48px] items-center text-ink transition-opacity duration-300"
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
            className="button-md flex min-h-[48px] w-full items-center justify-center rounded-xl bg-accent px-4 py-3 text-white active:scale-[0.98]"
          >
            {HOME_CONTENT.hero.primaryCta}
          </button>
        </div>
      )}

      <main id="main-content">
        {/* HERO SECTION (Centered Commercial Studio Hero + Interactive Launch Bar) */}
        <section id="top" className="px-4 pt-32 pb-16 sm:px-6 sm:pt-40 sm:pb-24">
          <div className="mx-auto flex max-w-7xl flex-col items-center text-center">
            <h1 className="heading-1 mb-hero-gradient max-w-[680px]">
              {HOME_CONTENT.hero.headlineLine1}
              <br />
              {HOME_CONTENT.hero.headlineLine2}
            </h1>

            <p className="body-3 mt-6 max-w-[680px] text-ink-secondary">
              {HOME_CONTENT.hero.subheadline}
            </p>

            {/* Interactive Creator Launch Bar (OpusClip / Kling Studio pattern) */}
            <form
              onSubmit={handleHeroSubmit}
              className="mt-8 flex w-full max-w-2xl flex-col gap-2 rounded-2xl border border-line-strong bg-surface p-2 sm:flex-row sm:items-center"
            >
              <label htmlFor="hero-topic-input" className="sr-only">
                Topik video
              </label>
              <input
                id="hero-topic-input"
                type="text"
                value={topicInput}
                onChange={(e) => setTopicInput(e.target.value)}
                placeholder={HOME_CONTENT.hero.inputPlaceholder}
                className="body-6 min-h-[44px] flex-1 rounded-lg bg-transparent px-3 text-ink placeholder:text-ink-muted focus:outline-none"
              />
              <button
                type="submit"
                className="button-sm inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg bg-accent px-5 py-2 text-white transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-accent-hover active:scale-[0.98]"
              >
                {HOME_CONTENT.hero.primaryCta}
              </button>
            </form>

            {/* Quick Indonesian Topic Presets */}
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              {HOME_CONTENT.hero.presets.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setTopicInput(preset.prompt)}
                  className="caption-4 min-h-[36px] rounded-lg border border-line bg-surface px-3 py-1.5 text-ink-secondary transition-colors duration-300 hover:border-line-strong hover:text-ink active:scale-[0.98]"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <p className="caption-4 mt-4 text-ink-muted">{HOME_CONTENT.hero.proofLine}</p>

            {/* WIDESCREEN LIVE STUDIO SHOWCASE WINDOW (Nested radius: outer 16px - gap 8px = inner 8px) */}
            <div
              id="showcase"
              className="mt-12 w-full scroll-mt-24 rounded-2xl border border-line-strong bg-surface p-2 text-left"
            >
              {/* Window Top Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-elevated px-4 py-3">
                <div className="flex items-center gap-3">
                  <BrandMark size={18} />
                  <span className="title-4 text-ink">{HOME_CONTENT.showcase.projectLabel}</span>
                  <span className="caption-4 hidden rounded bg-inset px-2 py-0.5 font-mono text-ink-secondary sm:inline">
                    1080x1920 · 30fps
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {(Object.keys(SHOWCASE_PRESETS) as ShowcasePresetKey[]).map((key) => {
                    const active = key === presetKey;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setPresetKey(key)}
                        className={`caption-4 min-h-[32px] rounded-md px-2.5 py-1 transition-colors duration-300 ${
                          active
                            ? "bg-accent text-white"
                            : "bg-inset text-ink-secondary hover:text-ink"
                        }`}
                      >
                        {SHOWCASE_PRESETS[key].label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 3-Pane Live Studio Body */}
              <div className="mt-2 grid grid-cols-1 gap-2 lg:grid-cols-12">
                {/* Left: Clickable Scene Storyboard */}
                <div className="flex flex-col gap-2 rounded-lg border border-line bg-elevated p-3 lg:col-span-4">
                  <div className="flex items-center justify-between px-1">
                    <span className="title-5 text-ink-secondary">Adegan episode</span>
                    <span className="caption-5 font-mono text-ink-muted">5 adegan</span>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    {HOME_CONTENT.showcase.scenes.map((scene, idx) => {
                      const active = idx === activeSceneIdx;
                      return (
                        <button
                          key={scene.id}
                          type="button"
                          onClick={() => handleSelectScene(idx)}
                          className={`flex min-h-[56px] w-full items-start justify-between gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors duration-300 ${
                            active
                              ? "border-accent bg-accent-soft text-ink"
                              : "border-line bg-surface text-ink-secondary hover:border-line-strong hover:text-ink"
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="caption-3 font-mono text-accent">{scene.index}</span>
                              <span className="caption-4 text-ink-muted">{scene.templateLabel}</span>
                            </div>
                            <p className="body-5 mt-0.5 truncate text-ink">{scene.title}</p>
                          </div>
                          <span className="caption-5 mb-tabular shrink-0 font-mono text-ink-muted">
                            {scene.durationLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Center: Live Interactive Remotion Canvas */}
                <div className="flex flex-col items-center justify-between rounded-lg border border-line bg-canvas p-4 lg:col-span-4">
                  <div className="relative w-full max-w-[260px] overflow-hidden rounded-xl border border-line-strong bg-black">
                    <Player
                      ref={showcasePlayerRef}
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

                    {showSafeZone && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 flex flex-col justify-between"
                      >
                        <div className="h-[12%] border-b border-err/60 bg-err/15 px-2 pt-1 font-mono text-[10px] text-white">
                          Top safe margin
                        </div>
                        <div className="h-[24%] border-t border-err/60 bg-err/15 px-2 pt-1 font-mono text-[10px] text-white">
                          TikTok & Reels UI zone
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="mt-4 flex w-full items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={handleTogglePlay}
                      className="button-sm inline-flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-lg border border-line-strong bg-surface px-3 py-2 text-ink transition-colors duration-300 hover:bg-elevated active:scale-[0.98]"
                    >
                      {isPlaying ? <Pause size={16} weight="fill" /> : <Play size={16} weight="fill" />}
                      <span>{isPlaying ? "Jeda pratinjau" : "Putar pratinjau"}</span>
                    </button>
                  </div>
                </div>

                {/* Right: Live Interactive Inspector Controls */}
                <div className="flex flex-col justify-between gap-4 rounded-lg border border-line bg-elevated p-4 lg:col-span-4">
                  <div className="space-y-5">
                    <div>
                      <span className="title-5 text-ink-secondary">Gaya caption</span>
                      <div className="mt-2 grid grid-cols-1 gap-1.5">
                        {CAPTION_PRESETS.map((item) => {
                          const active = item.id === captionStyle;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => setCaptionStyle(item.id)}
                              className={`body-5 flex min-h-[40px] items-center justify-between rounded-lg border px-3 py-2 text-left transition-colors duration-300 ${
                                active
                                  ? "border-accent bg-accent-soft text-ink"
                                  : "border-line bg-surface text-ink-secondary hover:border-line-strong hover:text-ink"
                              }`}
                            >
                              <span>{item.label}</span>
                              {active && <Check size={16} weight="bold" className="text-accent" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex items-center justify-between rounded-lg border border-line bg-surface px-3 py-2.5">
                      <div>
                        <p className="body-5 text-ink">Panduan zona aman</p>
                        <p className="caption-5 text-ink-muted">Pratinjau batas tombol TikTok & Reels</p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={showSafeZone}
                        onClick={() => setShowSafeZone((v) => !v)}
                        className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border border-line transition-colors duration-300 ${
                          showSafeZone ? "bg-accent" : "bg-inset"
                        }`}
                      >
                        <span
                          className={`inline-block h-5 w-5 rounded-full bg-white transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                            showSafeZone ? "translate-x-6" : "translate-x-1"
                          }`}
                        />
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenStudio()}
                    className="button-sm flex min-h-[44px] w-full items-center justify-center rounded-lg bg-accent px-4 py-2 text-white transition-all duration-300 hover:bg-accent-hover active:scale-[0.98]"
                  >
                    Buka editor penuh di Studio
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* MANDATORY B11 TAGLINE REVEAL SECTION (Word-by-word scroll activation) */}
        <section className="px-4 py-24 sm:px-6 sm:py-32">
          <div ref={taglineRef} className="mx-auto max-w-[680px] text-center">
            <p className="heading-2">
              {taglineWords.map((word, idx) => {
                const active = idx < revealedWordCount;
                return (
                  <span
                    key={`${word}-${idx}`}
                    className="inline-block transition-opacity duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                    style={{ opacity: active ? 1 : 0.26, marginRight: "0.26em" }}
                  >
                    {word}
                  </span>
                );
              })}
            </p>
          </div>
        </section>

        {/* CAPABILITY SHOWCASES (2-Column Zig-Zag with Real Interactive Product UI) */}
        <section className="px-4 py-16 sm:px-6 sm:py-24">
          <div className="mx-auto flex max-w-7xl flex-col gap-16">
            {/* Block A: Project Identity */}
            <div
              data-reveal=""
              className="grid grid-cols-1 items-center gap-8 rounded-2xl border border-line bg-surface p-6 sm:p-10 lg:grid-cols-12"
            >
              <div className="lg:col-span-5">
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-line bg-elevated text-accent">
                  <SlidersHorizontal size={20} weight="regular" />
                </div>
                <h2 className="heading-4 mt-4 text-ink">
                  {HOME_CONTENT.capabilities.identity.title}
                </h2>
                <p className="body-3 mt-4 text-ink-secondary">
                  {HOME_CONTENT.capabilities.identity.description}
                </p>
                <ul className="mt-6 space-y-3">
                  {HOME_CONTENT.capabilities.identity.bullets.map((b) => (
                    <li key={b} className="body-6 flex items-start gap-2.5 text-ink-secondary">
                      <Check size={16} weight="bold" className="mt-0.5 shrink-0 text-accent" />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-xl border border-line bg-elevated p-4 lg:col-span-7">
                <div className="flex items-center justify-between border-b border-line pb-3">
                  <span className="title-4 text-ink">Project Identity: Sains Tubuh ID</span>
                  <span className="caption-4 rounded bg-accent-soft px-2 py-0.5 font-mono text-accent">
                    v1.4 terkunci
                  </span>
                </div>
                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border border-line bg-surface p-3.5">
                    <span className="caption-4 text-ink-muted">Karakter Host</span>
                    <p className="title-3 mt-1 text-ink">Raka (Narator Edukasi)</p>
                    <p className="caption-5 mt-1 text-ink-secondary">
                      Ekspresi ramah, tempo bicara tenang 145 kata per menit.
                    </p>
                  </div>
                  <div className="rounded-lg border border-line bg-surface p-3.5">
                    <span className="caption-4 text-ink-muted">Palet Warna Channel</span>
                    <div className="mt-2 flex items-center gap-2">
                      <span className="h-7 w-7 rounded-md border border-line bg-[#0C0E12]" title="#0C0E12" />
                      <span className="h-7 w-7 rounded-md border border-line bg-[#2B8AE3]" title="#2B8AE3" />
                      <span className="h-7 w-7 rounded-md border border-line bg-[#FFFFFF]" title="#FFFFFF" />
                      <span className="caption-4 font-mono text-ink-secondary">#2B8AE3</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Block B: Interactive Cmd+K Co-Editor Preview */}
            <div
              data-reveal=""
              className="grid grid-cols-1 items-center gap-8 rounded-2xl border border-line bg-surface p-6 sm:p-10 lg:grid-cols-12"
            >
              <div className="order-2 rounded-xl border border-line bg-elevated p-4 lg:order-1 lg:col-span-7">
                <div className="flex items-center justify-between border-b border-line pb-3">
                  <span className="title-4 text-ink">AI Co-Editor (Cmd+K)</span>
                  <span className="caption-4 font-mono text-accent">Pratinjau diff langsung</span>
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  {COEDITOR_DEMOS.map((demo) => {
                    const active = demo.id === activeCoEditorDemo.id;
                    return (
                      <button
                        key={demo.id}
                        type="button"
                        onClick={() => setCoEditorDemoId(demo.id)}
                        className={`caption-4 min-h-[36px] rounded-lg border px-3 py-1.5 text-left transition-colors duration-300 ${
                          active
                            ? "border-accent bg-accent-soft text-ink"
                            : "border-line bg-surface text-ink-secondary hover:border-line-strong hover:text-ink"
                        }`}
                      >
                        {demo.command}
                      </button>
                    );
                  })}
                </div>

                <div className="mt-4 rounded-lg border border-line bg-canvas p-3.5 font-mono text-xs text-ink-secondary">
                  {activeCoEditorDemo.patches.map((line) => (
                    <div key={line} className="flex items-center gap-2 py-1">
                      <span className="text-ok">+</span>
                      <span className="text-ink">{line}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="order-1 lg:order-2 lg:col-span-5">
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-line bg-elevated text-accent">
                  <Sparkle size={20} weight="regular" />
                </div>
                <h2 className="heading-4 mt-4 text-ink">
                  {HOME_CONTENT.capabilities.coeditor.title}
                </h2>
                <p className="body-3 mt-4 text-ink-secondary">
                  {HOME_CONTENT.capabilities.coeditor.description}
                </p>
                <ul className="mt-6 space-y-3">
                  {HOME_CONTENT.capabilities.coeditor.bullets.map((b) => (
                    <li key={b} className="body-6 flex items-start gap-2.5 text-ink-secondary">
                      <Check size={16} weight="bold" className="mt-0.5 shrink-0 text-accent" />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* HOW IT WORKS (3 Steps — A2 clarity) */}
        <section id="workflow" className="px-4 py-20 sm:px-6 sm:py-24">
          <div className="mx-auto max-w-7xl">
            <div className="max-w-[680px]" data-reveal="">
              <h2 className="heading-3 text-ink">{HOME_CONTENT.workflow.heading}</h2>
              <p className="body-3 mt-4 text-ink-secondary">{HOME_CONTENT.workflow.subheading}</p>
            </div>

            <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-3">
              {HOME_CONTENT.workflow.steps.map((step, idx) => (
                <article
                  key={step.number}
                  data-reveal=""
                  style={{ ["--i" as string]: idx }}
                  className="flex flex-col justify-between rounded-2xl border border-line bg-surface p-6"
                >
                  <div>
                    <span className="caption-3 font-mono text-accent">{step.number}</span>
                    <h3 className="heading-6 mt-3 text-ink">{step.title}</h3>
                    <p className="body-6 mt-3 text-ink-secondary">{step.description}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* PRICING (2-Track Aligned IDR Pricing) */}
        <section id="pricing" className="px-4 py-20 sm:px-6 sm:py-24">
          <div className="mx-auto max-w-7xl">
            <div className="max-w-[680px]" data-reveal="">
              <h2 className="heading-3 text-ink">{HOME_CONTENT.pricing.heading}</h2>
              <p className="body-3 mt-4 text-ink-secondary">{HOME_CONTENT.pricing.subheading}</p>
            </div>

            <div className="mt-12 grid grid-cols-1 gap-6 lg:grid-cols-2">
              {/* Track 1: PAYG QRIS */}
              <div
                data-reveal=""
                className="flex flex-col justify-between rounded-2xl border border-line bg-surface p-6 sm:p-8"
              >
                <div>
                  <h3 className="heading-5 text-ink">{HOME_CONTENT.pricing.payg.title}</h3>
                  <p className="body-6 mt-2 min-h-[40px] text-ink-secondary">
                    {HOME_CONTENT.pricing.payg.subtitle}
                  </p>

                  <div
                    role="radiogroup"
                    aria-label="Pilihan paket kredit QRIS"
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
                          className={`flex min-h-[56px] flex-col items-start justify-center rounded-lg border px-3 py-2 text-left transition-colors duration-300 ${
                            active
                              ? "border-accent bg-accent-soft text-ink"
                              : "border-line bg-elevated text-ink-secondary hover:border-line-strong hover:text-ink"
                          }`}
                        >
                          <span className="body-4 mb-tabular font-mono text-ink">{pack.priceIdr}</span>
                          <span className="caption-5 text-ink-muted">{pack.credits}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-4 rounded-xl border border-line bg-elevated p-4">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="title-4 text-ink">Paket {selectedPack.name}</span>
                      <span className="heading-6 mb-tabular font-mono text-accent">
                        {selectedPack.priceIdr}
                      </span>
                    </div>
                    <p className="caption-2 mt-1 text-ink-secondary">{selectedPack.estimate}</p>
                  </div>

                  <ul className="mt-6 space-y-3">
                    {HOME_CONTENT.pricing.payg.rules.map((rule) => (
                      <li key={rule} className="body-6 flex items-start gap-2.5 text-ink-secondary">
                        <Check size={16} weight="bold" className="mt-0.5 shrink-0 text-accent" />
                        <span>{rule}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenStudio()}
                  className="button-sm mt-8 flex min-h-[44px] w-full items-center justify-center rounded-lg border border-line-strong bg-elevated px-4 py-2 text-ink transition-colors duration-300 hover:border-accent active:scale-[0.98]"
                >
                  {HOME_CONTENT.pricing.payg.cta}
                </button>
              </div>

              {/* Track 2: Studio Pass */}
              <div
                data-reveal=""
                className="flex flex-col justify-between rounded-2xl border border-line-strong bg-surface p-6 sm:p-8"
              >
                <div>
                  <h3 className="heading-5 text-ink">{HOME_CONTENT.pricing.pass.title}</h3>
                  <p className="body-6 mt-2 min-h-[40px] text-ink-secondary">
                    {HOME_CONTENT.pricing.pass.subtitle}
                  </p>

                  <div
                    role="radiogroup"
                    aria-label="Pilihan paket Studio Pass"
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
                          className={`flex min-h-[56px] flex-col items-start justify-center rounded-lg border px-3 py-2 text-left transition-colors duration-300 ${
                            active
                              ? "border-accent bg-accent-soft text-ink"
                              : "border-line bg-elevated text-ink-secondary hover:border-line-strong hover:text-ink"
                          }`}
                        >
                          <span className="body-4 text-ink">{tier.name}</span>
                          <span className="caption-5 mb-tabular font-mono text-ink-muted">
                            {tier.priceIdr}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-4 rounded-xl border border-line bg-elevated p-4">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="title-4 text-ink">Studio Pass {selectedTier.name}</span>
                      <span className="heading-6 mb-tabular font-mono text-accent">
                        {selectedTier.priceIdr}
                        <span className="caption-5 ml-1 font-sans text-ink-muted">/ bln</span>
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
                        <Check size={16} weight="bold" className="mt-0.5 shrink-0 text-accent" />
                        <span>{rule}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenStudio()}
                  className="button-sm mt-8 flex min-h-[44px] w-full items-center justify-center rounded-lg bg-accent px-4 py-2 text-white transition-all duration-300 hover:bg-accent-hover active:scale-[0.98]"
                >
                  {HOME_CONTENT.pricing.pass.cta}
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* FAQ ACCORDION (Real Indonesian Creator Questions) */}
        <section id="faq" className="px-4 py-20 sm:px-6 sm:py-24">
          <div className="mx-auto max-w-3xl">
            <h2 className="heading-3 text-center text-ink">{HOME_CONTENT.faq.heading}</h2>

            <div className="mt-10 flex flex-col gap-3">
              {HOME_CONTENT.faq.items.map((item) => {
                const isOpen = openFaqId === item.id;
                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-line bg-surface"
                  >
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaqId(isOpen ? "" : item.id)}
                      className="title-3 flex min-h-[56px] w-full items-center justify-between gap-4 px-5 py-4 text-left text-ink"
                    >
                      <span>{item.question}</span>
                      <CaretDown
                        size={18}
                        weight="regular"
                        className={`shrink-0 text-ink-secondary transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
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

        {/* FINAL CTA */}
        <section className="px-4 py-20 sm:px-6 sm:py-24">
          <div className="mx-auto flex max-w-7xl flex-col items-center rounded-2xl border border-line bg-surface px-6 py-16 text-center sm:px-12">
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl border border-line bg-elevated text-accent">
              <VideoCamera size={24} weight="regular" />
            </div>
            <h2 className="heading-3 mt-6 max-w-[680px] text-ink">
              {HOME_CONTENT.finalCta.heading}
            </h2>
            <p className="body-3 mt-4 max-w-[560px] text-ink-secondary">
              {HOME_CONTENT.finalCta.subheading}
            </p>
            <button
              type="button"
              onClick={() => onOpenStudio()}
              className="button-md mt-8 inline-flex min-h-[48px] items-center justify-center rounded-xl bg-accent px-6 py-3 text-white transition-all duration-300 hover:bg-accent-hover active:scale-[0.98]"
            >
              {HOME_CONTENT.finalCta.cta}
            </button>
          </div>
        </section>
      </main>

      {/* FOOTER (Complete B10 links with working Legal Dialogs — zero dead # links) */}
      <footer className="border-t border-line px-4 py-10 sm:px-6">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2.5">
            <BrandMark size={18} />
            <span className="caption-2 text-ink-muted">{HOME_CONTENT.footer.copyright}</span>
          </div>

          <div className="flex flex-wrap items-center gap-6">
            <button
              type="button"
              onClick={() => setLegalDialog("privacy")}
              className="caption-2 text-ink-secondary hover:text-ink"
            >
              Kebijakan Privasi
            </button>
            <button
              type="button"
              onClick={() => setLegalDialog("terms")}
              className="caption-2 text-ink-secondary hover:text-ink"
            >
              Ketentuan Layanan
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

      {/* Working Privacy / Terms Modal */}
      <Dialog.Root open={legalDialog !== null} onOpenChange={(o) => !o && setLegalDialog(null)}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/70" />
          <Dialog.Content
            className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-line-strong bg-surface p-6 text-ink"
            style={{ boxShadow: "var(--mb-modal-shadow)" }}
          >
            <div className="flex items-center justify-between">
              <Dialog.Title className="heading-6 text-ink">
                {legalDialog === "privacy" ? "Kebijakan Privasi" : "Ketentuan Layanan"}
              </Dialog.Title>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Tutup dialog"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-ink-secondary hover:bg-elevated hover:text-ink"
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
