import React, { useEffect, useRef, useState } from "react";
import { Player, type PlayerRef } from "@remotion/player";
import { Desktop, Moon, Pause, Play, Sun } from "@phosphor-icons/react";
import { MotiveboxComposition, calculateDurationInFrames } from "@motivebox/compositions";
import { BrandMark } from "../components/BrandMark.js";
import { ErrorBoundary } from "../components/ErrorBoundary.js";
import { Modal } from "../components/Modal.js";
import { StaticSceneCard } from "../components/StaticSceneCard.js";
import { FAQ, LEGAL, PASSES, STEPS, TEMPLATES } from "../content/homeContent.js";
import { DEFAULT_BGM_ASSET_URLS } from "../lib/audioCatalog.js";
import { STARTER_ASSET_URLS, STARTER_SCENE_DOCUMENT } from "../lib/sampleProject.js";
import type { ResolvedTheme, ThemePreference } from "../lib/useTheme.js";

const DEMO = STARTER_SCENE_DOCUMENT;
const DEMO_FRAMES = calculateDurationInFrames(DEMO);
const DEMO_ASSETS = { ...DEFAULT_BGM_ASSET_URLS, ...STARTER_ASSET_URLS };

const NAV = [
  { label: "How it works", href: "#how" },
  { label: "Pricing", href: "#pricing" },
  { label: "Questions", href: "#questions" },
];

const WIDTH = "mx-auto w-full max-w-[1240px] px-5 sm:px-8";
const HEADING =
  "font-display text-3xl leading-[1.08] font-semibold tracking-[-0.03em] text-ink sm:text-[44px]";

const DemoPlayer: React.FC = () => {
  const player = useRef<PlayerRef>(null);
  const [playing, setPlaying] = useState(false);
  const [frame, setFrame] = useState(60);

  useEffect(() => {
    const current = player.current;
    if (!current) return;
    const onFrame = (e: { detail: { frame: number } }) => setFrame(e.detail.frame);
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    current.addEventListener("frameupdate", onFrame);
    current.addEventListener("play", onPlay);
    current.addEventListener("pause", onPause);
    return () => {
      current.removeEventListener("frameupdate", onFrame);
      current.removeEventListener("play", onPlay);
      current.removeEventListener("pause", onPause);
    };
  }, []);

  const ms = (frame / DEMO.canvas.fps) * 1000;
  return (
    <div className="mx-auto w-full max-w-[330px]">
      <div className="overflow-hidden rounded-sm border border-line bg-stage">
        <ErrorBoundary fallbackTitle="The demo could not be shown.">
          <Player
            ref={player}
            component={MotiveboxComposition}
            inputProps={{ document: DEMO, assetUrls: DEMO_ASSETS, includeAudioPreview: true }}
            initialFrame={60}
            durationInFrames={DEMO_FRAMES}
            compositionWidth={DEMO.canvas.width}
            compositionHeight={DEMO.canvas.height}
            fps={DEMO.canvas.fps}
            loop
            controls={false}
            acknowledgeRemotionLicense
            style={{ width: "100%", aspectRatio: "9 / 16", display: "block" }}
          />
        </ErrorBoundary>
      </div>
      <div className="mt-2.5 flex items-center gap-2.5">
        <button
          type="button"
          className="mb-btn mb-btn-icon mb-demo-play"
          aria-label={playing ? "Pause demo" : "Play demo"}
          onClick={(e) => player.current?.toggle(e)}
        >
          {playing ? (
            <Pause size={16} weight="fill" aria-hidden="true" />
          ) : (
            <Play size={16} weight="fill" aria-hidden="true" />
          )}
        </button>
        <div role="group" aria-label="Demo scenes" className="flex flex-1 gap-1">
          {DEMO.scenes.map((scene, idx) => {
            const progress = Math.min(1, Math.max(0, (ms - scene.start_ms) / scene.duration_ms));
            return (
              <button
                key={scene.scene_id}
                type="button"
                className="mb-demo-scene"
                style={{ flexGrow: scene.duration_ms }}
                aria-label={`Go to scene ${idx + 1}`}
                onClick={() =>
                  player.current?.seekTo(
                    Math.round(((scene.start_ms + 900) / 1000) * DEMO.canvas.fps)
                  )
                }
              >
                <span style={{ transform: `scaleX(${progress})` }} />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export interface HomePageProps {
  themePreference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  onCycleTheme: () => void;
  onOpenStudio: () => void;
}

export const HomePage: React.FC<HomePageProps> = ({
  themePreference,
  resolvedTheme,
  onCycleTheme,
  onOpenStudio,
}) => {
  const [legal, setLegal] = useState<keyof typeof LEGAL | null>(null);
  const ThemeIcon = themePreference === "system" ? Desktop : resolvedTheme === "dark" ? Moon : Sun;

  return (
    <div className="mb-home min-h-screen bg-canvas text-ink">
      <a href="#main" className="mb-skip-link">
        Skip to content
      </a>

      <header className="border-b border-line">
        <div className={`${WIDTH} flex h-16 items-center justify-between gap-4`}>
          <div className="flex items-center gap-10">
            <span className="inline-flex items-center gap-2.5">
              <BrandMark size={20} />
              <span className="font-display text-sm font-semibold tracking-[0.06em]">
                MOTIVEBOX
              </span>
            </span>
            <nav aria-label="Page" className="hidden gap-7 md:flex">
              {NAV.map((link) => (
                <a key={link.href} href={link.href} className="mb-home-link">
                  {link.label}
                </a>
              ))}
            </nav>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="mb-btn mb-btn-icon"
              aria-label={`Change theme, now ${themePreference}`}
              onClick={onCycleTheme}
            >
              <ThemeIcon size={15} aria-hidden="true" />
            </button>
            <button type="button" className="mb-btn mb-btn-lg" onClick={onOpenStudio}>
              Open Studio
            </button>
          </div>
        </div>
      </header>

      <main id="main">
        <section
          className={`${WIDTH} grid items-center gap-12 py-12 sm:py-16 lg:grid-cols-[1fr_330px] lg:gap-20 lg:py-20`}
        >
          <div>
            <h1 className="font-display text-[clamp(3.5rem,10vw,8.5rem)] leading-[0.9] font-semibold tracking-[-0.05em]">
              Make
              <br />
              ideas
              <br />
              <span className="mb-move inline-block text-accent">move.</span>
            </h1>
            <p className="mt-8 max-w-[46ch] text-base leading-relaxed text-ink-secondary sm:text-lg">
              Turn a question into an animated explainer with your own host, your own voice and
              sources you can check. You approve the script, edit any scene, and export the MP4.
            </p>
            <button
              type="button"
              className="mb-btn mb-btn-primary mb-home-cta mt-8"
              onClick={onOpenStudio}
            >
              Try the Studio demo
            </button>
          </div>
          <DemoPlayer />
        </section>

        <section id="how" className="border-t border-line">
          <div className={`${WIDTH} py-16 sm:py-24`}>
            <h2 className={`${HEADING} max-w-[16ch]`}>You stay the editor</h2>
            <img
              src={resolvedTheme === "dark" ? "/studio-dark.webp" : "/studio-light.webp"}
              width={2880}
              height={1800}
              alt="The Studio canvas with the scene list, video preview, timeline and scene settings"
              className="mt-10 h-auto w-full rounded-sm border border-line-strong"
            />
            <ol className="mt-12 grid gap-x-10 gap-y-9 sm:grid-cols-2 lg:grid-cols-4">
              {STEPS.map((step) => (
                <li key={step.title}>
                  <h3 className="font-display text-lg leading-snug font-semibold tracking-[-0.015em]">
                    {step.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink-secondary">{step.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="border-t border-line">
          <div className={`${WIDTH} py-16 sm:py-24`}>
            <h2 className={`${HEADING} max-w-[20ch]`}>Layouts that hold a story together</h2>
            <p className="mt-4 max-w-[56ch] text-base leading-relaxed text-ink-secondary">
              These are frames from the demo episode, drawn by the same code that renders the
              export.
            </p>
            <div className="mt-10 grid grid-cols-2 gap-x-4 gap-y-8 sm:gap-x-6 lg:grid-cols-4">
              {TEMPLATES.map((template) => (
                <figure key={template.variant}>
                  <StaticSceneCard variant={template.variant} />
                  <figcaption className="mt-3">
                    <span className="text-sm font-semibold">{template.title}</span>
                    <span className="mt-0.5 block text-[13px] leading-relaxed text-ink-secondary">
                      {template.body}
                    </span>
                  </figcaption>
                </figure>
              ))}
            </div>
          </div>
        </section>

        <section id="pricing" className="border-t border-line">
          <div className={`${WIDTH} grid gap-10 py-16 sm:py-24 lg:grid-cols-[1fr_1.6fr] lg:gap-16`}>
            <div>
              <h2 className={HEADING}>Run it yourself for free</h2>
              <p className="mt-4 max-w-[44ch] text-base leading-relaxed text-ink-secondary">
                On your own machine you only pay your AI providers. The hosted version is not open
                yet. These are the monthly prices we plan to open with, and you will also be able to
                buy credits with QRIS instead of subscribing.
              </p>
            </div>
            <div className="divide-y divide-line border-y border-line">
              {PASSES.map((pass) => (
                <div
                  key={pass.name}
                  className="grid gap-x-6 gap-y-3 py-6 sm:grid-cols-[150px_1fr] sm:items-baseline"
                >
                  <div>
                    <h3 className="text-sm font-semibold">{pass.name} Pass</h3>
                    <p className="mt-1 font-display text-3xl font-semibold tracking-[-0.03em]">
                      {pass.price}
                    </p>
                  </div>
                  <div>
                    <p className="text-sm font-medium">{pass.audience}</p>
                    <ul className="mt-1.5 text-sm leading-relaxed text-ink-secondary">
                      {pass.points.map((point) => (
                        <li key={point}>{point}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="questions" className="border-t border-line">
          <div className={`${WIDTH} grid gap-10 py-16 sm:py-24 lg:grid-cols-[1fr_1.6fr] lg:gap-16`}>
            <h2 className={HEADING}>Questions</h2>
            <div className="divide-y divide-line border-y border-line">
              {FAQ.map((item) => (
                <details key={item.question} className="mb-faq">
                  <summary>{item.question}</summary>
                  <p>{item.answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className={`${WIDTH} flex flex-wrap items-center justify-between gap-4 py-8`}>
          <span className="inline-flex items-center gap-2.5 text-[13px] text-ink-secondary">
            <BrandMark size={16} /> Motivebox
          </span>
          <div className="flex gap-6">
            <button type="button" className="mb-home-link" onClick={() => setLegal("privacy")}>
              Privacy
            </button>
            <button type="button" className="mb-home-link" onClick={() => setLegal("terms")}>
              Terms
            </button>
          </div>
        </div>
      </footer>

      <Modal
        open={legal !== null}
        onOpenChange={(open) => !open && setLegal(null)}
        title={legal ? LEGAL[legal].title : ""}
      >
        <p className="text-sm leading-relaxed text-ink-secondary">
          {legal ? LEGAL[legal].body : ""}
        </p>
      </Modal>
    </div>
  );
};
