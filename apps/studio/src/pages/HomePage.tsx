import { LanguageSwitch } from "../components/LanguageSwitch.js";
import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Moon, Pause, Play, Plus, Sun } from "@phosphor-icons/react";
import {
  BrandMark,
  changeView,
  nowOnPage,
  type ResolvedTheme,
  type ToggleTheme,
} from "@motivebox/ui";
import { ErrorBoundary } from "../components/ErrorBoundary.js";
import { Raka } from "../components/Raka.js";
import { Words } from "../components/Words.js";
import {
  CLIPS,
  FAQ,
  OPENINGS,
  PLANS,
  SOURCES,
  STEPS,
  TOPICS,
} from "../content/homeContent.js";
import { CurrencyToggle } from "../components/billing/CurrencyToggle.js";
import { useCurrency } from "../lib/currency.js";
import { LOOKS } from "../lib/looks.js";
import { STARTER_ASSET_URLS, STARTER_SCENE_DOCUMENT } from "../lib/sampleProject.js";
import { useMedia } from "../lib/useMedia.js";
import { useNearScreen } from "../lib/useNearScreen.js";
import "../styles/home.css";
import { isPublicSite, STUDIO_URL } from "../lib/site.js";
import { t, tx } from "../lib/i18n.js";

// The templates and Remotion are heavy, so the page loads them only on the way to the looks.
const SceneStill = lazy(() =>
  import("../components/SceneStill.js").then((m) => ({ default: m.SceneStill }))
);

const NAV = [
  { label: t("How it works"), href: "#how" },
  { label: t("Looks"), href: "#looks" },
  { label: t("Pricing"), href: "#pricing" },
];

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const panel = (color: string) => ({ "--panel": color }) as React.CSSProperties;

const Letters: React.FC<{ text: string; from: number }> = ({ text, from }) => (
  <span aria-hidden="true">
    {[...text].map((letter, i) => (
      <span key={i} className="hero-letter" style={{ "--i": from + i } as React.CSSProperties}>
        {letter}
      </span>
    ))}
  </span>
);

/** The host says one line per topic. Captions light up word by word, as they do in an export. */
const HeroStage: React.FC = () => {
  const [topic, setTopic] = useState(0);
  const [word, setWord] = useState(0);
  const [auto, setAuto] = useState(() => !reducedMotion());
  const { color, line, expression } = TOPICS[topic];
  const words = line.split(" ");

  useEffect(() => {
    if (!auto && word >= words.length) return;
    const last = word >= words.length;
    const timer = window.setTimeout(
      () => {
        if (last) {
          setTopic((now) => (now + 1) % TOPICS.length);
          setWord(0);
        } else {
          setWord(word + 1);
        }
      },
      last ? 1500 : 330
    );
    return () => window.clearTimeout(timer);
  }, [auto, word, words.length]);

  return (
    <div>
      <div className="hero-stage" style={panel(color)}>
        <div className="hero-panel" />
        <div className="hero-raka-clip">
          <div className="hero-raka">
            <Raka expression={expression} />
          </div>
        </div>
        <p className="hero-caption" aria-label={line}>
          {words.map((text, i) => (
            <span key={`${topic}-${i}`} aria-hidden="true" data-on={i === word}>
              {text}
            </span>
          ))}
        </p>
      </div>
      <div className="mt-3 flex items-center justify-between">
        <div role="group" aria-label={t("Topics")} className="hero-topics">
          {TOPICS.map((item, i) => (
            <button
              key={item.name}
              type="button"
              aria-label={item.name}
              aria-pressed={i === topic}
              style={{ "--dot": item.color } as React.CSSProperties}
              onClick={() => {
                setTopic(i);
                setWord(0);
              }}
            />
          ))}
        </div>
        <button
          type="button"
          className="grid h-11 w-11 place-items-center"
          aria-label={auto ? t("Pause topics") : t("Play topics")}
          onClick={() => setAuto((on) => !on)}
        >
          {auto ? <Pause size={20} weight="fill" /> : <Play size={20} weight="fill" />}
        </button>
      </div>
    </div>
  );
};

/**
 * Plays only while on screen, and shows its poster until then or when motion is reduced. The file is let go again
 * off screen, because a phone runs out of memory when it keeps every clip on the page decoded.
 */
const Clip: React.FC<{
  id: string;
  /** Follows the reduced motion setting unless a button decides. */
  playing?: boolean;
  className?: string;
  style?: React.CSSProperties;
}> = ({ id, playing = !reducedMotion(), className, style }) => {
  const video = useRef<HTMLVideoElement>(null);
  const wanted = useRef(playing);

  useEffect(() => {
    wanted.current = playing;
    const el = video.current;
    // Only a clip on screen has a file.
    if (!el?.hasAttribute("src")) return;
    if (playing) void el.play().catch(() => undefined);
    else el.pause();
  }, [playing]);

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        el.src = `/showcase/${id}.mp4`;
        if (wanted.current) void el.play().catch(() => undefined);
      } else if (el.hasAttribute("src")) {
        el.removeAttribute("src");
        el.load();
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [id]);
  return (
    <video
      ref={video}
      className={className}
      style={style}
      poster={`/showcase/${id}.webp`}
      muted
      loop
      playsInline
      preload="none"
    />
  );
};

const Wall: React.FC = () => {
  // With reduced motion the wall waits for its button.
  const [paused, setPaused] = useState(reducedMotion);
  return (
    <section aria-label={t("Clips made with Motivebox")} className="wall" data-paused={paused}>
      <div className="wall-track" aria-hidden="true">
        {[...CLIPS, ...CLIPS].map((clip, i) => (
          <div
            key={`${clip.id}-${i}`}
            className="wall-clip"
            style={{ aspectRatio: clip.wide ? "16 / 9" : "9 / 16" }}
          >
            <Clip id={clip.id} playing={!paused} />
          </div>
        ))}
      </div>
      <div className="wall-pause flex flex-wrap items-center justify-center gap-x-5 px-5 text-center">
        <p className="text-base text-ink-secondary">
          {t("Every clip here came out of Motivebox. No editing after export.")}
        </p>
        <button type="button" className="home-link" onClick={() => setPaused((p) => !p)}>
          {paused ? t("Play them") : t("Pause them")}
        </button>
      </div>
    </section>
  );
};

const at = (i: number) => ({ "--i": i }) as React.CSSProperties;

const OpeningPicker: React.FC<{ active: boolean }> = ({ active }) => {
  const [picked, setPicked] = useState(0);
  useEffect(() => {
    if (!active || reducedMotion()) return;
    const timer = window.setInterval(() => setPicked((p) => (p + 1) % OPENINGS.length), 1700);
    return () => window.clearInterval(timer);
  }, [active]);
  return (
    <div className="paper">
      <p className="paper-row text-sm font-semibold text-night/65" style={at(0)}>
        {t("Opening line")}
      </p>
      {OPENINGS.map((line, i) => (
        <p
          key={line}
          className="paper-row mt-3 rounded-md px-5 py-4 font-display text-[21px] leading-tight font-bold tracking-[-0.02em]"
          style={{
            ...at(i + 1),
            background: picked === i ? "#19171C" : "#F2F1F3",
            color: picked === i ? "#FFFFFF" : "#19171C",
          }}
        >
          {line}
        </p>
      ))}
    </div>
  );
};

const STEP_VIEWS: Array<(active: boolean) => React.ReactNode> = [
  () => (
    <div className="paper">
      <p className="font-display text-[26px] leading-[1.1] font-extrabold tracking-[-0.03em]">
        {t("Why do muscles hurt two days later?")}
      </p>
      <ul className="mt-5">
        {SOURCES.map((source, i) => (
          <li key={source.title} className="border-t border-night/15 py-4" style={at(i)}>
            <span className="text-[15px] leading-snug font-semibold">{source.title}</span>
            <span className="mt-1 block text-sm text-night/65">{source.from}</span>
          </li>
        ))}
      </ul>
    </div>
  ),
  (active) => <OpeningPicker active={active} />,
  () => (
    <div className="flex h-full w-full items-center justify-center gap-3">
      {["interest", "heart", "host"].map((id, i) => (
        <div
          key={id}
          className="paper-row aspect-[9/16] flex-1 overflow-hidden rounded-md"
          style={at(i)}
        >
          <Clip id={id} className="h-full w-full object-cover" />
        </div>
      ))}
    </div>
  ),
  () => (
    <div className="flex h-full flex-col items-center justify-center gap-5">
      <div className="aspect-[9/16] min-h-0 flex-1 overflow-hidden rounded-lg">
        <Clip id="earth" className="h-full w-full object-cover" />
      </div>
      <p
        className="paper-row rounded-full bg-night px-6 py-3 text-base font-semibold text-white"
        style={at(1)}
      >
        {"europe-at-night.mp4"}
      </p>
    </div>
  ),
];

const Walkthrough: React.FC = () => {
  const [active, setActive] = useState(0);
  const pinned = useMedia("(min-width: 900px)");
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    if (!list.current) return;
    const items = [...list.current.children];
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries.find((e) => e.isIntersecting);
        if (entry) setActive(items.indexOf(entry.target));
      },
      { rootMargin: "-50% 0px -50% 0px" }
    );
    items.forEach((item) => observer.observe(item));
    return () => observer.disconnect();
  }, []);

  return (
    <section id="how" className="home-wrap pt-8 pb-24">
      <h2 className="max-w-[12ch]">{t("A question goes in. A video comes out.")}</h2>
      <div className="steps mt-12 lg:mt-0">
        <ol ref={list} className="grid gap-16 lg:gap-0">
          {STEPS.map((step, i) => (
            <li key={step.title} className="step" data-active={i === active}>
              <h3>{step.title}</h3>
              <p>{step.body}</p>
              {!pinned ? (
                <div className="step-inline" style={panel(step.color)} aria-hidden="true">
                  <div className="step-view" data-active>
                    {STEP_VIEWS[i](i === active)}
                  </div>
                </div>
              ) : null}
            </li>
          ))}
        </ol>
        {pinned ? (
          <div>
            <div className="steps-pin" style={panel(STEPS[active].color)} aria-hidden="true">
              {STEP_VIEWS.map((view, i) => (
                <div key={i} className="step-view" data-active={i === active}>
                  {view(i === active)}
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
};

const Looks: React.FC = () => {
  const [picked, setPicked] = useState(1);
  const frames = useRef<HTMLDivElement>(null);
  const near = useNearScreen(frames, 1200);
  const document = useMemo(
    () => ({
      ...STARTER_SCENE_DOCUMENT,
      style_tokens: LOOKS[picked].tokens,
    }),
    [picked]
  );
  return (
    <section id="looks" className="home-wrap looks">
      <div>
        <h2>{t("One look. Every episode.")}</h2>
        <p className="mt-6 max-w-[42ch] text-lg leading-relaxed text-ink-secondary">
          {t(
            "Set the colors, type, host and voice once. Try it: these are live frames, not pictures."
          )}
        </p>
        <div role="group" aria-label={t("Look")} className="mt-8 -ml-4 grid gap-1">
          {LOOKS.map((look, i) => (
            <button
              key={look.name}
              type="button"
              className="look-option"
              aria-pressed={i === picked}
              onClick={() => {
                if (i !== picked) changeView("look", nowOnPage(() => setPicked(i)));
              }}
            >
              <i aria-hidden="true">
                {[
                  look.tokens.surface_color,
                  look.tokens.brand_accent,
                  look.tokens.text_primary,
                ].map((color) => (
                  <b key={color} style={{ background: color }} />
                ))}
              </i>
              {look.name}
            </button>
          ))}
        </div>
      </div>
      <div ref={frames} className="look-frames" aria-hidden="true">
        {[2000, 7800, 10700].map((ms) => (
          <div
            key={ms}
            style={{ background: LOOKS[picked].tokens.surface_color }}
          >
            {near ? (
              <ErrorBoundary fallback={null}>
                <Suspense fallback={null}>
                  <SceneStill document={document} assetUrls={STARTER_ASSET_URLS} atMs={ms} />
                </Suspense>
              </ErrorBoundary>
            ) : null}
          </div>
        ))}
      </div>
    </section>
  );
};

export interface HomePageProps {
  resolvedTheme: ResolvedTheme;
  onToggleTheme: ToggleTheme;
  /** Studio grows out of the pressed button. */
  onOpenStudio: (press: { currentTarget: Element }) => void;
}

export const HomePage: React.FC<HomePageProps> = ({
  resolvedTheme,
  onToggleTheme,
  onOpenStudio,
}) => {
  const [currency, setCurrency] = useCurrency();

  return (
    <div className="home">
      <a href="#main" className="home-skip">
        {t("Skip to content")}
      </a>

      <header className="home-nav">
        <div className="home-wrap">
          <a
            href="#main"
            className="inline-flex w-fit items-center gap-2.5"
            aria-label={"Motivebox"}
          >
            <BrandMark size={19} motion="hover" />
            <span className="font-display text-xl font-extrabold tracking-[-0.03em]">
              {"motivebox"}
            </span>
          </a>
          <nav aria-label={t("Page")}>
            {NAV.map((link) => (
              <a key={link.href} href={link.href} className="home-link">
                {link.label}
              </a>
            ))}
          </nav>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              className="grid h-11 w-11 place-items-center rounded-full hover:bg-muted"
              aria-label={resolvedTheme === "dark" ? t("Use light theme") : t("Use dark theme")}
              onClick={onToggleTheme}
            >
              {resolvedTheme === "dark" ? <Sun size={20} /> : <Moon size={20} />}
            </button>
            <a href={STUDIO_URL} className="home-cta home-cta-small">
              {t("Open Studio")}
            </a>
          </div>
        </div>
      </header>

      <main id="main">
        <section className="home-wrap hero">
          <div>
            <h1 aria-label={t("Make ideas move")}>
              <Letters text={t("Make")} from={0} />
              <br />
              <Letters text="ideas" from={4} />
              <br />
              <span className="hero-move inline-block">
                <Letters text="move" from={9} />
              </span>
            </h1>
            <p className="mt-9 max-w-[33ch] text-xl leading-[1.45] text-ink-secondary">
              {t(
                "Ask a question. Get an animated explainer with your own host, your voice and sources you can check."
              )}
            </p>
            <button type="button" className="home-cta mt-9" onClick={onOpenStudio}>
              {isPublicSite ? t("Try the demo") : t("Open Studio")}
              <ArrowRight size={20} weight="bold" aria-hidden="true" />
            </button>
          </div>
          <HeroStage />
        </section>

        <Wall />
        <Walkthrough />

        <section className="band">
          <div className="home-wrap">
            <h2 className="max-w-[13ch]">{t("The words are the timeline")}</h2>
            <p className="mt-6 max-w-[46ch] text-lg leading-relaxed text-white/75">
              {t(
                "Click a word to jump there. Change a scene beside the preview. Undo anything, even what the AI did."
              )}
            </p>
            <div className="band-shot">
              <img
                src="/studio.webp"
                width={2880}
                height={1680}
                loading="lazy"
                className="block h-auto w-full"
                alt={t(
                  "The editor with the script on the left, the video in the middle, scene settings on the right and a timeline of scene pictures below"
                )}
              />
            </div>
          </div>
        </section>

        <Looks />

        <section id="pricing" className="home-wrap pb-28">
          <div className="grid gap-6 lg:grid-cols-2 lg:items-end">
            <h2 className="max-w-[12ch]">{t("Pick a pass, or pay as you go")}</h2>
            <p className="max-w-[48ch] text-lg leading-relaxed text-ink-secondary">
              {tx(
                "Motivebox is open by invitation for now. These are the monthly prices we plan to open with. A pass works with your own AI accounts, which bill you separately. You will also be able to buy credits instead, {v}, and those cover the AI.",
                { v: currency === "USD" ? t("by card") : t("with QRIS") }
              )}
            </p>
          </div>
          <div className="mt-10 flex">
            <CurrencyToggle value={currency} onChange={setCurrency} />
          </div>
          <div className="mt-5 grid gap-4 md:grid-cols-3">
            {PLANS.map((plan) => (
              <div key={plan.name} className="plan">
                <h3 className="text-xl">{plan.name}</h3>
                <p className="mt-6 font-display text-6xl leading-none font-extrabold tracking-[-0.05em]">
                  <span key={currency} className="plan-price">
                    {plan.price[currency]}
                  </span>
                </p>
                <p className="mt-6 text-base font-semibold">{plan.audience}</p>
                <ul className="mt-2 text-base leading-relaxed text-ink-secondary">
                  {plan.points.map((point) => (
                    <li key={point}>{point}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        <section className="home-wrap faq grid gap-8 pb-28 lg:grid-cols-[1fr_1.5fr] lg:gap-16">
          <h2>{t("Good questions")}</h2>
          <div>
            {FAQ.map((item) => (
              <details key={item.question}>
                <summary>
                  {item.question}
                  <Plus size={22} weight="bold" aria-hidden="true" />
                </summary>
                <p>
                  <Words text={item.answer} />
                </p>
              </details>
            ))}
          </div>
        </section>

        <section className="home-wrap pb-8">
          <div className="closing">
            <div className="relative z-10 p-8 sm:p-14">
              <h2 className="max-w-[9ch]">{t("Got something to explain?")}</h2>
              <button
                type="button"
                className="home-cta mt-9 !bg-night !text-white"
                onClick={onOpenStudio}
              >
                {isPublicSite ? t("Try the demo") : t("Open Studio")}
                <ArrowRight size={20} weight="bold" aria-hidden="true" />
              </button>
            </div>
            <Raka expression="curious" />
          </div>
        </section>
      </main>

      <footer className="home-wrap flex flex-wrap items-center justify-between gap-4 pt-6 pb-10">
        <span className="inline-flex items-center gap-2.5 font-display text-lg font-extrabold tracking-[-0.03em]">
          {tx("{brandmark} motivebox", { brandmark: <BrandMark size={17} /> })}
        </span>
        <LanguageSwitch />
        <div className="flex gap-8">
          <a href="/developers" className="home-link">
            {t("Developers")}
          </a>
          <a href="/privacy" className="home-link">
            {t("Privacy")}
          </a>
          <a href="/terms" className="home-link">
            {t("Terms")}
          </a>
        </div>
      </footer>
    </div>
  );
};
