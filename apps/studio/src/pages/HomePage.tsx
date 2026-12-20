import React, { useEffect, useRef, useState } from "react";
import { Player, type PlayerRef } from "@remotion/player";
import { Menu, Moon, Pause, Play, Sun, X } from "lucide-react";
import {
  MotiveboxComposition,
  calculateDurationInFrames,
} from "@motivebox/compositions";
import { BrandMark } from "../components/BrandMark.js";
import { HOME_CONTENT } from "../content/homeContent.js";
import { DEFAULT_BGM_ASSET_URLS } from "../lib/audioCatalog.js";
import { STARTER_SCENE_DOCUMENT } from "../lib/sampleProject.js";
import {
  drive,
  fitText,
  scrollToTarget,
  startScroll,
  watchReveals,
} from "../lib/scrollEngine.js";

interface HomePageProps {
  theme: "dark" | "light";
  onToggleTheme: () => void;
  onOpenStudio: () => void;
}

const TOTAL_FRAMES = calculateDurationInFrames(STARTER_SCENE_DOCUMENT);
const FPS = STARTER_SCENE_DOCUMENT.canvas.fps;

function formatTimecode(frame: number, fps: number): string {
  const totalSec = Math.floor(frame / fps);
  const mins = String(Math.floor(totalSec / 60)).padStart(2, "0");
  const secs = String(totalSec % 60).padStart(2, "0");
  const remFrames = String(Math.floor(frame % fps)).padStart(2, "0");
  return `${mins}:${secs}:${remFrames}`;
}

export const HomePage: React.FC<HomePageProps> = ({
  theme,
  onToggleTheme,
  onOpenStudio,
}) => {
  const pageRef = useRef<HTMLDivElement | null>(null);
  const heroPlayerRef = useRef<PlayerRef | null>(null);
  const stageSectionRef = useRef<HTMLElement | null>(null);
  const stagePlayerRef = useRef<PlayerRef | null>(null);
  const progressLineRef = useRef<SVGLineElement | null>(null);
  const frameReadoutRef = useRef<HTMLSpanElement | null>(null);
  const timecodeReadoutRef = useRef<HTMLSpanElement | null>(null);
  const wordmarkRef = useRef<HTMLSpanElement | null>(null);

  const [heroPlaying, setHeroPlaying] = useState(false);
  const [activeBeatIndex, setActiveBeatIndex] = useState(0);
  const [selectedPackId, setSelectedPackId] = useState(HOME_CONTENT.pricing.payg.packs[1].id);
  const [selectedTierId, setSelectedTierId] = useState(HOME_CONTENT.pricing.pass.tiers[1].id);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Single rAF + Lenis scroll loop and progressive reveals
  useEffect(() => {
    const stopScroll = startScroll();
    const stopReveals = watchReveals(pageRef.current ?? document);
    return () => {
      stopReveals();
      stopScroll();
    };
  }, []);

  // Pinned stage choreography: scrubs real Remotion composition frames directly via ref
  useEffect(() => {
    const stageEl = stageSectionRef.current;
    if (!stageEl) return;

    let currentBeat = 0;
    let lastFrame = -1;

    const unsubscribe = drive(stageEl, (p) => {
      const targetFrame = Math.min(TOTAL_FRAMES - 1, Math.floor(p * TOTAL_FRAMES));

      if (targetFrame !== lastFrame) {
        lastFrame = targetFrame;
        stagePlayerRef.current?.seekTo(targetFrame);

        if (frameReadoutRef.current) {
          frameReadoutRef.current.textContent = `${String(targetFrame).padStart(3, "0")} / ${TOTAL_FRAMES}`;
        }
        if (timecodeReadoutRef.current) {
          timecodeReadoutRef.current.textContent = formatTimecode(targetFrame, FPS);
        }
      }

      if (progressLineRef.current) {
        const len = 360;
        progressLineRef.current.style.strokeDashoffset = String(len * (1 - p));
      }

      const beats = HOME_CONTENT.stage.beats;
      let nextBeat = beats.length - 1;
      for (let i = 0; i < beats.length; i++) {
        if (targetFrame < beats[i].frameEnd) {
          nextBeat = i;
          break;
        }
      }
      if (nextBeat !== currentBeat) {
        currentBeat = nextBeat;
        setActiveBeatIndex(nextBeat);
      }
    });

    return unsubscribe;
  }, []);

  // Edge-to-edge closing wordmark fitted to exact container width
  useEffect(() => {
    if (!wordmarkRef.current) return;
    return fitText(wordmarkRef.current);
  }, []);

  // Close mobile menu on Escape
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileMenuOpen]);

  const handleHeroTogglePlay = () => {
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

  const handleJumpBeat = (index: number) => {
    const beat = HOME_CONTENT.stage.beats[index];
    if (!beat) return;
    setActiveBeatIndex(index);
    stagePlayerRef.current?.seekTo(beat.frameStart + 12);
    if (frameReadoutRef.current) {
      frameReadoutRef.current.textContent = `${String(beat.frameStart + 12).padStart(3, "0")} / ${TOTAL_FRAMES}`;
    }
    if (timecodeReadoutRef.current) {
      timecodeReadoutRef.current.textContent = formatTimecode(beat.frameStart + 12, FPS);
    }
  };

  const activeBeat = HOME_CONTENT.stage.beats[activeBeatIndex] ?? HOME_CONTENT.stage.beats[0];
  const selectedPack =
    HOME_CONTENT.pricing.payg.packs.find((p) => p.id === selectedPackId) ??
    HOME_CONTENT.pricing.payg.packs[0];
  const selectedTier =
    HOME_CONTENT.pricing.pass.tiers.find((t) => t.id === selectedTierId) ??
    HOME_CONTENT.pricing.pass.tiers[0];

  return (
    <div ref={pageRef} className="min-h-screen bg-canvas text-ink">
      {/* Fixed Top Bar (single purpose-tested backdrop blur element) */}
      <header
        className="fixed inset-x-0 top-0 z-50 border-b border-line"
        style={{
          backgroundColor: "var(--mb-nav-glass)",
          backdropFilter: "blur(12px)",
          WebkitBackdropFilter: "blur(12px)",
        }}
      >
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-5 sm:px-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              scrollToTarget(0);
            }}
            className="inline-flex min-h-[44px] items-center gap-2.5 text-ink no-underline"
          >
            <BrandMark size={24} />
            <span className="font-display text-[1.0625rem] font-semibold tracking-[-0.025em]">
              {HOME_CONTENT.nav.brand}
            </span>
          </a>

          <nav
            aria-label="Primary sections"
            className="hidden items-center gap-7 md:flex"
          >
            {HOME_CONTENT.nav.links.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={(e) => {
                  e.preventDefault();
                  scrollToTarget(link.href);
                }}
                className="text-sm font-medium text-ink-secondary transition-colors duration-150 hover:text-ink"
              >
                {link.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
              className="inline-flex h-11 w-11 items-center justify-center rounded-md border border-line bg-surface text-ink-secondary transition-colors duration-150 hover:border-line-strong hover:text-ink md:h-9 md:w-9"
            >
              {theme === "dark" ? <Sun size={16} strokeWidth={1.75} /> : <Moon size={16} strokeWidth={1.75} />}
            </button>

            <button
              type="button"
              onClick={onOpenStudio}
              className="hidden h-9 items-center rounded-md bg-accent-deep px-4 text-sm font-medium text-white transition-opacity duration-150 hover:opacity-90 md:inline-flex"
            >
              {HOME_CONTENT.nav.cta}
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={mobileMenuOpen}
              className="inline-flex h-11 w-11 items-center justify-center rounded-md border border-line bg-surface text-ink md:hidden"
            >
              {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="border-t border-line bg-surface px-5 py-4 md:hidden">
            <nav aria-label="Mobile sections" className="flex flex-col gap-1">
              {HOME_CONTENT.nav.links.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={(e) => {
                    e.preventDefault();
                    setMobileMenuOpen(false);
                    scrollToTarget(link.href);
                  }}
                  className="flex min-h-[44px] items-center rounded-md px-3 text-base font-medium text-ink-secondary hover:bg-elevated hover:text-ink"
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
                className="mt-2 flex min-h-[44px] w-full items-center justify-center rounded-md bg-accent-deep px-4 text-sm font-semibold text-white"
              >
                {HOME_CONTENT.hero.primaryCta}
              </button>
            </nav>
          </div>
        )}
      </header>

      <main id="top">
        {/* HERO: Asymmetric Editorial Split (ENERGY 3 / RHYTHM 3) */}
        <section className="relative pt-28 pb-20 sm:pt-36 sm:pb-28">
          <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-12 px-5 sm:px-8 lg:grid-cols-12 lg:gap-10">
            <div className="lg:col-span-7">
              <p className="font-mono text-xs uppercase tracking-[0.14em] text-ink-muted">
                Motivebox Studio · Local-First Video Production
              </p>

              <h1 className="mt-5 font-display text-[clamp(2.5rem,5.4vw,4.65rem)] font-semibold leading-[1.02] tracking-[-0.035em] text-ink">
                {HOME_CONTENT.hero.headlineLead}{" "}
                <em className="mb-serif-accent text-accent">
                  {HOME_CONTENT.hero.headlineItalic}
                </em>
              </h1>

              <p className="mt-6 max-w-[56ch] text-[1.0625rem] leading-[1.65] text-ink-secondary">
                {HOME_CONTENT.hero.subcopy}
              </p>

              <div className="mt-9 flex flex-wrap items-center gap-3.5">
                <button
                  type="button"
                  onClick={onOpenStudio}
                  className="inline-flex min-h-[46px] items-center justify-center rounded-md bg-accent-deep px-6 text-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90"
                >
                  {HOME_CONTENT.hero.primaryCta}
                </button>
                <button
                  type="button"
                  onClick={() => scrollToTarget("#stage")}
                  className="inline-flex min-h-[46px] items-center justify-center rounded-md border border-line-strong bg-surface px-5 text-sm font-medium text-ink transition-colors duration-150 hover:bg-elevated"
                >
                  {HOME_CONTENT.hero.secondaryCta}
                </button>
              </div>

              <dl className="mt-12 grid max-w-xl grid-cols-3 gap-4 border-t border-line pt-6">
                <div>
                  <dt className="font-mono text-[11px] uppercase tracking-[0.1em] text-ink-muted">
                    Output
                  </dt>
                  <dd className="mb-tabular mt-1 font-mono text-sm font-medium text-ink">
                    1080×1920 · 30fps
                  </dd>
                </div>
                <div>
                  <dt className="font-mono text-[11px] uppercase tracking-[0.1em] text-ink-muted">
                    Loudness
                  </dt>
                  <dd className="mb-tabular mt-1 font-mono text-sm font-medium text-ink">
                    -14.0 LUFS
                  </dd>
                </div>
                <div>
                  <dt className="font-mono text-[11px] uppercase tracking-[0.1em] text-ink-muted">
                    Runtime
                  </dt>
                  <dd className="mt-1 font-mono text-sm font-medium text-ink">
                    Rust + Remotion
                  </dd>
                </div>
              </dl>
            </div>

            {/* Right Column: Live 9:16 Remotion Stage (single purpose-tested radial backdrop) */}
            <div className="relative flex flex-col items-center lg:col-span-5">
              <div
                aria-hidden="true"
                className="mb-hero-glow pointer-events-none absolute -inset-8 rounded-full"
              />

              <div className="relative w-full max-w-[300px] rounded-2xl border border-line-strong bg-inset p-2.5 sm:max-w-[320px]">
                <div className="flex items-center justify-between px-1.5 pb-2">
                  <span className="font-mono text-[11px] text-ink-muted">
                    sains_tubuh_ep01.json
                  </span>
                  <button
                    type="button"
                    onClick={handleHeroTogglePlay}
                    className="inline-flex min-h-[32px] items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 font-mono text-[11px] font-medium text-ink hover:border-line-strong"
                  >
                    {heroPlaying ? <Pause size={12} /> : <Play size={12} />}
                    <span>{heroPlaying ? "Pause" : "Play"}</span>
                  </button>
                </div>

                <div className="overflow-hidden rounded-xl border border-line bg-black">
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

              <p className="mt-3.5 text-center text-xs text-ink-muted">
                {HOME_CONTENT.hero.stageCaption}
              </p>
            </div>
          </div>
        </section>

        {/* SECTION 01: THE ONE UNFORGETTABLE SCROLL MOMENT (Pinned Scrubbed Remotion Stage) */}
        <section
          id="stage"
          ref={stageSectionRef}
          className="relative border-t border-line lg:h-[300svh]"
        >
          <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:sticky lg:top-0 lg:flex lg:h-[100svh] lg:flex-col lg:justify-center lg:py-0">
            <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
              {/* Left: Editorial Copy + Drawn Track + Interactive Beat Selector */}
              <div className="lg:col-span-6">
                <p className="font-mono text-xs uppercase tracking-[0.14em] text-ink-muted">
                  {HOME_CONTENT.stage.sectionLabel}
                </p>
                <h2 className="mt-3 font-display text-[clamp(1.85rem,3.4vw,3rem)] font-semibold leading-[1.08] tracking-[-0.03em] text-ink">
                  {HOME_CONTENT.stage.headingLead}{" "}
                  <em className="mb-serif-accent text-accent">
                    {HOME_CONTENT.stage.headingItalic}
                  </em>
                </h2>
                <p className="mt-4 max-w-[52ch] text-[0.98rem] leading-[1.6] text-ink-secondary">
                  {HOME_CONTENT.stage.intro}
                </p>

                {/* Scroll-drawn vertical track + 5 clickable beat rows */}
                <div className="mt-8 flex gap-5">
                  <svg
                    aria-hidden="true"
                    width="4"
                    height="360"
                    viewBox="0 0 4 360"
                    className="hidden shrink-0 sm:block"
                  >
                    <line
                      x1="2"
                      y1="0"
                      x2="2"
                      y2="360"
                      stroke="var(--mb-border-strong)"
                      strokeWidth="2"
                    />
                    <line
                      ref={progressLineRef}
                      x1="2"
                      y1="0"
                      x2="2"
                      y2="360"
                      stroke="var(--mb-brand-primary)"
                      strokeWidth="2.5"
                      strokeDasharray="360"
                      strokeDashoffset="360"
                    />
                  </svg>

                  <div className="flex flex-1 flex-col divide-y divide-line border-y border-line">
                    {HOME_CONTENT.stage.beats.map((beat, idx) => {
                      const isActive = idx === activeBeatIndex;
                      return (
                        <button
                          key={beat.id}
                          type="button"
                          onClick={() => handleJumpBeat(idx)}
                          className={`flex min-h-[56px] w-full items-start gap-3.5 px-3 py-3 text-left transition-colors duration-150 ${
                            isActive
                              ? "bg-accent-soft text-ink"
                              : "bg-transparent text-ink-secondary hover:bg-surface hover:text-ink"
                          }`}
                        >
                          <span
                            className={`mb-tabular mt-0.5 font-mono text-xs ${
                              isActive ? "font-semibold text-accent" : "text-ink-muted"
                            }`}
                          >
                            {beat.indexLabel}
                          </span>
                          <span className="flex-1">
                            <span className="block text-sm font-semibold text-ink">
                              {beat.title}
                            </span>
                            {isActive && (
                              <span className="mt-1 block text-xs leading-relaxed text-ink-secondary">
                                {beat.summary}
                              </span>
                            )}
                          </span>
                          <span className="hidden font-mono text-[11px] text-ink-muted sm:inline">
                            {beat.template}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Right: Synchronized Remotion Scrub Monitor + Live Mono HUD */}
              <div className="flex flex-col items-center lg:col-span-6">
                <div className="w-full max-w-[300px] rounded-2xl border border-line-strong bg-surface p-3 sm:max-w-[330px]">
                  <div
                    aria-hidden="true"
                    className="mb-2.5 flex items-center justify-between border-b border-line pb-2 font-mono text-[11px] text-ink-muted"
                  >
                    <span className="text-accent">{activeBeat.sceneId}</span>
                    <span ref={frameReadoutRef} className="mb-tabular">
                      000 / {TOTAL_FRAMES}
                    </span>
                    <span ref={timecodeReadoutRef} className="mb-tabular">
                      00:00:00
                    </span>
                  </div>

                  <div className="overflow-hidden rounded-xl border border-line bg-black">
                    <Player
                      ref={stagePlayerRef}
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
                      controls={false}
                      style={{ width: "100%", aspectRatio: "9 / 16", display: "block" }}
                    />
                  </div>

                  <div className="mt-2.5 flex items-center justify-between px-1 font-mono text-[11px] text-ink-muted">
                    <span>{activeBeat.template}</span>
                    <button
                      type="button"
                      onClick={onOpenStudio}
                      className="text-accent underline-offset-4 hover:underline"
                    >
                      Edit in Studio
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 02: EDITORIAL ARCHITECTURE INDEX (Asymmetric 5/7 split, zero uniform cards) */}
        <section id="architecture" className="border-t border-line py-24 sm:py-32">
          <div className="mx-auto grid max-w-7xl grid-cols-1 gap-12 px-5 sm:px-8 lg:grid-cols-12">
            <div className="lg:col-span-5" data-reveal="">
              <p className="font-mono text-xs uppercase tracking-[0.14em] text-ink-muted">
                {HOME_CONTENT.architecture.sectionLabel}
              </p>
              <h2 className="mt-3 font-display text-[clamp(1.85rem,3.2vw,2.85rem)] font-semibold leading-[1.08] tracking-[-0.03em] text-ink">
                {HOME_CONTENT.architecture.headingLead}{" "}
                <em className="mb-serif-accent text-accent">
                  {HOME_CONTENT.architecture.headingItalic}
                </em>
              </h2>
              <p className="mt-5 max-w-[46ch] text-base leading-[1.65] text-ink-secondary">
                {HOME_CONTENT.architecture.intro}
              </p>
            </div>

            <div className="divide-y divide-line border-y border-line lg:col-span-7">
              {HOME_CONTENT.architecture.layers.map((layer, idx) => (
                <article
                  key={layer.code}
                  data-reveal=""
                  style={{ ["--i" as string]: idx }}
                  className="grid grid-cols-1 gap-3 py-7 sm:grid-cols-12 sm:gap-6"
                >
                  <div className="flex items-baseline justify-between sm:col-span-4 sm:block">
                    <span className="font-mono text-xs font-semibold text-accent">
                      {layer.code}
                    </span>
                    <span className="mt-1 block font-mono text-[11px] text-ink-muted">
                      {layer.spec}
                    </span>
                  </div>
                  <div className="sm:col-span-8">
                    <h3 className="font-display text-xl font-semibold tracking-[-0.02em] text-ink">
                      {layer.title}
                    </h3>
                    <p className="mt-2 text-sm leading-[1.65] text-ink-secondary">
                      {layer.detail}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* SECTION 03: HONEST 2-TRACK IDR PRICING (Interactive selector, zero 3-column template) */}
        <section id="pricing" className="border-t border-line py-24 sm:py-32">
          <div className="mx-auto max-w-7xl px-5 sm:px-8">
            <div className="max-w-2xl" data-reveal="">
              <p className="font-mono text-xs uppercase tracking-[0.14em] text-ink-muted">
                {HOME_CONTENT.pricing.sectionLabel}
              </p>
              <h2 className="mt-3 font-display text-[clamp(1.85rem,3.2vw,2.85rem)] font-semibold leading-[1.08] tracking-[-0.03em] text-ink">
                {HOME_CONTENT.pricing.headingLead}{" "}
                <em className="mb-serif-accent text-accent">
                  {HOME_CONTENT.pricing.headingItalic}
                </em>
              </h2>
              <p className="mt-4 text-base leading-[1.65] text-ink-secondary">
                {HOME_CONTENT.pricing.intro}
              </p>
            </div>

            <div className="mt-12 grid grid-cols-1 gap-8 lg:grid-cols-2">
              {/* Track A: PAYG QRIS Credits */}
              <div
                data-reveal=""
                style={{ ["--i" as string]: 0 }}
                className="flex flex-col justify-between rounded-xl border border-line bg-surface p-6 sm:p-8"
              >
                <div>
                  <div className="flex items-baseline justify-between gap-4 border-b border-line pb-5">
                    <div>
                      <h3 className="font-display text-2xl font-semibold tracking-[-0.02em] text-ink">
                        {HOME_CONTENT.pricing.payg.title}
                      </h3>
                      <p className="mt-1.5 text-sm text-ink-secondary">
                        {HOME_CONTENT.pricing.payg.subtitle}
                      </p>
                    </div>
                  </div>

                  {/* Interactive Pack Selector */}
                  <div
                    role="radiogroup"
                    aria-label="QRIS credit pack size"
                    className="mt-6 grid grid-cols-2 gap-2.5 sm:grid-cols-4"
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
                          className={`flex min-h-[52px] flex-col items-start justify-center rounded-md border px-3 py-2 text-left transition-colors duration-150 ${
                            active
                              ? "border-accent bg-accent-soft text-ink"
                              : "border-line bg-inset text-ink-secondary hover:border-line-strong hover:text-ink"
                          }`}
                        >
                          <span className="mb-tabular font-mono text-sm font-semibold text-ink">
                            {pack.priceIdr}
                          </span>
                          <span className="font-mono text-[11px] text-ink-muted">
                            {pack.credits}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-5 rounded-lg border border-line bg-inset p-4">
                    <div className="flex items-baseline justify-between">
                      <span className="text-sm font-semibold text-ink">
                        {selectedPack.label}
                      </span>
                      <span className="mb-tabular font-mono text-lg font-semibold text-accent">
                        {selectedPack.priceIdr}
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                      {selectedPack.estimateNote}
                    </p>
                  </div>

                  <ul className="mt-6 space-y-2.5 text-sm text-ink-secondary">
                    {HOME_CONTENT.pricing.payg.rules.map((rule) => (
                      <li key={rule} className="flex items-start gap-2.5">
                        <span
                          aria-hidden="true"
                          className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent"
                        />
                        <span>{rule}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-8 pt-4">
                  <button
                    type="button"
                    onClick={onOpenStudio}
                    className="flex min-h-[46px] w-full items-center justify-center rounded-md border border-line-strong bg-elevated px-5 text-sm font-semibold text-ink transition-colors duration-150 hover:border-accent"
                  >
                    Preview Cost Estimator in Studio
                  </button>
                </div>
              </div>

              {/* Track B: Studio Pass (Subscription + BYOK) */}
              <div
                data-reveal=""
                style={{ ["--i" as string]: 1 }}
                className="flex flex-col justify-between rounded-xl border border-line-strong bg-surface p-6 sm:p-8"
              >
                <div>
                  <div className="flex items-baseline justify-between gap-4 border-b border-line pb-5">
                    <div>
                      <h3 className="font-display text-2xl font-semibold tracking-[-0.02em] text-ink">
                        {HOME_CONTENT.pricing.pass.title}
                      </h3>
                      <p className="mt-1.5 text-sm text-ink-secondary">
                        {HOME_CONTENT.pricing.pass.subtitle}
                      </p>
                    </div>
                  </div>

                  {/* Interactive Tier Selector */}
                  <div
                    role="radiogroup"
                    aria-label="Studio Pass tier"
                    className="mt-6 grid grid-cols-3 gap-2.5"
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
                          className={`flex min-h-[52px] flex-col items-start justify-center rounded-md border px-3 py-2 text-left transition-colors duration-150 ${
                            active
                              ? "border-accent bg-accent-soft text-ink"
                              : "border-line bg-inset text-ink-secondary hover:border-line-strong hover:text-ink"
                          }`}
                        >
                          <span className="text-xs font-semibold text-ink">{tier.name}</span>
                          <span className="mb-tabular font-mono text-xs text-ink-muted">
                            {tier.priceIdr}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-5 rounded-lg border border-line bg-inset p-4">
                    <div className="flex items-baseline justify-between">
                      <span className="text-sm font-semibold text-ink">
                        Studio Pass: {selectedTier.name}
                      </span>
                      <span className="mb-tabular font-mono text-lg font-semibold text-accent">
                        {selectedTier.priceIdr}
                        <span className="ml-1 text-xs font-normal text-ink-muted">
                          {selectedTier.period}
                        </span>
                      </span>
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-2 border-t border-line pt-3 font-mono text-xs text-ink-secondary">
                      <span>{selectedTier.channels}</span>
                      <span>{selectedTier.storage}</span>
                      <span>{selectedTier.renderMinutes}</span>
                      <span>{selectedTier.byok}</span>
                    </div>
                  </div>

                  <ul className="mt-6 space-y-2.5 text-sm text-ink-secondary">
                    {HOME_CONTENT.pricing.pass.rules.map((rule) => (
                      <li key={rule} className="flex items-start gap-2.5">
                        <span
                          aria-hidden="true"
                          className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent"
                        />
                        <span>{rule}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-8 pt-4">
                  <button
                    type="button"
                    onClick={onOpenStudio}
                    className="flex min-h-[46px] w-full items-center justify-center rounded-md bg-accent-deep px-5 text-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90"
                  >
                    Open Motivebox Studio
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* CLOSING BAND + EDGE-TO-EDGE FITTEXT WORDMARK */}
        <section className="border-t border-line pt-24 pb-12 sm:pt-32">
          <div className="mx-auto max-w-7xl px-5 sm:px-8">
            <div className="max-w-2xl" data-reveal="">
              <h2 className="font-display text-[clamp(2rem,4vw,3.4rem)] font-semibold leading-[1.06] tracking-[-0.03em] text-ink">
                {HOME_CONTENT.closing.headingLead}{" "}
                <em className="mb-serif-accent text-accent">
                  {HOME_CONTENT.closing.headingItalic}
                </em>
              </h2>
              <p className="mt-4 text-base leading-[1.65] text-ink-secondary">
                {HOME_CONTENT.closing.subcopy}
              </p>
              <div className="mt-8">
                <button
                  type="button"
                  onClick={onOpenStudio}
                  className="inline-flex min-h-[48px] items-center justify-center rounded-md bg-accent-deep px-7 text-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90"
                >
                  {HOME_CONTENT.closing.cta}
                </button>
              </div>
            </div>

            <div className="mt-20 overflow-hidden border-t border-line pt-8">
              <span
                ref={wordmarkRef}
                aria-hidden="true"
                className="inline-block whitespace-nowrap font-display font-bold uppercase leading-[0.82] tracking-[-0.045em] text-ink opacity-90 select-none"
              >
                MOTIVEBOX
              </span>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line py-8">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-4 px-5 text-xs text-ink-muted sm:flex-row sm:items-center sm:px-8">
          <p>{HOME_CONTENT.closing.footerNote}</p>
          <div className="flex items-center gap-6">
            <a
              href="#stage"
              onClick={(e) => {
                e.preventDefault();
                scrollToTarget("#stage");
              }}
              className="hover:text-ink"
            >
              Live Stage
            </a>
            <a
              href="#pricing"
              onClick={(e) => {
                e.preventDefault();
                scrollToTarget("#pricing");
              }}
              className="hover:text-ink"
            >
              Pricing
            </a>
            <button
              type="button"
              onClick={onOpenStudio}
              className="font-medium text-accent hover:underline"
            >
              Studio
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
