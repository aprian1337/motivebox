import React, { useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Player, type PlayerRef } from "@remotion/player";
import {
  ArrowRight,
  CaretDown,
  Check,
  Coins,
  Desktop,
  Lightning,
  List,
  Moon,
  Pause,
  Play,
  ShieldCheck,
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
        {/* PRODUCT-FIRST HERO — structure follows Linear's real UI-led homepage. */}
        <section id="top" className="mb-ref-hero">
          <div className="mb-ref-hero-copy">
            <span className="mb-ref-eyebrow">MOTIVEBOX STUDIO / EXPLAINER PRODUCTION</span>
            <h1 className="mb-ref-headline">
              {HOME_CONTENT.hero.headlineTop}
              <span>{HOME_CONTENT.hero.headlineAccent}</span>
            </h1>
            <p>{HOME_CONTENT.hero.subcopy}</p>
            <div className="mb-ref-actions">
              <button type="button" onClick={onOpenStudio} className="mb-cta-primary">
                {HOME_CONTENT.hero.primaryCta}<ArrowRight size={16} weight="bold" />
              </button>
              <a href="#workflow" onClick={(e) => { e.preventDefault(); scrollToSection("#workflow"); }}>
                {HOME_CONTENT.hero.secondaryCta}<ArrowRight size={15} />
              </a>
            </div>
          </div>

          <div className="mb-ref-product" aria-label="Motivebox Studio live product preview">
            <div className="mb-ref-product-bar">
              <div className="mb-ref-product-brand"><BrandMark size={17} /><strong>MOTIVEBOX</strong><span>/</span><span>BODY SCIENCE — EPISODE 08</span></div>
              <span className="mb-ref-product-status"><i /> LIVE COMPOSITION</span>
            </div>
            <div className="mb-ref-product-main">
              <aside className="mb-ref-scene-list">
                <div className="mb-ref-panel-label">SCENES <span>04</span></div>
                <div className="mb-ref-scene active"><small>01</small><span>Opening hook</span><b /></div>
                <div className="mb-ref-scene"><small>02</small><span>The science</span></div>
                <div className="mb-ref-scene"><small>03</small><span>Myth vs fact</span></div>
                <div className="mb-ref-scene"><small>04</small><span>Key takeaway</span></div>
              </aside>
              <div className="mb-ref-player">
                <div className="mb-ref-player-inner">
                  <ErrorBoundary fallbackTitle="Live preview unavailable in this browser.">
                    <Player
                      ref={heroPlayerRef}
                      component={MotiveboxComposition}
                      inputProps={{ document: STARTER_SCENE_DOCUMENT, assetUrls: DEFAULT_BGM_ASSET_URLS }}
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
                    <button type="button" onClick={handleToggleHeroPlay} aria-label={heroPlaying ? "Pause live preview" : "Play live preview"} className="mb-ref-play">
                      {heroPlaying ? <Pause size={17} weight="fill" /> : <Play size={17} weight="fill" />}
                    </button>
                  </ErrorBoundary>
                </div>
              </div>
              <aside className="mb-ref-inspector">
                <div className="mb-ref-panel-label">EXPORT SETTINGS</div>
                <dl>
                  <div><dt>FORMAT</dt><dd>9:16 Vertical</dd></div>
                  <div><dt>RESOLUTION</dt><dd>1080 × 1920</dd></div>
                  <div><dt>CAPTIONS</dt><dd>Word highlight</dd></div>
                  <div><dt>AUDIO</dt><dd>Voice + music</dd></div>
                </dl>
              </aside>
            </div>
            <div className="mb-ref-timeline">
              <div className="mb-ref-timeline-heading"><span>TIMELINE</span><span>00:24 <i>/</i> 01:12</span></div>
              <div className="mb-ref-track"><b>VIDEO</b><span /><span /><span /><span /></div>
              <div className="mb-ref-track"><b>CAPTIONS</b><span /><span /><span /></div>
              <div className="mb-ref-track"><b>AUDIO</b><span /></div>
            </div>
          </div>
        </section>

        {/* WORKFLOW RIBBON — borrowed from Descript's explicit record/edit/refine/share sequence. */}
        <section id="workflow" className="mb-ref-workflow">
          <div className="mb-ref-section-head">
            <span className="mb-ref-eyebrow">A SINGLE PRODUCTION FLOW</span>
            <h2>From rough idea to<br />ready-to-publish video.</h2>
          </div>
          <div className="mb-ref-steps">
            {HOME_CONTENT.workflow.map((stage, idx) => (
              <div className="mb-ref-step" key={stage.id}>
                <span>0{idx + 1}</span>
                <div><h3>{stage.title}</h3><p>{stage.subtitle}</p></div>
                {idx < HOME_CONTENT.workflow.length - 1 && <ArrowRight size={17} />}
              </div>
            ))}
          </div>
        </section>

        {/* OUTPUT PROOF — real Motivebox composition examples, not decorative mockups. */}
        <section id="featured" className="mb-ref-outputs">
          <div className="mb-ref-output-heading">
            <div><span className="mb-ref-eyebrow">MADE IN THE EDITOR</span><h2>{HOME_CONTENT.featured.heading}</h2></div>
            <p>{HOME_CONTENT.featured.subcopy}</p>
          </div>
          <div className="mb-ref-output-grid">
            {HOME_CONTENT.featured.pieces.map((piece, idx) => {
              const variant: StaticSceneVariant = idx === 0 ? "hook" : idx === 1 ? "compare" : "stat";
              return (
                <button key={piece.id} type="button" onClick={onOpenStudio} className="mb-ref-output" aria-label={`Open Studio to edit ${piece.title}`}>
                  <div className="mb-ref-output-media"><StaticSceneCard variant={variant} aspectClass="aspect-[9/13]" /></div>
                  <div className="mb-ref-output-caption"><span>0{idx + 1} / 03</span><strong>{piece.title}</strong><small>{piece.tag}</small><ArrowRight size={16} /></div>
                </button>
              );
            })}
          </div>
        </section>

        {/* CAPABILITIES — plain editorial list instead of a generic feature-card grid. */}
        <section className="mb-ref-capabilities">
          <div className="mb-ref-cap-intro">
            <span className="mb-ref-eyebrow">THE WORK STAYS CONNECTED</span>
            <h2>One timeline.<br />The details that matter.</h2>
            <p>{HOME_CONTENT.capabilities.subcopy}</p>
            <button type="button" onClick={onOpenStudio}>Explore the workspace <ArrowRight size={15} /></button>
          </div>
          <div className="mb-ref-cap-list">
            {HOME_CONTENT.capabilities.items.map((item) => (
              <article key={item.id}>
                <span>{item.number}</span>
                <div><h3>{item.title}</h3><p>{item.summary}</p><small>{item.detail}</small></div>
              </article>
            ))}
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
                              backgroundColor: "var(--mb-bg-surface)",
                              boxShadow: "none",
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
                            <span className="rounded-full bg-accent-soft px-3 py-1 text-[11px] font-semibold tracking-wider text-accent uppercase">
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
                            ? "bg-accent-soft text-accent hover:bg-accent hover:text-white"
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
                              backgroundColor: "var(--mb-bg-surface)",
                              boxShadow: "none",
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
                            <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-[10px] font-semibold tracking-wider text-accent uppercase">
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
                            ? "bg-accent-soft text-accent hover:bg-accent hover:text-white"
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

        {/* FAQ — compact disclosure rows, no nested promotional cards. */}
        <section id="faq" className="mb-ref-faq">
          <div className="mb-ref-faq-title"><span className="mb-ref-eyebrow">GOOD TO KNOW</span><h2>{HOME_CONTENT.faq.heading}</h2></div>
          <div className="mb-ref-faq-list">
            {HOME_CONTENT.faq.items.map((item) => {
              const isOpen = openFaqId === item.id;
              return (
                <div key={item.id} className="mb-ref-faq-item">
                  <button type="button" aria-expanded={isOpen} onClick={() => setOpenFaqId(isOpen ? "" : item.id)}>
                    <span>{item.question}</span><CaretDown size={18} className={isOpen ? "is-open" : ""} />
                  </button>
                  {isOpen && <p>{item.answer}</p>}
                </div>
              );
            })}
          </div>
        </section>

        {/* TYPOGRAPHIC CLOSE — direct continuation of the product story. */}
        <section className="mb-ref-closing">
          <span className="mb-ref-eyebrow">YOUR NEXT EXPLAINER STARTS HERE</span>
          <h2>{HOME_CONTENT.closing.heading}</h2>
          <p>{HOME_CONTENT.closing.subcopy}</p>
          <button type="button" onClick={onOpenStudio}>{HOME_CONTENT.closing.cta}<ArrowRight size={16} /></button>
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
