import React, { useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Player, type PlayerRef } from "@remotion/player";
import {
  ArrowRight,
  CaretDown,
  Check,
  Coins,
  Desktop,
  Lightbulb,
  Lightning,
  List,
  MonitorPlay,
  Moon,
  PaperPlaneTilt,
  Pause,
  Play,
  ShieldCheck,
  SlidersHorizontal,
  Sparkle,
  Sun,
  X,
} from "@phosphor-icons/react";
import {
  MotiveboxComposition,
  calculateDurationInFrames,
} from "@motivebox/compositions";
import { BrandMark } from "../components/BrandMark.js";
import { ErrorBoundary } from "../components/ErrorBoundary.js";
import { StaticSceneCard, type StaticSceneVariant } from "../components/StaticSceneCard.js";
import { HOME_CONTENT } from "../content/homeContent.js";
import { DEFAULT_BGM_ASSET_URLS } from "../lib/audioCatalog.js";
import { STARTER_SCENE_DOCUMENT } from "../lib/sampleProject.js";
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
  const [pricingMode, setPricingMode] = useState<"monthly" | "yearly" | "payg">("yearly");
  const [openFaqId, setOpenFaqId] = useState<string>(HOME_CONTENT.faq.items[0].id);
  const [legalDialog, setLegalDialog] = useState<"privacy" | "terms" | null>(null);

  useEffect(() => {
    const stopReveals = watchReveals(pageRef.current ?? document);
    return () => {
      stopReveals();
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
        className="mb-home-nav fixed inset-x-0 top-0 z-50 border-b border-line"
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
                scrollToSection(0);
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
                    scrollToSection(link.href);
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
                    scrollToSection(link.href);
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
        {/* HERO SECTION: "Make ideas move." + layered product frames */}
        <section id="top" className="mb-hero-bg relative overflow-hidden pt-28 pb-16 sm:pt-36 sm:pb-24">
          <div className="mb-home-hero-layout mx-auto grid max-w-7xl grid-cols-1 items-center gap-12 px-5 sm:px-8 lg:grid-cols-12 lg:gap-8">
            {/* Left Editorial Column */}
            <div className="mb-home-hero-copy lg:col-span-5">
              <div className="mb-home-eyebrow"><span className="mb-home-eyebrow-dot" /> SHORT-FORM EXPLAINER WORKFLOW</div>
              <h1 className="mb-home-display text-[clamp(2.85rem,5.4vw,4.5rem)] font-bold leading-[1.03] tracking-[-0.035em] text-ink">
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
                  onClick={() => scrollToSection("#workflow")}
                  className="inline-flex min-h-[46px] items-center gap-2 rounded-full border border-line-strong bg-surface/80 px-5 text-sm font-medium text-ink transition-colors duration-200 hover:border-accent hover:bg-elevated"
                >
                  <span>{HOME_CONTENT.hero.secondaryCta}</span>
                  <Play size={14} weight="fill" className="text-accent" />
                </button>
              </div>
            </div>

            {/* Right Perspective Layered Scene Showcase (Real Remotion Frames + Selective Glass Overlay) */}
            <div className="mb-home-showcase relative flex items-center justify-center lg:col-span-7">
              <div className="mb-home-showcase-stage relative flex w-full max-w-[600px] items-center justify-center py-6">
                {/* Back-Left Perspective Frame */}
                <div
                  aria-hidden="true"
                  className="mb-home-side-frame mb-home-side-frame-left hidden w-[180px] -translate-x-4 -rotate-6 overflow-hidden rounded-2xl border border-line-strong bg-surface p-1.5 opacity-85 shadow-lg sm:block"
                >
                  <img
                    src="https://images.unsplash.com/photo-1781127445209-f02336fa36a0?auto=format&fit=crop&fm=jpg&ixlib=rb-4.1.0&q=72&w=1000"
                    alt=""
                    loading="eager"
                    decoding="async"
                    className="mb-home-film-still block aspect-[9/16] w-full object-cover"
                  />
                </div>

                {/* Primary Center Live Interactive Frame (ONLY 1 @remotion/player on Homepage) */}
                <div
                  className="mb-home-main-frame relative z-10 w-[240px] shrink-0 overflow-hidden rounded-2xl border-2 border-accent/60 bg-surface p-2 sm:w-[260px]"
                  style={{ boxShadow: "var(--mb-shadow-md)" }}
                >
                  <div className="overflow-hidden rounded-xl bg-black">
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
                </div>

                {/* Back-Right Perspective Frame */}
                <div
                  aria-hidden="true"
                  className="mb-home-side-frame mb-home-side-frame-right hidden w-[180px] translate-x-4 rotate-6 overflow-hidden rounded-2xl border border-line-strong bg-surface p-1.5 opacity-85 shadow-lg sm:block"
                >
                  <StaticSceneCard variant="stat" />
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
          <div id="workflow" className="mb-home-workflow mx-auto mt-16 max-w-7xl scroll-mt-24 px-5 sm:px-8">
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
        <section id="featured" className="mb-home-featured scroll-mt-24 py-16 sm:py-24">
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

            {/* Center 3 Lightweight Scene Thumbnails */}
            <div className="grid grid-cols-3 gap-3 sm:gap-4 lg:col-span-6">
              {HOME_CONTENT.featured.pieces.map((piece, idx) => {
                const variant: StaticSceneVariant =
                  idx === 0 ? "hook" : idx === 1 ? "compare" : "stat";
                return (
                  <button
                    key={piece.id}
                    type="button"
                    onClick={onOpenStudio}
                    data-reveal=""
                    style={{ ["--i" as string]: idx }}
                    className="group flex flex-col overflow-hidden rounded-2xl border border-line bg-surface p-1.5 text-left transition-all duration-300 hover:-translate-y-1 hover:border-accent"
                  >
                    <StaticSceneCard variant={variant} aspectClass="aspect-[9/13]" />
                    <div className="mt-2 px-1.5 pb-1">
                      <div className="truncate text-xs font-semibold text-ink">{piece.title}</div>
                      <div className="truncate text-[11px] text-ink-muted">{piece.tag}</div>
                    </div>
                  </button>
                );
              })}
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
                  scrollToSection("#pricing");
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
        <section className="mb-home-capabilities border-t border-line py-20 sm:py-28">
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

        {/* PRICING SECTION: tier comparison and PAYG QRIS toggle */}
        <section id="pricing" className="scroll-mt-24 border-t border-line py-24 sm:py-32">
          <div className="mx-auto max-w-6xl px-5 sm:px-8">
            {/* Centered Header + Toggle Pill */}
            <div className="mx-auto max-w-2xl text-center" data-reveal="">
              <span className="inline-block rounded-full border border-line bg-surface px-3.5 py-1 text-[11px] font-semibold tracking-[0.12em] text-accent uppercase">
                Pricing Plans
              </span>
              <h2 className="mt-4 text-[clamp(2rem,3.6vw,2.85rem)] font-bold tracking-[-0.03em] text-ink">
                {HOME_CONTENT.pricing.heading}
              </h2>
              <p className="mt-3 text-base leading-relaxed text-ink-secondary">
                {HOME_CONTENT.pricing.subcopy}
              </p>

              {/* Interactive Billing / Mode Toggle Pill */}
              <div
                role="radiogroup"
                aria-label="Billing cycle and pricing model"
                className="mt-8 inline-flex flex-wrap items-center justify-center gap-1 rounded-full border border-line bg-surface p-1.5"
                style={{ boxShadow: "var(--mb-shadow-sm)" }}
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={pricingMode === "monthly"}
                  onClick={() => setPricingMode("monthly")}
                  className={`min-h-[38px] rounded-full px-5 text-sm font-medium transition-all duration-200 ${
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
                  className={`inline-flex min-h-[38px] items-center gap-2 rounded-full px-5 text-sm font-medium transition-all duration-200 ${
                    pricingMode === "yearly"
                      ? "mb-cta-primary"
                      : "text-ink-secondary hover:text-ink"
                  }`}
                >
                  <span>Yearly</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                      pricingMode === "yearly"
                        ? "bg-white/25 text-current"
                        : "bg-accent-soft text-accent"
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
                  className={`min-h-[38px] rounded-full px-5 text-sm font-medium transition-all duration-200 ${
                    pricingMode === "payg"
                      ? "mb-cta-primary"
                      : "text-ink-secondary hover:text-ink"
                  }`}
                >
                  PAYG QRIS
                </button>
              </div>
            </div>

            {/* STUDIO PASS: 3-COLUMN ELEVATED PRICING CARDS */}
            {pricingMode !== "payg" ? (
              <div className="mt-14 grid grid-cols-1 items-stretch gap-6 lg:grid-cols-3 lg:items-center lg:gap-7">
                {HOME_CONTENT.pricing.passPlans.map((plan, idx) => {
                  const isFeatured = Boolean(plan.featured);
                  const displayPrice =
                    pricingMode === "yearly" ? plan.yearlyPrice : plan.monthlyPrice;
                  const PlanIcon = idx === 0 ? Lightning : idx === 1 ? Sparkle : ShieldCheck;

                  return (
                    <div
                      key={plan.id}
                      className={`relative flex flex-col justify-between rounded-3xl p-7 transition-transform duration-300 sm:p-8 ${
                        isFeatured
                          ? "text-white lg:py-11"
                          : "border border-line bg-surface text-ink"
                      }`}
                      style={
                        isFeatured
                          ? {
                              backgroundImage:
                                "linear-gradient(155deg, #06B6D4 0%, #0284C7 52%, #0C4A6E 100%)",
                              boxShadow: "0 28px 64px -16px rgba(2, 132, 199, 0.45)",
                            }
                          : { boxShadow: "var(--mb-shadow-sm)" }
                      }
                    >
                      <div>
                        {/* Top Icon + Featured Pill */}
                        <div className="flex items-center justify-between gap-3">
                          <div
                            className={`flex h-11 w-11 items-center justify-center rounded-xl ${
                              isFeatured
                                ? "bg-white/18 text-white"
                                : "bg-accent-soft text-accent"
                            }`}
                          >
                            <PlanIcon size={20} weight="fill" />
                          </div>

                          {isFeatured && (
                            <span className="rounded-full bg-[#FACC15] px-3 py-1 text-[11px] font-bold tracking-wider text-[#0B192C] uppercase">
                              Most Popular
                            </span>
                          )}
                        </div>

                        <h3
                          className={`mt-6 text-xl font-bold ${
                            isFeatured ? "text-white" : "text-ink"
                          }`}
                        >
                          {plan.name}
                        </h3>
                        <p
                          className={`mt-1.5 text-sm ${
                            isFeatured ? "text-white/80" : "text-ink-secondary"
                          }`}
                        >
                          {plan.tagline}
                        </p>

                        {/* Large Bold Price */}
                        <div className="mt-6 flex items-baseline gap-2">
                          <span
                            className={`mb-tabular font-display text-4xl font-bold tracking-[-0.03em] sm:text-[2.75rem] ${
                              isFeatured ? "text-white" : "text-ink"
                            }`}
                          >
                            {displayPrice}
                          </span>
                          <span
                            className={`text-sm ${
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

                        <p
                          className={`text-xs font-semibold tracking-wide uppercase ${
                            isFeatured ? "text-white/90" : "text-ink"
                          }`}
                        >
                          What is included
                        </p>

                        <ul className="mt-4 space-y-3">
                          {plan.features.map((feat) => (
                            <li
                              key={feat.label}
                              className={`flex items-center gap-3 text-sm ${
                                feat.included
                                  ? isFeatured
                                    ? "text-white/95"
                                    : "text-ink-secondary"
                                  : isFeatured
                                    ? "text-white/45"
                                    : "text-ink-muted/60"
                              }`}
                            >
                              <span
                                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                                  feat.included
                                    ? isFeatured
                                      ? "bg-white/22 text-white"
                                      : "bg-accent-soft text-accent"
                                    : isFeatured
                                      ? "bg-white/10 text-white/45"
                                      : "bg-elevated text-ink-muted/60"
                                }`}
                              >
                                {feat.included ? (
                                  <Check size={12} weight="bold" />
                                ) : (
                                  <X size={11} weight="bold" />
                                )}
                              </span>
                              <span>{feat.label}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      {/* Bottom Full-Width Pill CTA matching reference contrast hierarchy */}
                      <button
                        type="button"
                        onClick={onOpenStudio}
                        className={`mt-8 flex min-h-[48px] w-full items-center justify-center rounded-full px-5 text-sm font-semibold transition-all duration-200 active:scale-[0.98] ${
                          isFeatured
                            ? "bg-white text-[#075985] hover:bg-white/92"
                            : idx === 2
                              ? "bg-ink text-canvas hover:opacity-90"
                              : "bg-accent-soft text-accent hover:bg-accent hover:text-white"
                        }`}
                      >
                        {plan.ctaLabel}
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              /* PAYG QRIS CREDITS: 4-CARD PACK GRID */
              <div className="mt-14 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
                {HOME_CONTENT.pricing.creditPacks.map((pack) => {
                  const isFeatured = Boolean(pack.featured);
                  return (
                    <div
                      key={pack.id}
                      className={`flex flex-col justify-between rounded-3xl p-6 transition-transform duration-300 ${
                        isFeatured
                          ? "text-white"
                          : "border border-line bg-surface text-ink"
                      }`}
                      style={
                        isFeatured
                          ? {
                              backgroundImage:
                                "linear-gradient(155deg, #06B6D4 0%, #0284C7 52%, #0C4A6E 100%)",
                              boxShadow: "0 24px 56px -16px rgba(2, 132, 199, 0.42)",
                            }
                          : { boxShadow: "var(--mb-shadow-sm)" }
                      }
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <div
                            className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                              isFeatured
                                ? "bg-white/18 text-white"
                                : "bg-accent-soft text-accent"
                            }`}
                          >
                            <Coins size={19} weight="fill" />
                          </div>
                          {isFeatured && (
                            <span className="rounded-full bg-[#FACC15] px-2.5 py-0.5 text-[10px] font-bold tracking-wider text-[#0B192C] uppercase">
                              Popular
                            </span>
                          )}
                        </div>

                        <h3
                          className={`mt-5 text-lg font-bold ${
                            isFeatured ? "text-white" : "text-ink"
                          }`}
                        >
                          {pack.name}
                        </h3>
                        <p
                          className={`mt-1 text-xs leading-relaxed ${
                            isFeatured ? "text-white/80" : "text-ink-secondary"
                          }`}
                        >
                          {pack.tagline}
                        </p>

                        <div className="mt-5 flex items-baseline gap-1.5">
                          <span
                            className={`mb-tabular text-3xl font-bold tracking-[-0.03em] ${
                              isFeatured ? "text-white" : "text-ink"
                            }`}
                          >
                            {pack.priceIdr}
                          </span>
                          <span
                            className={`font-mono text-xs ${
                              isFeatured ? "text-white/85" : "text-accent"
                            }`}
                          >
                            · {pack.credits}
                          </span>
                        </div>
                        <p
                          className={`mt-1 font-mono text-[11px] ${
                            isFeatured ? "text-white/75" : "text-ink-muted"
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
                              className={`flex items-center gap-2.5 text-xs ${
                                isFeatured ? "text-white/95" : "text-ink-secondary"
                              }`}
                            >
                              <span
                                className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${
                                  isFeatured
                                    ? "bg-white/22 text-white"
                                    : "bg-accent-soft text-accent"
                                }`}
                              >
                                <Check size={10} weight="bold" />
                              </span>
                              <span>{feat.label}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <button
                        type="button"
                        onClick={onOpenStudio}
                        className={`mt-7 flex min-h-[44px] w-full items-center justify-center rounded-full px-4 text-xs font-semibold transition-all duration-200 ${
                          isFeatured
                            ? "bg-white text-[#075985] hover:bg-white/92"
                            : "bg-accent-soft text-accent hover:bg-accent hover:text-white"
                        }`}
                      >
                        Top up via QRIS
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Bottom Trust Strip matching reference */}
            <div className="mt-12 flex flex-wrap items-center justify-center gap-x-8 gap-y-3 text-xs font-medium text-ink-secondary">
              {HOME_CONTENT.pricing.trustRow.map((item) => (
                <div key={item} className="inline-flex items-center gap-2">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-accent-soft text-accent">
                    <Check size={11} weight="bold" />
                  </span>
                  <span>{item}</span>
                </div>
              ))}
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
