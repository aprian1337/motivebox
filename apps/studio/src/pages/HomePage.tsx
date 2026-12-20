import React, { useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Player, type PlayerRef } from "@remotion/player";
import {
  ArrowRight,
  CaretDown,
  Check,
  Desktop,
  Lightbulb,
  List,
  MonitorPlay,
  Moon,
  PaperPlaneTilt,
  Pause,
  Play,
  SlidersHorizontal,
  Sun,
  X,
} from "@phosphor-icons/react";
import {
  MotiveboxComposition,
  calculateDurationInFrames,
} from "@motivebox/compositions";
import { BrandMark } from "../components/BrandMark.js";
import { HOME_CONTENT } from "../content/homeContent.js";
import { DEFAULT_BGM_ASSET_URLS } from "../lib/audioCatalog.js";
import { STARTER_SCENE_DOCUMENT } from "../lib/sampleProject.js";
import { scrollToTarget, startScroll, watchReveals } from "../lib/scrollEngine.js";
import type { ResolvedTheme, ThemePreference } from "../lib/useTheme.js";

interface HomePageProps {
  themePreference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  onCycleTheme: () => void;
  onOpenStudio: () => void;
}

const TOTAL_FRAMES = calculateDurationInFrames(STARTER_SCENE_DOCUMENT);
const FPS = STARTER_SCENE_DOCUMENT.canvas.fps;

const WORKFLOW_ICONS = {
  imagine: Lightbulb,
  create: MonitorPlay,
  refine: SlidersHorizontal,
  deliver: PaperPlaneTilt,
} as const;

export const HomePage: React.FC<HomePageProps> = ({
  themePreference,
  resolvedTheme,
  onCycleTheme,
  onOpenStudio,
}) => {
  const pageRef = useRef<HTMLDivElement | null>(null);
  const heroPlayerRef = useRef<PlayerRef | null>(null);

  const [heroPlaying, setHeroPlaying] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeCapabilityId, setActiveCapabilityId] = useState<
    "identity" | "captions" | "coeditor" | "mastering"
  >("identity");
  const [selectedPackId, setSelectedPackId] = useState(HOME_CONTENT.pricing.payg.packs[1].id);
  const [selectedTierId, setSelectedTierId] = useState(HOME_CONTENT.pricing.pass.tiers[1].id);
  const [openFaqId, setOpenFaqId] = useState<string>(HOME_CONTENT.faq.items[0].id);
  const [legalDialog, setLegalDialog] = useState<"privacy" | "terms" | null>(null);

  useEffect(() => {
    const stopScroll = startScroll();
    const stopReveals = watchReveals(pageRef.current ?? document);
    return () => {
      stopReveals();
      stopScroll();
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

  const themeLabel =
    themePreference === "system"
      ? `Theme: System (${resolvedTheme})`
      : themePreference === "dark"
        ? "Theme: Dark"
        : "Theme: Light";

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
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[60] focus:rounded-full focus:bg-accent focus:px-4 focus:py-2 focus:text-white"
      >
        Skip to main content
      </a>

      {/* Selective Glass Top Navigation */}
      <header
        className="fixed inset-x-0 top-0 z-50 border-b border-line"
        style={{
          backgroundColor: "var(--mb-nav-glass)",
          backdropFilter: "blur(14px)",
          WebkitBackdropFilter: "blur(14px)",
        }}
      >
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-5 sm:px-8">
          <div className="flex items-center gap-10">
            <a
              href="#top"
              onClick={(e) => {
                e.preventDefault();
                scrollToTarget(0);
              }}
              className="inline-flex min-h-[44px] items-center gap-2.5 text-ink no-underline"
            >
              <BrandMark size={22} />
              <span className="text-[15px] font-bold tracking-[0.06em] text-ink">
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
                  className="text-sm font-medium text-ink-secondary transition-colors duration-200 hover:text-ink"
                >
                  {link.label}
                </a>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onCycleTheme}
              title={themeLabel}
              aria-label={themeLabel}
              className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-line bg-surface text-ink-secondary transition-colors duration-200 hover:border-line-strong hover:text-ink md:h-9 md:w-9"
            >
              {themePreference === "system" ? (
                <Desktop size={17} />
              ) : resolvedTheme === "dark" ? (
                <Sun size={17} />
              ) : (
                <Moon size={17} />
              )}
            </button>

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
              className="mb-cta-primary hidden h-9 items-center gap-1.5 rounded-full px-4 text-sm md:inline-flex"
            >
              <span>{HOME_CONTENT.nav.primaryCta}</span>
              <ArrowRight size={15} weight="bold" />
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
              aria-expanded={mobileMenuOpen}
              className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-line bg-surface text-ink md:hidden"
            >
              {mobileMenuOpen ? <X size={19} /> : <List size={19} />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="border-t border-line bg-surface px-5 py-5 md:hidden">
            <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
              {HOME_CONTENT.nav.links.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={(e) => {
                    e.preventDefault();
                    setMobileMenuOpen(false);
                    scrollToTarget(link.href);
                  }}
                  className="flex min-h-[44px] items-center rounded-lg px-3 text-base font-medium text-ink-secondary hover:bg-elevated hover:text-ink"
                >
                  {link.label}
                </a>
              ))}
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenStudio();
                }}
                className="mb-cta-primary mt-3 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full px-5 text-sm"
              >
                <span>{HOME_CONTENT.nav.primaryCta}</span>
                <ArrowRight size={15} weight="bold" />
              </button>
            </nav>
          </div>
        )}
      </header>

      <main id="main-content">
        {/* HERO SECTION — "Make ideas move." + Layered Perspective Floating Media Frames */}
        <section id="top" className="mb-hero-bg relative overflow-hidden pt-28 pb-16 sm:pt-36 sm:pb-24">
          <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-12 px-5 sm:px-8 lg:grid-cols-12 lg:gap-8">
            {/* Left Editorial Column */}
            <div className="lg:col-span-5">
              <h1 className="text-[clamp(2.85rem,5.4vw,4.5rem)] font-bold leading-[1.03] tracking-[-0.035em] text-ink">
                {HOME_CONTENT.hero.headlineTop}
                <br />
                <span className="text-accent">{HOME_CONTENT.hero.headlineAccent}</span>
              </h1>

              <p className="mt-6 max-w-[44ch] text-base leading-[1.65] text-ink-secondary sm:text-[1.0625rem]">
                {HOME_CONTENT.hero.subcopy}
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3.5">
                <button
                  type="button"
                  onClick={onOpenStudio}
                  className="mb-cta-primary inline-flex min-h-[46px] items-center gap-2 rounded-full px-6 text-sm"
                >
                  <span>{HOME_CONTENT.hero.primaryCta}</span>
                  <ArrowRight size={16} weight="bold" />
                </button>

                <button
                  type="button"
                  onClick={onOpenStudio}
                  className="inline-flex min-h-[46px] items-center gap-2 rounded-full border border-line-strong bg-surface/80 px-5 text-sm font-medium text-ink transition-colors duration-200 hover:border-accent hover:bg-elevated"
                >
                  <span>{HOME_CONTENT.hero.secondaryCta}</span>
                  <Play size={14} weight="fill" className="text-accent" />
                </button>
              </div>
            </div>

            {/* Right Perspective Layered Scene Showcase (Real Remotion Frames + Selective Glass Overlay) */}
            <div className="relative flex items-center justify-center lg:col-span-7">
              <div className="relative flex w-full max-w-[600px] items-center justify-center py-6">
                {/* Back-Left Perspective Frame */}
                <div
                  aria-hidden="true"
                  className="hidden w-[180px] -translate-x-4 -rotate-6 overflow-hidden rounded-2xl border border-line-strong bg-surface p-1.5 opacity-80 shadow-lg sm:block"
                >
                  <div className="overflow-hidden rounded-xl bg-black">
                    <Player
                      component={MotiveboxComposition}
                      inputProps={{
                        document: STARTER_SCENE_DOCUMENT,
                        assetUrls: DEFAULT_BGM_ASSET_URLS,
                      }}
                      initialFrame={125}
                      durationInFrames={TOTAL_FRAMES}
                      compositionWidth={STARTER_SCENE_DOCUMENT.canvas.width}
                      compositionHeight={STARTER_SCENE_DOCUMENT.canvas.height}
                      fps={FPS}
                      controls={false}
                      style={{ width: "100%", aspectRatio: "9 / 16", display: "block", pointerEvents: "none" }}
                    />
                  </div>
                </div>

                {/* Primary Center Live Interactive Frame */}
                <div
                  className="relative z-10 w-[240px] shrink-0 overflow-hidden rounded-2xl border-2 border-accent/60 bg-surface p-2 sm:w-[260px]"
                  style={{ boxShadow: "var(--mb-shadow-md)" }}
                >
                  <div className="overflow-hidden rounded-xl bg-black">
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
                      style={{ width: "100%", aspectRatio: "9 / 16", display: "block" }}
                    />
                  </div>
                </div>

                {/* Back-Right Perspective Frame */}
                <div
                  aria-hidden="true"
                  className="hidden w-[180px] translate-x-4 rotate-6 overflow-hidden rounded-2xl border border-line-strong bg-surface p-1.5 opacity-80 shadow-lg sm:block"
                >
                  <div className="overflow-hidden rounded-xl bg-black">
                    <Player
                      component={MotiveboxComposition}
                      inputProps={{
                        document: STARTER_SCENE_DOCUMENT,
                        assetUrls: DEFAULT_BGM_ASSET_URLS,
                      }}
                      initialFrame={295}
                      durationInFrames={TOTAL_FRAMES}
                      compositionWidth={STARTER_SCENE_DOCUMENT.canvas.width}
                      compositionHeight={STARTER_SCENE_DOCUMENT.canvas.height}
                      fps={FPS}
                      controls={false}
                      style={{ width: "100%", aspectRatio: "9 / 16", display: "block", pointerEvents: "none" }}
                    />
                  </div>
                </div>

                {/* Selective Frosted-Glass Floating Play Control (matches attached reference) */}
                <button
                  type="button"
                  onClick={handleToggleHeroPlay}
                  aria-label={heroPlaying ? "Pause live hero preview" : "Play live hero preview"}
                  className="mb-glass absolute right-4 bottom-8 z-20 flex h-16 w-16 items-center justify-center rounded-2xl text-accent transition-transform duration-200 hover:scale-105 active:scale-95 sm:right-6"
                  style={{ boxShadow: "var(--mb-shadow-sm)" }}
                >
                  {heroPlaying ? <Pause size={24} weight="fill" /> : <Play size={24} weight="fill" />}
                </button>
              </div>
            </div>
          </div>

          {/* HORIZONTAL 4-STAGE WORKFLOW STRIP: Imagine -> Create -> Refine -> Deliver */}
          <div id="workflow" className="mx-auto mt-16 max-w-7xl scroll-mt-24 px-5 sm:px-8">
            <div className="grid grid-cols-1 gap-6 border-y border-line py-8 sm:grid-cols-2 lg:grid-cols-4">
              {HOME_CONTENT.workflow.map((stage, idx) => {
                const Icon = WORKFLOW_ICONS[stage.id];
                return (
                  <div key={stage.id} className="flex items-center justify-between gap-4">
                    <div className="flex items-start gap-3.5">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
                        <Icon size={20} weight="regular" />
                      </div>
                      <div>
                        <h2 className="text-base font-semibold text-ink">{stage.title}</h2>
                        <p className="mt-0.5 text-sm text-ink-secondary">{stage.subtitle}</p>
                      </div>
                    </div>
                    {idx < HOME_CONTENT.workflow.length - 1 && (
                      <ArrowRight
                        size={16}
                        aria-hidden="true"
                        className="hidden shrink-0 text-ink-muted lg:block"
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* FEATURED WORK + FLEXIBLE CREDITS BAND ("Create without limits") */}
        <section id="featured" className="scroll-mt-24 py-16 sm:py-24">
          <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-8 px-5 sm:px-8 lg:grid-cols-12">
            {/* Left Copy */}
            <div className="lg:col-span-3" data-reveal="">
              <h2 className="text-2xl font-bold tracking-[-0.02em] text-ink sm:text-3xl">
                {HOME_CONTENT.featured.heading}
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
                {HOME_CONTENT.featured.subcopy}
              </p>
            </div>

            {/* Center 3 Live Scene Thumbnails */}
            <div className="grid grid-cols-3 gap-3 sm:gap-4 lg:col-span-6">
              {HOME_CONTENT.featured.pieces.map((piece, idx) => (
                <button
                  key={piece.id}
                  type="button"
                  onClick={onOpenStudio}
                  data-reveal=""
                  style={{ ["--i" as string]: idx }}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-line bg-surface p-1.5 text-left transition-all duration-300 hover:-translate-y-1 hover:border-accent"
                >
                  <div className="overflow-hidden rounded-xl bg-black">
                    <Player
                      component={MotiveboxComposition}
                      inputProps={{
                        document: STARTER_SCENE_DOCUMENT,
                        assetUrls: DEFAULT_BGM_ASSET_URLS,
                      }}
                      initialFrame={piece.previewFrame}
                      durationInFrames={TOTAL_FRAMES}
                      compositionWidth={STARTER_SCENE_DOCUMENT.canvas.width}
                      compositionHeight={STARTER_SCENE_DOCUMENT.canvas.height}
                      fps={FPS}
                      controls={false}
                      style={{ width: "100%", aspectRatio: "9 / 13", display: "block", pointerEvents: "none" }}
                    />
                  </div>
                  <div className="mt-2 px-1.5 pb-1">
                    <div className="truncate text-xs font-semibold text-ink">{piece.title}</div>
                    <div className="truncate text-[11px] text-ink-muted">{piece.tag}</div>
                  </div>
                </button>
              ))}
            </div>

            {/* Right Flexible Credits Ocean Highlight Card */}
            <div
              data-reveal=""
              className="mb-featured-panel flex h-full flex-col justify-between rounded-2xl border border-line-strong p-6 lg:col-span-3"
            >
              <div>
                <p className="text-lg font-semibold leading-snug text-ink">
                  {HOME_CONTENT.featured.planCardHeading}
                </p>
                <p className="mt-2 text-xs leading-relaxed text-ink-secondary">
                  Top up via QRIS with zero monthly commitment, or connect your own keys on Studio Pass.
                </p>
              </div>
              <a
                href="#pricing"
                onClick={(e) => {
                  e.preventDefault();
                  scrollToTarget("#pricing");
                }}
                className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-accent hover:underline"
              >
                <span>{HOME_CONTENT.featured.planCardCta}</span>
                <ArrowRight size={15} weight="bold" />
              </a>
            </div>
          </div>
        </section>

        {/* REAL CAPABILITIES SECTION */}
        <section className="border-t border-line py-20 sm:py-28">
          <div className="mx-auto max-w-7xl px-5 sm:px-8">
            <div className="max-w-2xl" data-reveal="">
              <h2 className="text-[clamp(1.75rem,3vw,2.5rem)] font-bold tracking-[-0.025em] text-ink">
                {HOME_CONTENT.capabilities.heading}
              </h2>
              <p className="mt-3 text-base leading-relaxed text-ink-secondary">
                {HOME_CONTENT.capabilities.subcopy}
              </p>
            </div>

            <div className="mt-12 grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
              <div className="flex flex-col gap-3 lg:col-span-5">
                {HOME_CONTENT.capabilities.items.map((item) => {
                  const active = item.id === activeCapabilityId;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveCapabilityId(item.id)}
                      className={`w-full rounded-2xl border p-5 text-left transition-colors duration-200 ${
                        active
                          ? "border-accent bg-surface"
                          : "border-line bg-transparent hover:border-line-strong hover:bg-surface/60"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className={`font-mono text-xs font-semibold ${
                            active ? "text-accent" : "text-ink-muted"
                          }`}
                        >
                          {item.number}
                        </span>
                        <span className="text-base font-semibold text-ink">{item.title}</span>
                      </div>
                      <p className="mt-1.5 text-sm text-ink-secondary">{item.summary}</p>
                      {active && (
                        <p className="mt-3 border-t border-line pt-3 text-xs leading-relaxed text-ink-muted">
                          {item.detail}
                        </p>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Contextual Interactive Preview Panel */}
              <div className="rounded-2xl border border-line-strong bg-surface p-6 sm:p-8 lg:col-span-7">
                {activeCapabilityId === "identity" && (
                  <div className="space-y-5">
                    <div className="flex items-center justify-between border-b border-line pb-4">
                      <div>
                        <span className="font-mono text-xs text-accent">PROJECT IDENTITY</span>
                        <h3 className="mt-1 text-xl font-semibold text-ink">Locked Channel Bible</h3>
                      </div>
                      <span className="rounded-full bg-accent-soft px-3 py-1 font-mono text-xs text-accent">
                        Versioned
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div className="rounded-xl border border-line bg-elevated p-4">
                        <span className="text-xs text-ink-muted">Character Bible</span>
                        <p className="mt-1 text-sm font-semibold text-ink">Consistent Cast & Sprites</p>
                        <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
                          Lock character traits, expressions, and framing across every episode in a channel.
                        </p>
                      </div>
                      <div className="rounded-xl border border-line bg-elevated p-4">
                        <span className="text-xs text-ink-muted">Visual Style Tokens</span>
                        <div className="mt-3 flex items-center gap-2">
                          <span className="h-7 w-7 rounded-lg border border-line bg-[#050D1A]" />
                          <span className="h-7 w-7 rounded-lg border border-line bg-[#0284C7]" />
                          <span className="h-7 w-7 rounded-lg border border-line bg-[#22D3EE]" />
                          <span className="h-7 w-7 rounded-lg border border-line bg-[#F6FAFF]" />
                        </div>
                        <p className="mt-2 font-mono text-[11px] text-ink-secondary">
                          WCAG AA contrast checked
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {activeCapabilityId === "captions" && (
                  <div className="space-y-5">
                    <div className="flex items-center justify-between border-b border-line pb-4">
                      <div>
                        <span className="font-mono text-xs text-accent">TIMED CAPTIONS</span>
                        <h3 className="mt-1 text-xl font-semibold text-ink">Word Highlight & Safe Zones</h3>
                      </div>
                      <span className="rounded-full bg-accent-soft px-3 py-1 font-mono text-xs text-accent">
                        300px Safe Margin
                      </span>
                    </div>
                    <div className="flex flex-col items-center justify-center rounded-xl border border-line bg-[#050D1A] px-6 py-12 text-center">
                      <div className="flex flex-wrap items-center justify-center gap-2 text-2xl font-semibold text-white">
                        <span>Make</span>
                        <span className="rounded-lg bg-[#22D3EE] px-2.5 py-0.5 text-[#041322]">
                          ideas
                        </span>
                        <span>move</span>
                        <span>faster</span>
                      </div>
                      <p className="mt-5 font-mono text-xs text-[#94ADC9]">
                        Inline transcript editing · TikTok, Reels & Shorts safe overlays
                      </p>
                    </div>
                  </div>
                )}

                {activeCapabilityId === "coeditor" && (
                  <div className="space-y-5">
                    <div className="flex items-center justify-between border-b border-line pb-4">
                      <div>
                        <span className="font-mono text-xs text-accent">CMD+K CO-EDITOR</span>
                        <h3 className="mt-1 text-xl font-semibold text-ink">Dry-Run JSON Patches</h3>
                      </div>
                      <span className="rounded-full border border-line bg-elevated px-3 py-1 font-mono text-xs text-ink-secondary">
                        Instant Undo
                      </span>
                    </div>
                    <div className="rounded-xl border border-line bg-inset p-4 font-mono text-xs leading-relaxed text-ink-secondary">
                      <div className="text-ink">&gt; Highlight key words and tighten hook duration to 3.0s</div>
                      <div className="mt-3 space-y-1.5 border-t border-line pt-3">
                        <div className="text-ok">+ captions.style = &quot;word_highlight_pill&quot;</div>
                        <div className="text-ok">+ scenes[0].duration_ms = 3000</div>
                      </div>
                    </div>
                  </div>
                )}

                {activeCapabilityId === "mastering" && (
                  <div className="space-y-5">
                    <div className="flex items-center justify-between border-b border-line pb-4">
                      <div>
                        <span className="font-mono text-xs text-accent">MASTERING PIPELINE</span>
                        <h3 className="mt-1 text-xl font-semibold text-ink">Broadcast Loudness MP4</h3>
                      </div>
                      <span className="rounded-full bg-ok/15 px-3 py-1 font-mono text-xs text-ok">
                        -14.0 LUFS
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-3">
                      <div className="rounded-xl border border-line bg-elevated p-4">
                        <span className="text-xs text-ink-muted">Resolution</span>
                        <p className="mt-1 font-mono text-sm font-semibold text-ink">1080x1920</p>
                      </div>
                      <div className="rounded-xl border border-line bg-elevated p-4">
                        <span className="text-xs text-ink-muted">Frame Rate</span>
                        <p className="mt-1 font-mono text-sm font-semibold text-ink">30 fps</p>
                      </div>
                      <div className="rounded-xl border border-line bg-elevated p-4">
                        <span className="text-xs text-ink-muted">Deployment</span>
                        <p className="mt-1 font-mono text-sm font-semibold text-ink">Local / Cloud</p>
                      </div>
                    </div>
                  </div>
                )}

                <div className="mt-6 flex justify-end">
                  <button
                    type="button"
                    onClick={onOpenStudio}
                    className="mb-cta-primary inline-flex min-h-[42px] items-center gap-2 rounded-full px-5 text-sm"
                  >
                    <span>Open in Studio</span>
                    <ArrowRight size={15} weight="bold" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* PRICING SECTION (Preserves PAYG QRIS Credits + Studio Pass Commercial Model) */}
        <section id="pricing" className="scroll-mt-24 border-t border-line py-20 sm:py-28">
          <div className="mx-auto max-w-7xl px-5 sm:px-8">
            <div className="max-w-2xl" data-reveal="">
              <h2 className="text-[clamp(1.75rem,3vw,2.5rem)] font-bold tracking-[-0.025em] text-ink">
                {HOME_CONTENT.pricing.heading}
              </h2>
              <p className="mt-3 text-base leading-relaxed text-ink-secondary">
                {HOME_CONTENT.pricing.subcopy}
              </p>
            </div>

            <div className="mt-12 grid grid-cols-1 gap-6 lg:grid-cols-2">
              {/* Track 1: PAYG QRIS Credits */}
              <div className="flex flex-col justify-between rounded-2xl border border-line bg-surface p-6 sm:p-8">
                <div>
                  <h3 className="text-2xl font-bold text-ink">{HOME_CONTENT.pricing.payg.title}</h3>
                  <p className="mt-2 min-h-[40px] text-sm text-ink-secondary">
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
                          className={`flex min-h-[56px] flex-col items-start justify-center rounded-xl border px-3 py-2 text-left transition-colors duration-200 ${
                            active
                              ? "border-accent bg-accent-soft text-ink"
                              : "border-line bg-elevated text-ink-secondary hover:border-line-strong hover:text-ink"
                          }`}
                        >
                          <span className="mb-tabular font-mono text-xs font-semibold text-ink">
                            {pack.priceIdr}
                          </span>
                          <span className="text-[11px] text-ink-muted">{pack.credits}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-4 rounded-xl border border-line bg-elevated p-4">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-sm font-semibold text-ink">{selectedPack.name} Pack</span>
                      <span className="mb-tabular font-mono text-lg font-bold text-accent">
                        {selectedPack.priceIdr}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-ink-secondary">{selectedPack.estimate}</p>
                  </div>

                  <ul className="mt-6 space-y-3">
                    {HOME_CONTENT.pricing.payg.rules.map((rule) => (
                      <li key={rule} className="flex items-start gap-2.5 text-sm text-ink-secondary">
                        <Check size={16} weight="bold" className="mt-0.5 shrink-0 text-accent" />
                        <span>{rule}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={onOpenStudio}
                  className="mt-8 flex min-h-[46px] w-full items-center justify-center rounded-full border border-line-strong bg-elevated px-5 text-sm font-semibold text-ink transition-colors duration-200 hover:border-accent"
                >
                  {HOME_CONTENT.pricing.payg.cta}
                </button>
              </div>

              {/* Track 2: Studio Pass */}
              <div className="flex flex-col justify-between rounded-2xl border border-line-strong bg-surface p-6 sm:p-8">
                <div>
                  <h3 className="text-2xl font-bold text-ink">{HOME_CONTENT.pricing.pass.title}</h3>
                  <p className="mt-2 min-h-[40px] text-sm text-ink-secondary">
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
                          className={`flex min-h-[56px] flex-col items-start justify-center rounded-xl border px-3 py-2 text-left transition-colors duration-200 ${
                            active
                              ? "border-accent bg-accent-soft text-ink"
                              : "border-line bg-elevated text-ink-secondary hover:border-line-strong hover:text-ink"
                          }`}
                        >
                          <span className="text-xs font-semibold text-ink">{tier.name}</span>
                          <span className="mb-tabular font-mono text-[11px] text-ink-muted">
                            {tier.priceIdr}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-4 rounded-xl border border-line bg-elevated p-4">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-sm font-semibold text-ink">{selectedTier.name}</span>
                      <span className="mb-tabular font-mono text-lg font-bold text-accent">
                        {selectedTier.priceIdr}
                        <span className="ml-1 font-sans text-xs font-normal text-ink-muted">/ mo</span>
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
                      <li key={rule} className="flex items-start gap-2.5 text-sm text-ink-secondary">
                        <Check size={16} weight="bold" className="mt-0.5 shrink-0 text-accent" />
                        <span>{rule}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={onOpenStudio}
                  className="mb-cta-primary mt-8 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full px-5 text-sm"
                >
                  <span>{HOME_CONTENT.pricing.pass.cta}</span>
                  <ArrowRight size={15} weight="bold" />
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* FAQ ACCORDION */}
        <section id="faq" className="scroll-mt-24 border-t border-line py-20 sm:py-24">
          <div className="mx-auto max-w-3xl px-5 sm:px-8">
            <h2 className="text-center text-2xl font-bold tracking-[-0.02em] text-ink sm:text-3xl">
              {HOME_CONTENT.faq.heading}
            </h2>
            <div className="mt-10 flex flex-col gap-3">
              {HOME_CONTENT.faq.items.map((item) => {
                const isOpen = openFaqId === item.id;
                return (
                  <div key={item.id} className="rounded-2xl border border-line bg-surface">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaqId(isOpen ? "" : item.id)}
                      className="flex min-h-[56px] w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-semibold text-ink sm:text-base"
                    >
                      <span>{item.question}</span>
                      <CaretDown
                        size={18}
                        className={`shrink-0 text-ink-secondary transition-transform duration-200 ${
                          isOpen ? "rotate-180" : ""
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div className="border-t border-line px-5 py-4 text-sm leading-relaxed text-ink-secondary">
                        {item.answer}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* CLOSING CTA */}
        <section className="px-5 py-20 sm:px-8 sm:py-28">
          <div className="mb-featured-panel mx-auto flex max-w-5xl flex-col items-center rounded-3xl border border-line-strong px-6 py-16 text-center sm:px-12">
            <h2 className="text-3xl font-bold tracking-[-0.03em] text-ink sm:text-5xl">
              {HOME_CONTENT.closing.heading}
            </h2>
            <p className="mt-4 max-w-xl text-base text-ink-secondary">
              {HOME_CONTENT.closing.subcopy}
            </p>
            <button
              type="button"
              onClick={onOpenStudio}
              className="mb-cta-primary mt-8 inline-flex min-h-[48px] items-center gap-2 rounded-full px-7 text-sm"
            >
              <span>{HOME_CONTENT.closing.cta}</span>
              <ArrowRight size={16} weight="bold" />
            </button>
          </div>
        </section>
      </main>

      {/* FOOTER */}
      <footer className="border-t border-line px-5 py-10 sm:px-8">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2.5">
            <BrandMark size={18} />
            <span className="text-xs font-medium text-ink-muted">
              {HOME_CONTENT.footer.copyright}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-xs">
            <button
              type="button"
              onClick={() => setLegalDialog("privacy")}
              className="text-ink-secondary hover:text-ink"
            >
              Privacy Policy
            </button>
            <button
              type="button"
              onClick={() => setLegalDialog("terms")}
              className="text-ink-secondary hover:text-ink"
            >
              Terms of Service
            </button>
            <button
              type="button"
              onClick={onOpenStudio}
              className="font-semibold text-accent hover:underline"
            >
              Motivebox Studio
            </button>
          </div>
        </div>
      </footer>

      <Dialog.Root open={legalDialog !== null} onOpenChange={(o) => !o && setLegalDialog(null)}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/70" />
          <Dialog.Content
            className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-line-strong bg-surface p-6 text-ink"
            style={{ boxShadow: "var(--mb-modal-shadow)" }}
          >
            <div className="flex items-center justify-between">
              <Dialog.Title className="text-lg font-semibold text-ink">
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
