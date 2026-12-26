import React, { useEffect, useId, useMemo, useState } from "react";
import { ArrowLeft, CursorClick, MagicWand, Warning, X } from "@phosphor-icons/react";
import { SCENE_GALLERY, factsOf, inspectCustomScene, momentOfText } from "@motivebox/compositions";
import type {
  CustomScene,
  SceneControl,
  SceneDocumentV1,
  SceneSpec,
  StyleTokens,
} from "@motivebox/contracts";
import { studioApi, type Price, type SceneDrawing } from "../../lib/api.js";
import { Cost } from "../billing/Cost.js";
import { SceneThumb } from "./SceneThumb.js";
import { dateLocale, t, tx } from "../../lib/i18n.js";

const MAX_REQUEST = 600;
const same = (a: CustomScene, b: CustomScene) =>
  a.code === b.code &&
  JSON.stringify(a.controls?.map((c) => c.value)) ===
    JSON.stringify(b.controls?.map((c) => c.value));

/** What happens to a request, and the progress of the job at which it starts. */
const STEPS = [
  { from: 0, label: t("Writing the scene") },
  { from: 40, label: t("Looking at the result") },
  { from: 60, label: t("Fixing what it saw") },
] as const;

const Progress: React.FC<{ pct: number }> = ({ pct }) => {
  const now = STEPS.filter(({ from }) => pct >= from).length - 1;
  return (
    <div role="status" className="mb-draw-steps">
      <ol>
        {STEPS.map(({ label }, i) => (
          <li key={label} data-state={i < now ? "done" : i === now ? "now" : "next"}>
            {label}
          </li>
        ))}
      </ol>
      <p>{t("This takes a few minutes. You can keep working.")}</p>
    </div>
  );
};

/** A scene that plays while a pointer or the keyboard is on it. */
const Example: React.FC<{
  document: SceneDocumentV1;
  scene: SceneSpec;
  name: string;
  hint: string;
  disabled: boolean;
  onPick: () => void;
}> = ({ document, scene, name, hint, disabled, onPick }) => {
  const [playing, setPlaying] = useState(false);
  const [atMs, setAtMs] = useState<number>();
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  useEffect(() => {
    if (!playing) return;
    const start = performance.now();
    const timer = window.setInterval(
      () => setAtMs((performance.now() - start) % scene.duration_ms),
      1000 / 24
    );
    return () => {
      window.clearInterval(timer);
      setAtMs(undefined);
    };
  }, [playing, scene.duration_ms]);
  return (
    <button
      type="button"
      className="mb-example"
      disabled={disabled}
      onClick={onPick}
      onPointerEnter={(e) => setPlaying(!calm && e.pointerType === "mouse")}
      onPointerLeave={() => setPlaying(false)}
      onFocus={(e) => setPlaying(!calm && e.currentTarget.matches(":focus-visible"))}
      onBlur={() => setPlaying(false)}
    >
      <SceneThumb document={document} scene={scene} assetUrls={NO_ASSETS} atMs={atMs} />
      <strong>{name}</strong>
      <span>{hint}</span>
    </button>
  );
};
const NO_ASSETS: Record<string, string> = {};

const EPISODE_COLORS = [
  { value: "accent", label: t("Accent"), token: "brand_accent" },
  { value: "highlight", label: t("Highlight"), token: "highlight_accent" },
  { value: "ink", label: t("Text"), token: "text_primary" },
  { value: "bg", label: t("Background"), token: "surface_color" },
] as const;

const ControlField: React.FC<{
  control: SceneControl;
  style: StyleTokens;
  onChange: (value: string) => void;
  onFocus: () => void;
}> = ({ control, style, onChange, onFocus }) => {
  const id = useId();
  const { kind, value } = control;
  // The examples come with labels of ours, and a drawing by AI has its own.
  const label = t(control.label);
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  if (kind === "color") {
    const named = EPISODE_COLORS.find((c) => c.value === value);
    return (
      <div className="mb-field">
        <span className="mb-label" id={id}>
          {label}
        </span>
        <div role="group" aria-labelledby={id} className="mb-swatches">
          {EPISODE_COLORS.map((c) => (
            <button
              key={c.value}
              type="button"
              aria-pressed={value === c.value}
              aria-label={t("{label} color of the episode", { label: c.label })}
              title={c.label}
              style={{ background: style[c.token] }}
              onClick={() => onChange(c.value)}
            />
          ))}
          <label data-on={!named} title={t("Another color")}>
            <span className="sr-only">{tx("Another color for {label}", { label })}</span>
            <input
              type="color"
              value={named ? style[named.token] : value}
              onChange={(e) => onChange(e.target.value)}
            />
          </label>
        </div>
      </div>
    );
  }
  const number = kind === "number";
  return (
    <div className="mb-field">
      <label className="mb-label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className="mb-input"
        data-control={control.key}
        inputMode={number ? "decimal" : undefined}
        maxLength={200}
        value={draft}
        onFocus={onFocus}
        onChange={(e) => {
          setDraft(e.target.value);
          const next = number ? e.target.value.replace(",", ".").trim() : e.target.value;
          if (!number || (next !== "" && Number.isFinite(Number(next)))) onChange(next);
        }}
        onBlur={() => setDraft(value)}
      />
    </div>
  );
};

/** The checker writes for whoever wrote the code. The creator needs the first sentence only. */
const forCreator = (problems: string[]) =>
  problems
    .filter((text) => !/ control\b/.test(text))
    .map((text) => text.replace(/([.!?]) (?=[A-Z]).*$/s, "$1"));

/** What a viewer would trip over, looked for again after every change. */
function useProblems(
  document: SceneDocumentV1,
  scene: SceneSpec,
  assetUrls: Record<string, string>
): string[] {
  const [problems, setProblems] = useState<string[]>([]);
  const { custom } = scene;
  const { style_tokens: style, canvas, captions } = document;
  const { world } = document;
  useEffect(() => {
    if (!custom) return;
    let gone = false;
    const timer = window.setTimeout(() => {
      const facts = factsOf(custom, scene, captions.words, style, canvas);
      inspectCustomScene(custom, facts, style, { world, assetUrls }).then(
        (found) => {
          if (!gone) setProblems(forCreator(found));
        },
        (err: unknown) => console.warn("[custom scene] not checked", err)
      );
    }, 700);
    return () => {
      gone = true;
      window.clearTimeout(timer);
    };
    // Links change with every answer of the server, and the files behind them do not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [custom, scene, captions.words, style, canvas, world]);
  return custom ? problems : [];
}

function useDrawings(videoId: string | null, sceneId: string, working: boolean) {
  const [drawings, setDrawings] = useState<{ sceneId: string; list: SceneDrawing[] } | null>(null);
  useEffect(() => {
    // A finished job is a new version.
    if (!videoId || working) return;
    let gone = false;
    studioApi.listDrawings(videoId, sceneId).then(
      (list) => {
        if (!gone) setDrawings({ sceneId, list });
      },
      (err: unknown) => console.warn("[drawings] not loaded", err)
    );
    return () => {
      gone = true;
    };
  }, [videoId, sceneId, working]);
  return drawings?.sceneId === sceneId ? drawings.list : [];
}

export interface DrawPanelProps {
  document: SceneDocumentV1;
  scene: SceneSpec;
  number: number;
  videoId: string | null;
  assetUrls: Record<string, string>;
  /** AI is reachable and the workspace may use it. */
  canAsk: boolean;
  readOnly: boolean;
  price?: Price;
  /** Chooses which AI draws. */
  level: React.ReactNode;
  /** How far the drawing of this scene is, while there is one. */
  progress: number | null;
  problem: string | null;
  /** The names of what can be pointed at. */
  things: string[];
  pointed: string | null;
  onPoint: (name: string | null) => void;
  /** `over` keeps the footage of the scene visible behind the drawing. */
  onAsk: (request: string, change: boolean, over: boolean) => void;
  onSeek: (ms: number) => void;
  onChange: (custom: CustomScene | undefined) => void;
}

/** A picture made for one scene: ask for it, change what it says, go back to an older one. */
export const DrawPanel: React.FC<DrawPanelProps> = ({
  document,
  scene,
  number,
  videoId,
  assetUrls,
  canAsk,
  readOnly,
  price,
  level,
  progress,
  problem,
  things,
  pointed,
  onPoint,
  onAsk,
  onSeek,
  onChange,
}) => {
  const { custom } = scene;
  const [request, setRequest] = useState("");
  const [fresh, setFresh] = useState(false);
  const [over, setOver] = useState(true);
  const filmed = Boolean(scene.background_clip);
  const changing = Boolean(custom) && !fresh;
  const working = progress !== null;
  const problems = useProblems(document, scene, assetUrls);
  const drawings = useDrawings(videoId, scene.scene_id, working);
  const box = useId();
  useEffect(() => setFresh(false), [custom?.code]);

  const ask = (e: React.FormEvent) => {
    e.preventDefault();
    const words = request.trim();
    if (!words || working || !canAsk) return;
    onAsk(
      changing && pointed ? t('The "{pointed}": {words}', { pointed, words }) : words,
      changing,
      filmed && over
    );
    setRequest("");
    onPoint(null);
  };

  /** Goes to where the words are seen, so that nobody edits what is not on the screen. */
  const showText = async ({ kind, value }: SceneControl) => {
    if (!custom || kind !== "text") return;
    const { style_tokens: style, canvas, captions } = document;
    try {
      const facts = factsOf(custom, scene, captions.words, style, canvas);
      const at = await momentOfText(custom, facts, style, value, {
        world: document.world,
        assetUrls,
      });
      if (at !== null) onSeek(scene.start_ms + at * 1000);
    } catch (err) {
      console.warn("[custom scene] no moment found", err);
    }
  };

  const form = (
    <form onSubmit={ask}>
      <label className="mb-label" htmlFor={box}>
        {changing ? t("What should change?") : t("What should it show?")}
      </label>
      <div className="mb-ask">
        {changing && pointed ? (
          <button
            type="button"
            className="mb-ask-about"
            aria-label={t("Stop pointing at {pointed}", { pointed })}
            onClick={() => onPoint(null)}
          >
            {pointed}
            <X size={12} weight="bold" aria-hidden="true" />
          </button>
        ) : null}
        <textarea
          id={box}
          className="mb-textarea"
          maxLength={MAX_REQUEST - 80}
          placeholder={
            changing
              ? pointed
                ? t("Make it twice as big and let it glow")
                : t("Make it night and add falling snow")
              : filmed && over
                ? t("A beating heart where the heart is, with its pulse below")
                : t("A forest at night whose trees turn into stars")
          }
          value={request}
          disabled={readOnly}
          onChange={(e) => setRequest(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            e.currentTarget.form?.requestSubmit();
          }}
        />
      </div>
      {changing && things.length > 0 ? (
        <div className="mt-2">
          <p className="flex items-center gap-1.5 text-sm text-ink-secondary">
            <CursorClick size={16} aria-hidden="true" />
            {t("Click a part in the preview, or here")}
          </p>
          <div role="group" aria-label={t("Parts of the picture")} className="mb-parts">
            {things.map((name) => (
              <button
                key={name}
                type="button"
                aria-pressed={pointed === name}
                onClick={() => onPoint(pointed === name ? null : name)}
              >
                {name}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {filmed && !changing ? (
        <div role="group" aria-label={t("Behind the drawing")} className="mb-segmented mt-3">
          {[true, false].map((stays) => (
            <button
              key={String(stays)}
              type="button"
              aria-pressed={over === stays}
              onClick={() => setOver(stays)}
            >
              {stays ? t("On the footage") : t("Instead of it")}
            </button>
          ))}
        </div>
      ) : null}
      {working ? (
        <Progress pct={progress} />
      ) : (
        <button
          type="submit"
          className="mb-btn mb-btn-primary mt-3 w-full"
          disabled={!canAsk || !request.trim()}
        >
          <MagicWand size={16} aria-hidden="true" />
          {changing ? t("Change it") : t("Draw it")}
          <Cost price={price} />
        </button>
      )}
      {working ? null : level}
      {problem && !working ? (
        <p role="alert" className="mt-3 text-sm text-err">
          {problem}
        </p>
      ) : null}
    </form>
  );

  const examples = useMemo(
    () =>
      SCENE_GALLERY.map(({ id, name, good_for, ...drawn }) => ({
        id,
        name,
        good_for,
        drawn,
        scene: { ...scene, custom: drawn, duration_ms: Math.max(4000, scene.duration_ms) },
      })),
    // The examples follow the length of the scene, not every edit of it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scene.scene_id, scene.duration_ms]
  );

  if (!custom || fresh) {
    return (
      <div>
        {custom ? (
          <button
            type="button"
            className="mb-text-btn mb-3 inline-flex items-center gap-1.5"
            onClick={() => setFresh(false)}
          >
            <ArrowLeft size={16} aria-hidden="true" />
            {tx("Keep the drawing of scene {number}", { number })}
          </button>
        ) : (
          <p className="mb-5 text-sm leading-relaxed text-ink-secondary">
            {tx(
              "A picture made only for scene {number}. It moves with your narration, and every word on it stays yours to edit.",
              { number }
            )}
          </p>
        )}
        {form}
        <h3 className="mb-draw-title">{t("Start from an example")}</h3>
        <p className="mb-3 text-sm text-ink-secondary">
          {t("Free. Change the words and colors after.")}
        </p>
        <div className="mb-examples" data-wide={document.canvas.width > document.canvas.height}>
          {examples.map((example) => (
            <Example
              key={example.id}
              document={document}
              scene={example.scene}
              name={t(example.name)}
              hint={t(example.good_for)}
              disabled={readOnly || working}
              onPick={() => onChange(example.drawn)}
            />
          ))}
        </div>
      </div>
    );
  }

  const controls = custom.controls ?? [];
  const older = drawings.filter(({ custom: made }) => !same(made, custom));
  return (
    <div>
      {controls.length > 0 ? (
        <section aria-label={t("Words and colors")} inert={readOnly}>
          {controls.map((control, i) => (
            <ControlField
              key={`${scene.scene_id}-${control.key}`}
              control={control}
              style={document.style_tokens}
              onFocus={() => void showText(control)}
              onChange={(value) =>
                onChange({
                  ...custom,
                  controls: controls.map((c, at) => (at === i ? { ...c, value } : c)),
                })
              }
            />
          ))}
        </section>
      ) : null}
      {problems.length > 0 ? (
        <div role="status" className="mb-draw-problems">
          <Warning size={18} weight="fill" aria-hidden="true" />
          <ul>
            {problems.slice(0, 3).map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {filmed && custom.over !== undefined && custom.over !== null ? (
        <label className="mb-check">
          <input
            type="checkbox"
            checked={Boolean(custom.over)}
            disabled={readOnly}
            onChange={(e) => onChange({ ...custom, over: e.target.checked || undefined })}
          />
          {t("Show the footage behind it")}
        </label>
      ) : null}
      <div className="border-t border-line pt-5">{form}</div>
      {older.length > 0 ? (
        <>
          <h3 className="mb-draw-title">{t("Earlier versions")}</h3>
          <ul className="mb-versions">
            {older.map((drawing) => (
              <li key={drawing.id}>
                <button
                  type="button"
                  disabled={readOnly || working}
                  onClick={() => onChange(drawing.custom)}
                >
                  <SceneThumb
                    document={document}
                    scene={{ ...scene, custom: drawing.custom }}
                    assetUrls={{ ...assetUrls, ...drawing.asset_urls }}
                  />
                  <span>
                    <strong>{drawing.custom.request}</strong>
                    <small>
                      {new Date(drawing.made_at).toLocaleString(dateLocale(), {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                    </small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <div className="mt-6 flex flex-wrap gap-x-5 border-t border-line pt-4" inert={readOnly}>
        <button type="button" className="mb-text-btn" onClick={() => setFresh(true)}>
          {t("Draw something new")}
        </button>
        <button type="button" className="mb-text-btn" onClick={() => onChange(undefined)}>
          {t("Back to the layout")}
        </button>
      </div>
    </div>
  );
};
