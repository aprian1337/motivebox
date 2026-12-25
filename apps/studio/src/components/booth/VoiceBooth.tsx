import React, { useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowRight, Microphone, Pause, Play, X } from "@phosphor-icons/react";
import type { StyleTokens } from "@motivebox/contracts";
import { clockText } from "../../lib/chapters.js";
import { boothColors } from "../../lib/booth/colors.js";
import { useMeter } from "../../lib/booth/meter.js";
import type { Part } from "../../lib/booth/parts.js";
import { KEPT_DAYS } from "../../lib/booth/takes.js";
import { LONGEST_SEC, useBooth, type Booth } from "../../lib/booth/useBooth.js";
import type { Price } from "../../lib/api.js";
import { t, tx } from "../../lib/i18n.js";
import { useMedia } from "../../lib/useMedia.js";
import { Cost } from "../billing/Cost.js";
import { BoothHost, type HostDrawings } from "./BoothHost.js";
import { Prompter } from "./Prompter.js";
import { Strip } from "./Strip.js";

const VERDICTS = {
  quiet: t("This part is very quiet. Come closer to the microphone and read it again."),
  clipped: t("This part is too loud in places and crackles. Move back a little and read it again."),
  noisy: t("The room can be heard in this part. A fan or a window may be the reason."),
};

type Hearing = "nothing" | "quiet" | "loud" | "good";

/** Listens for a moment before the first take, because a bad microphone ruins all of them. */
const MicCheck: React.FC<{ booth: Booth; host: string; onReady: () => void }> = ({
  booth,
  host,
  onReady,
}) => {
  const { devices, meter, mic, openMic, problem, settings } = booth;
  const [hearing, setHearing] = useState<Hearing>("nothing");
  const loudest = useRef(0);
  const bar = useRef<HTMLElement>(null);
  useMeter(
    meter,
    ({ level, voiced, dt }) => {
      bar.current?.style.setProperty("transform", `scaleX(${level.toFixed(3)})`);
      loudest.current = Math.max(loudest.current * (1 - dt * 0.25), voiced ? level : 0);
      const peak = loudest.current;
      if (voiced) setHearing(peak > 0.94 ? "loud" : peak < 0.42 ? "quiet" : "good");
    },
    mic === "on"
  );
  if (mic !== "on") {
    return (
      <div className="booth-check">
        <h2>{t("Read it yourself. Your words are on this screen.")}</h2>
        <p>{t("You read one part at a time. A slip costs one part, never the whole recording.")}</p>
        <button
          type="button"
          className="booth-main"
          disabled={mic === "asking"}
          onClick={() => void openMic(settings)}
        >
          <Microphone size={20} weight="fill" aria-hidden="true" />
          {mic === "asking" ? t("Waiting for the browser...") : t("Turn on the microphone")}
        </button>
        {problem ? (
          <p role="alert" className="booth-problem">
            {problem}
          </p>
        ) : null}
      </div>
    );
  }
  return (
    <div className="booth-check">
      <h2>{t("Say anything. {host} says it with you.", { host })}</h2>
      <div className="booth-level" data-hearing={hearing} aria-hidden="true">
        <i ref={bar} />
      </div>
      <p role="status" className="min-h-[3em]">
        {
          {
            nothing: t("Nothing heard yet."),
            quiet: t("I hear you, but only just. Come closer, about a hand away."),
            loud: t("That is very loud. Move back a little."),
            good: t("That sounds good."),
          }[hearing]
        }
      </p>
      <div className="booth-settings">
        {devices.length > 1 ? (
          <label>
            <span>{t("Microphone")}</span>
            <select
              value={settings.deviceId ?? ""}
              onChange={(e) => void openMic({ ...settings, deviceId: e.target.value })}
            >
              {devices.map((device, i) => (
                <option key={device.deviceId} value={device.deviceId}>
                  {device.label || t("Microphone {n}", { n: i + 1 })}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <label className="booth-tick">
          <input
            type="checkbox"
            checked={settings.clean}
            onChange={(e) => void openMic({ ...settings, clean: e.target.checked })}
          />
          <span>{t("Reduce noise from the room")}</span>
        </label>
      </div>
      <button type="button" className="booth-main" onClick={onReady}>
        {t("Start reading")}
        <ArrowRight size={18} weight="bold" aria-hidden="true" />
      </button>
    </div>
  );
};

/** The ring around the button shows that the microphone hears something. */
const RecordButton: React.FC<{ booth: Booth }> = ({ booth }) => {
  const { activity, current, meter, record, stop } = booth;
  const root = useRef<HTMLButtonElement>(null);
  const live = activity === "recording" || activity === "counting";
  useMeter(
    meter,
    ({ level }) => root.current?.style.setProperty("--voice", level.toFixed(3)),
    activity === "recording"
  );
  return (
    <button
      ref={root}
      type="button"
      className="booth-record"
      data-live={live}
      aria-label={live ? t("Stop recording") : t("Record this part")}
      onClick={() => (live ? stop() : void record(current))}
    >
      {activity === "counting" ? (
        <b key={booth.count} aria-hidden="true">
          {booth.count}
        </b>
      ) : (
        <i aria-hidden="true" />
      )}
    </button>
  );
};

const Clock: React.FC<{ booth: Booth }> = ({ booth }) => {
  const [seconds, setSeconds] = useState(0);
  const recording = booth.activity === "recording";
  useEffect(() => {
    setSeconds(0);
    if (!recording) return;
    const timer = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, [recording, booth.current]);
  return <span className="mb-mono">{clockText(seconds * 1000)}</span>;
};

export interface VoiceBoothProps {
  videoId: string;
  parts: Part[];
  look: StyleTokens;
  host: HostDrawings;
  targetSec: number;
  minutePrice?: Price;
  /** True when it was taken as the narration. */
  onUse: (recording: Blob) => Promise<boolean>;
  onClose: () => void;
}

/** Reading the script into the microphone, on a stage in the look of the episode. */
export const VoiceBooth: React.FC<VoiceBoothProps> = ({
  videoId,
  parts,
  look,
  host,
  targetSec,
  minutePrice,
  onUse,
  onClose,
}) => {
  const booth = useBooth(videoId, parts);
  const {
    activity,
    checking,
    current,
    left,
    lengthSec,
    loaded,
    next,
    play,
    problem,
    record,
    stop,
  } = booth;
  const [reading, setReading] = useState(false);
  const [asking, setAsking] = useState(false);
  /** How much is packed, 0 to 1. Null while nothing is sent. */
  const [sending, setSending] = useState<number | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const keys = useMedia("(hover: hover) and (pointer: fine)");
  const take = booth.takes[parts[current].id];
  const live = activity === "recording" || activity === "counting";
  const isLast = current === parts.length - 1;
  const tooLong = lengthSec > LONGEST_SEC;
  const complete = loaded && left === 0 && checking.length === 0;

  // Somebody who comes back goes on where they stopped.
  const begun = useRef(false);
  useEffect(() => {
    if (!loaded || begun.current) return;
    begun.current = true;
    const open = parts.findIndex((part) => !booth.takes[part.id]);
    if (open === 0) return;
    booth.choose(open < 0 ? 0 : open);
    setReading(true);
  }, [booth, loaded, parts]);

  const onKey = (e: React.KeyboardEvent) => {
    if (!reading || e.repeat || sending !== null) return;
    const onControl = (e.target as HTMLElement).closest("button, select, input, a");
    if (e.key === " " && (!onControl || live)) {
      e.preventDefault();
      if (activity === "recording") void next();
      else if (activity === "counting" || activity === "playing") stop();
      else void record(current);
    }
  };

  const use = async () => {
    stop();
    setFailed(null);
    setSending(0);
    try {
      const file = await booth.finish(setSending);
      if (await onUse(file)) return onClose();
      setFailed(t("It was not sent. Your takes are safe, try again."));
    } catch {
      setFailed(
        t("The parts could not be put together. Listen to each one and read a broken one again.")
      );
    }
    setSending(null);
  };

  const verdict = take && take.verdict !== "good" ? VERDICTS[take.verdict] : null;
  const says =
    failed ??
    problem ??
    (tooLong
      ? t("A narration can be up to 10 minutes long. Shorten the script and come back.")
      : activity === "still" && !checking.includes(parts[current].id)
        ? verdict
        : null) ??
    (booth.unkept
      ? t("This browser does not keep takes. Use the recording before you close this page.")
      : null);

  const progress =
    left > 0
      ? tx("{done} of {count} parts, {length}", {
          done: parts.length - left,
          count: parts.length,
          length: clockText(lengthSec * 1000),
        })
      : t("All parts recorded, {length} of about {target}", {
          length: clockText(lengthSec * 1000),
          target: clockText(targetSec * 1000),
        });

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Content
          className="booth"
          style={boothColors(look)}
          data-activity={activity}
          data-view={reading ? "read" : "check"}
          aria-describedby={undefined}
          onKeyDown={onKey}
          onOpenAutoFocus={(e) => {
            // The space bar records, so it must not press the first button instead.
            e.preventDefault();
            (e.currentTarget as HTMLElement).focus();
          }}
          onEscapeKeyDown={(e) => {
            if (sending !== null) e.preventDefault();
            else if (activity !== "still") {
              e.preventDefault();
              stop();
            }
          }}
        >
          <header className="booth-top">
            <Dialog.Title>{t("Your voice")}</Dialog.Title>
            {reading ? (
              <button
                type="button"
                className="booth-quietly"
                disabled={live || sending !== null}
                onClick={() => {
                  stop();
                  setReading(false);
                }}
              >
                <Microphone size={18} aria-hidden="true" />
                {t("Microphone")}
              </button>
            ) : null}
            <Dialog.Close
              className="booth-icon"
              aria-label={t("Close")}
              disabled={sending !== null}
            >
              <X size={20} aria-hidden="true" />
            </Dialog.Close>
          </header>

          <div className="booth-stage">
            {reading ? (
              <Prompter booth={booth} parts={parts} />
            ) : (
              <MicCheck booth={booth} host={host.name} onReady={() => setReading(true)} />
            )}
            <BoothHost host={host} meter={booth.meter} on={activity !== "still" || !reading} />
          </div>

          <footer className="booth-foot" hidden={!reading}>
            <Strip booth={booth} parts={parts} />
            <p className="booth-says" role={says ? "alert" : undefined}>
              {says ??
                (activity === "recording"
                  ? t("The words follow your voice and wait when you pause.")
                  : null)}
            </p>
            <div className="booth-controls">
              <div className="booth-side">
                {live ? (
                  <Clock booth={booth} />
                ) : (
                  <>
                    <button
                      type="button"
                      className="booth-quietly"
                      disabled={sending !== null || (activity !== "playing" && !take)}
                      onClick={() =>
                        activity === "playing"
                          ? stop()
                          : void play(complete ? 0 : current, complete)
                      }
                    >
                      {activity === "playing" ? (
                        <Pause size={18} weight="fill" aria-hidden="true" />
                      ) : (
                        <Play size={18} weight="fill" aria-hidden="true" />
                      )}
                      {activity === "playing"
                        ? t("Stop")
                        : complete
                          ? t("Listen to all")
                          : t("Listen")}
                    </button>
                    {complete && activity !== "playing" ? (
                      <button
                        type="button"
                        className="booth-quietly booth-wide"
                        disabled={sending !== null}
                        onClick={() => void play(current, false)}
                      >
                        {t("Only this part")}
                      </button>
                    ) : null}
                  </>
                )}
              </div>
              <RecordButton booth={booth} />
              <div className="booth-side booth-right">
                {activity === "recording" ? (
                  <button type="button" className="booth-main" onClick={() => void next()}>
                    {isLast ? t("Finish") : t("Next part")}
                    <ArrowRight size={18} weight="bold" aria-hidden="true" />
                  </button>
                ) : complete && activity !== "counting" ? (
                  <button
                    type="button"
                    className="booth-main"
                    disabled={sending !== null || tooLong}
                    onClick={() => void use()}
                  >
                    {sending === null
                      ? t("Use it")
                      : sending < 1
                        ? t("Packing, {pct}%", { pct: Math.round(sending * 100) })
                        : t("Uploading...")}
                    {sending === null ? (
                      <Cost price={minutePrice} times={Math.ceil(lengthSec / 60)} />
                    ) : null}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="booth-quietly"
                    disabled={isLast || activity !== "still"}
                    onClick={() => booth.choose(current + 1)}
                  >
                    {t("Next part")}
                    <ArrowRight size={18} aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
            <div className="booth-under">
              <p>
                {progress}
                {left < parts.length && !live ? (
                  asking ? (
                    <>
                      {". "}
                      <button
                        type="button"
                        onClick={() => {
                          setAsking(false);
                          void booth.forget();
                        }}
                      >
                        {t("Yes, delete all takes")}
                      </button>{" "}
                      <button type="button" onClick={() => setAsking(false)}>
                        {t("Keep them")}
                      </button>
                    </>
                  ) : (
                    <>
                      {". "}
                      <span className="booth-wide">
                        {t("Kept in this browser for {days} days.", { days: KEPT_DAYS })}
                      </span>{" "}
                      <button
                        type="button"
                        disabled={sending !== null}
                        onClick={() => setAsking(true)}
                      >
                        {t("Delete")}
                      </button>
                    </>
                  )
                ) : null}
              </p>
              {keys ? (
                <p className="booth-keys">
                  {live
                    ? tx("{space} next part, {arrows} move the mark, {esc} stop", {
                        space: <kbd>{t("Space")}</kbd>,
                        arrows: <kbd>← →</kbd>,
                        esc: <kbd>Esc</kbd>,
                      })
                    : tx("{space} records", { space: <kbd>{t("Space")}</kbd> })}
                </p>
              ) : null}
            </div>
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
