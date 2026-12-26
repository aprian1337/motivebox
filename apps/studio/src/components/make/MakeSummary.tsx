import React, { useEffect, useId, useState } from "react";
import { MagicWand } from "@phosphor-icons/react";
import { Modal } from "@motivebox/ui";
import type { StyleTokens } from "@motivebox/contracts";
import { ApiError, formatCredits, studioApi, type WholeVideoPrices } from "../../lib/api.js";
import { identityStyle } from "../../lib/episodeDefaults.js";
import { lengthText } from "../../lib/chapters.js";
import { LEVELS, modelName, type Level } from "../../lib/levels.js";
import type { Studio } from "../../lib/useStudio.js";
import { BUILT_IN_PROVIDER, BUILT_IN_VOICES, DEFAULT_BUILT_IN_VOICE } from "../../lib/voices.js";
import { numberLocale, t } from "../../lib/i18n.js";
import { Cost } from "../billing/Cost.js";
import { LengthField } from "../LengthField.js";
import { Bars } from "../LevelPicker.js";
import { LookPicker, LookSample } from "../LookPicker.js";

export type Aspect = "9:16" | "16:9";

/** Who speaks, in the words of the page where the voice is chosen. */
function voiceName({ identity, production }: Studio): string {
  if (production?.video.cast) return t("Every character in their own voice");
  const voice = (identity?.voice_bible_json ?? {}) as {
    provider?: string;
    voice_id?: string;
  };
  if (voice.provider !== BUILT_IN_PROVIDER) return voice.voice_id || t("The voice of the project");
  const id = voice.voice_id || DEFAULT_BUILT_IN_VOICE;
  return BUILT_IN_VOICES.find((one) => one.id === id)?.name ?? id;
}

const Row: React.FC<React.PropsWithChildren<{ name: string }>> = ({ name, children }) => (
  <div>
    <dt>{name}</dt>
    <dd>{children}</dd>
  </div>
);

/** One model for the whole video, each with what the video takes with it. */
const Models: React.FC<{
  prices: WholeVideoPrices;
  level: Level;
  onChange: (level: Level) => void;
}> = ({ prices, level, onChange }) => {
  const name = useId();
  return (
    <fieldset className="make-models">
      <legend>{t("AI model for the whole video")}</legend>
      {prices.options.map((option) => (
        <label key={option.level}>
          <input
            type="radio"
            name={name}
            checked={option.level === level}
            onChange={() => onChange(option.level)}
          />
          <Bars level={option.level} />
          <span>
            <strong>
              {LEVELS[option.level].name}
              {option.level === prices.usual ? <small>{t("Recommended")}</small> : null}
            </strong>
            <span>{LEVELS[option.level].line}</span>
            <span className="mb-mono">{modelName(option.model)}</span>
          </span>
          <Cost price={option.price} />
        </label>
      ))}
    </fieldset>
  );
};

/**
 * Everything that decides how a video turns out and what it takes, on one page, before AI starts. With
 * an idea it makes a new video, without one it finishes the open episode.
 */
export const MakeSummary: React.FC<{
  studio: Studio;
  /** What a new video is about. */
  idea?: string;
  look: StyleTokens;
  seconds: number;
  aspect: Aspect;
  onClose: () => void;
  /** AI is at work. A new video opens by itself. */
  onStarted?: () => void;
}> = ({ studio, idea, onClose, onStarted, ...start }) => {
  const [look, setLook] = useState(start.look);
  const [seconds, setSeconds] = useState(start.seconds);
  const [aspect, setAspect] = useState(start.aspect);
  const [picking, setPicking] = useState(false);
  const [chosen, setChosen] = useState<Level | null>(null);
  // By hand somebody has worked on it already, so a look at one scene comes first.
  const [lookFirst, setLookFirst] = useState(idea === undefined);
  const [fresh, setFresh] = useState<WholeVideoPrices | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const switchId = useId();

  const projectId = studio.project?.id;
  const isNew = idea !== undefined;
  useEffect(() => {
    if (!isNew || !projectId) return;
    let active = true;
    studioApi
      .getPromptVideoPrices(projectId, seconds)
      .then((next) => active && setFresh(next))
      .catch((err: Error) => active && setError(err.message));
    return () => {
      active = false;
    };
  }, [isNew, projectId, seconds]);

  const prices = isNew ? fresh : (studio.prices?.whole_video ?? null);
  const level = chosen ?? prices?.level ?? "smart";
  const option = prices?.options.find((one) => one.level === level);
  const total = option?.price.credits ?? 0;
  const first = option?.look.credits ?? 0;
  const now = lookFirst ? first : total;
  const balance = studio.billing?.pays_with_credits ? studio.billing.wallet.balance : null;
  const locked =
    (studio.identity?.locks_json as { enforce_palette?: boolean } | undefined)?.enforce_palette ===
    true;

  const pickLook = (next: StyleTokens) => {
    setLook(next);
    if (isNew) return;
    const { document, push } = studio.history;
    if (studio.hasScenes) push({ ...document, style_tokens: next });
    else void studio.updateEpisode({ look: next });
  };

  const make = async () => {
    setBusy(true);
    setError(null);
    try {
      if (isNew) {
        await studio.makeFromPrompt({
          prompt: idea,
          target_duration_sec: seconds,
          aspect_ratio: aspect,
          level,
          look: look === start.look ? null : look,
          look_first: lookFirst,
        });
      } else if (await studio.makeVideo(lookFirst ? "look" : "video", level)) {
        onStarted?.();
      }
      onClose();
    } catch (err) {
      setBusy(false);
      // A missing payment has a dialog of its own, and the prompt stays in its box.
      if (err instanceof ApiError && err.status === 402) onClose();
      else setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <Modal
      open
      onOpenChange={(open) => !open && !busy && onClose()}
      title={t("Before AI makes your video")}
      description={
        !isNew && studio.hasScenes
          ? t(
              "AI picks the pictures, sounds and cuts it recommends. Afterwards you change anything by asking."
            )
          : t(
              "AI picks the facts, words, pictures, music and cuts it recommends. Afterwards you change anything by asking."
            )
      }
    >
      <dl className="make-rows">
        <Row name={t("Video")}>
          <p className="line-clamp-2">{idea ?? studio.video?.title}</p>
        </Row>
        <Row name={t("Look")}>
          <LookSample value={look} />
          {locked ? null : (
            <button
              type="button"
              className="mb-text-btn"
              aria-expanded={picking}
              onClick={() => setPicking((now) => !now)}
            >
              {picking ? t("Done") : t("Change")}
            </button>
          )}
        </Row>
        {picking ? (
          <div className="make-looks">
            <LookPicker value={look} onChange={pickLook} />
          </div>
        ) : null}
        <Row name={t("Voice")}>{voiceName(studio)}</Row>
        {isNew ? null : (
          <Row name={t("Length")}>
            {lengthText(seconds)}, {aspect}
          </Row>
        )}
      </dl>
      {isNew ? (
        <div className="make-shape">
          <div>
            <label className="mb-label" htmlFor="make-length">
              {t("Length")}
            </label>
            <LengthField id="make-length" value={seconds} onChange={setSeconds} />
          </div>
          <div>
            <p className="mb-label" id="make-aspect">
              {t("Format")}
            </p>
            <div role="group" aria-labelledby="make-aspect" className="mb-segmented">
              {(["9:16", "16:9"] as const).map((one) => (
                <button
                  key={one}
                  type="button"
                  aria-pressed={aspect === one}
                  onClick={() => setAspect(one)}
                >
                  <i data-aspect={one} aria-hidden="true" />
                  {one}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}
      {prices ? <Models prices={prices} level={level} onChange={setChosen} /> : null}

      <div className="make-first">
        <p>
          <strong id={switchId}>{t("Show me one scene first")}</strong>
          <span>
            {first > 0
              ? t(
                  "AI stops after {credits}. You say yes, or ask for another look, before it makes the rest.",
                  { credits: formatCredits(first) }
                )
              : t("You say yes, or ask for another look, before it makes the rest.")}
          </span>
        </p>
        <button
          type="button"
          role="switch"
          aria-checked={lookFirst}
          aria-labelledby={switchId}
          className="mb-switch"
          onClick={() => setLookFirst((on) => !on)}
        />
      </div>

      <div className="make-go">
        {error ? (
          <p role="alert" className="!text-err">
            {error}
          </p>
        ) : null}
        <button
          type="button"
          className="mb-btn mb-btn-primary mb-btn-lg w-full"
          disabled={busy || !option || studio.readOnly}
          onClick={() => void make()}
        >
          {busy ? null : <MagicWand size={18} aria-hidden="true" />}
          {busy ? t("Starting...") : lookFirst ? t("Make the first scene") : t("Make the video")}
          {busy ? null : <Cost price={lookFirst ? option?.look : option?.price} />}
        </button>
        <p>
          {balance === null
            ? null
            : balance < now
              ? t("You have {balance}, which is {missing} short.", {
                  balance: formatCredits(balance),
                  missing: (now - balance).toLocaleString(numberLocale()),
                })
              : t("You have {balance}.", {
                  balance: formatCredits(balance),
                })}{" "}
          {isNew && total > 0 ? t("Prices are close estimates until the script is there.") : null}
        </p>
      </div>
    </Modal>
  );
};

/** The same page for the open episode, with what is known about it. */
export const FinishSummary: React.FC<{
  studio: Studio;
  onClose: () => void;
  onStarted?: () => void;
}> = ({ studio, onClose, onStarted }) => {
  const { video, production, identity, history, hasScenes } = studio;
  if (!video) return null;
  const { width, height } = history.document.canvas;
  const narrated = production?.narration?.duration_ms;
  const wide = hasScenes ? width > height : video.aspect_ratio === "16:9";
  return (
    <MakeSummary
      studio={studio}
      look={hasScenes ? history.document.style_tokens : (video.look ?? identityStyle(identity))}
      seconds={narrated ? Math.round(narrated / 1000) : video.target_duration_sec}
      aspect={wide ? "16:9" : "9:16"}
      onClose={onClose}
      onStarted={onStarted}
    />
  );
};
