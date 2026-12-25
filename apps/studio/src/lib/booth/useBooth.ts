import { useCallback, useEffect, useRef, useState } from "react";
import { t } from "../i18n.js";
import { Meter } from "./meter.js";
import type { Part } from "./parts.js";
import { RATE, joinTakes, measure, trimmed, unpack } from "./sound.js";
import { dropTakes, keepTake, takesOf, type Take } from "./takes.js";

/** What the server takes as one narration. */
export const LONGEST_SEC = 600;
const COUNT_FROM = 3;
const COUNT_MS = 650;
/** People press a moment before their last word has faded. */
const TAIL_MS = 180;

export type Activity = "still" | "counting" | "recording" | "playing";

export interface MicSettings {
  deviceId: string | null;
  /** Lets the browser take out fans and traffic. */
  clean: boolean;
}

/** Safari on phones: says that this page records and plays, so takes come from the loudspeaker. */
function claimAudio(type: "play-and-record" | "auto") {
  const session = (navigator as { audioSession?: { type: string } }).audioSession;
  if (session) session.type = type;
}

function micProblem(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError") {
    return t(
      "The browser blocks the microphone. Allow it in the settings of this site, beside the address, then try again."
    );
  }
  if (name === "NotFoundError" || name === "OverconstrainedError") {
    return t("No microphone was found. Plug one in and try again.");
  }
  if (name === "NotReadableError") {
    return t("Another app is using the microphone. Close it and try again.");
  }
  return t("This browser cannot record. Upload a file instead.");
}

/** The microphone, the takes and what happens with them. */
export function useBooth(videoId: string, parts: Part[]) {
  const [meter] = useState(() => new Meter());
  const [mic, setMic] = useState<"off" | "asking" | "on">("off");
  const [settings, setSettings] = useState<MicSettings>({ deviceId: null, clean: true });
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [takes, setTakes] = useState<Record<string, Take> | null>(null);
  const [current, setCurrent] = useState(0);
  const [activity, setActivity] = useState<Activity>("still");
  const [count, setCount] = useState(0);
  /** Parts whose recording is being looked at. */
  const [checking, setChecking] = useState<string[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [unkept, setUnkept] = useState(false);

  const context = useRef<AudioContext | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const micNode = useRef<AnalyserNode | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef(0);
  /** Rises with every new thing that is done, so that what was started before gives up. */
  const turn = useRef(0);
  const player = useRef<AudioBufferSourceNode | null>(null);
  const alive = useRef(true);
  const activityNow = useRef(activity);
  activityNow.current = activity;

  useEffect(() => {
    let active = true;
    void takesOf(videoId).then((kept) => active && setTakes(kept));
    return () => {
      active = false;
    };
  }, [videoId]);

  /** Has to run inside a press, or phones keep it silent. */
  const wake = useCallback(() => {
    context.current ??= new AudioContext();
    if (context.current.state !== "running") void context.current.resume();
    return context.current;
  }, []);

  const hush = useCallback(() => {
    turn.current += 1;
    window.clearTimeout(timer.current);
    if (player.current) {
      player.current.onended = null;
      player.current.stop();
      player.current = null;
    }
    meter.played = null;
    meter.source = micNode.current;
  }, [meter]);

  const closeMic = useCallback(() => {
    stream.current?.getTracks().forEach((track) => {
      track.onended = null;
      track.stop();
    });
    stream.current = null;
    micNode.current = null;
  }, []);

  /** Ends the take that is running. It is kept in the background. */
  const endTake = useCallback(async () => {
    const running = recorder.current;
    recorder.current = null;
    if (running?.state !== "recording") return;
    await new Promise((resolve) => setTimeout(resolve, TAIL_MS));
    if (running.state === "recording") running.stop();
  }, []);

  const openMic = useCallback(
    async (wanted: MicSettings): Promise<boolean> => {
      const audio = wake();
      setProblem(null);
      setMic("asking");
      closeMic();
      try {
        claimAudio("play-and-record");
        const opened = await navigator.mediaDevices.getUserMedia({
          audio: {
            ...(wanted.deviceId ? { deviceId: { exact: wanted.deviceId } } : {}),
            // Made for calls. It thins out a voice that is recorded alone.
            echoCancellation: false,
            noiseSuppression: wanted.clean,
            autoGainControl: true,
          },
        });
        if (!alive.current) {
          opened.getTracks().forEach((track) => track.stop());
          return false;
        }
        stream.current = opened;
        const node = audio.createAnalyser();
        node.fftSize = 1024;
        audio.createMediaStreamSource(opened).connect(node);
        micNode.current = node;
        meter.source = node;
        const [track] = opened.getAudioTracks();
        track.onended = () => {
          closeMic();
          meter.source = null;
          setMic("off");
          setActivity("still");
          void endTake();
          setProblem(t("The microphone was unplugged. What you said until then is kept."));
        };
        const found = await navigator.mediaDevices.enumerateDevices().catch(() => []);
        setDevices(found.filter((d) => d.kind === "audioinput" && d.deviceId));
        setSettings({ ...wanted, deviceId: track.getSettings().deviceId ?? wanted.deviceId });
        setMic("on");
        return true;
      } catch (error) {
        if (!alive.current) return false;
        setMic("off");
        setProblem(micProblem(error));
        return false;
      }
    },
    [closeMic, endTake, meter, wake]
  );

  const check = useCallback(
    async (part: Part, recording: Blob) => {
      setChecking((ids) => [...ids, part.id]);
      try {
        const found = measure(await unpack(recording));
        if (!found) throw new Error("silence");
        const take: Take = { ...found, recording, at: Date.now() };
        const kept = await keepTake(videoId, part.id, take);
        if (!alive.current) return;
        if (!kept) setUnkept(true);
        setTakes((all) => ({ ...all, [part.id]: take }));
      } catch {
        if (alive.current) {
          setProblem(
            t("No voice was heard in one of the parts. Check the microphone and read it again.")
          );
        }
      } finally {
        if (alive.current) setChecking((ids) => ids.filter((id) => id !== part.id));
      }
    },
    [videoId]
  );

  const roll = useCallback(
    (index: number) => {
      const part = parts[index];
      if (!stream.current || !part) return;
      const chunks: Blob[] = [];
      const next = new MediaRecorder(stream.current, { audioBitsPerSecond: 192_000 });
      next.ondataavailable = (e) => chunks.push(e.data);
      next.onstop = () => void check(part, new Blob(chunks, { type: next.mimeType }));
      next.start();
      recorder.current = next;
      setCurrent(index);
      setActivity("recording");
    },
    [check, parts]
  );

  /** Counts down and records a part. */
  const record = useCallback(
    async (index: number) => {
      hush();
      const mine = turn.current;
      setProblem(null);
      setCurrent(index);
      wake();
      if (!stream.current && !(await openMic(settings))) return;
      if (turn.current !== mine) return;
      setActivity("counting");
      const tick = (left: number) => {
        if (left === 0) return roll(index);
        setCount(left);
        timer.current = window.setTimeout(() => tick(left - 1), COUNT_MS);
      };
      tick(COUNT_FROM);
    },
    [hush, openMic, roll, settings, wake]
  );

  const stop = useCallback(() => {
    hush();
    setActivity("still");
    void endTake();
  }, [endTake, hush]);

  /** Ends this part and goes straight on with the next one. */
  const next = useCallback(async () => {
    const index = current + 1;
    hush();
    const mine = turn.current;
    if (index >= parts.length) setActivity("still");
    await endTake();
    if (turn.current === mine && index < parts.length) roll(index);
  }, [current, endTake, hush, parts.length, roll]);

  const choose = useCallback(
    (index: number) => {
      stop();
      setProblem(null);
      setCurrent(index);
    },
    [stop]
  );

  /** Plays takes the way they will sound in the episode. */
  const play = useCallback(
    async (from: number, all: boolean) => {
      hush();
      const mine = turn.current;
      const audio = wake();
      setActivity("playing");
      const last = all ? parts.length - 1 : from;
      for (let i = from; i <= last; i += 1) {
        const take = takes?.[parts[i].id];
        if (!take) continue;
        const sound = await unpack(take.recording)
          .then((samples) => trimmed(samples, take))
          .catch(() => null);
        if (turn.current !== mine || !alive.current) return;
        if (!sound) continue;
        setCurrent(i);
        const buffer = audio.createBuffer(1, sound.length, RATE);
        buffer.copyToChannel(sound, 0);
        const source = audio.createBufferSource();
        source.buffer = buffer;
        const node = audio.createAnalyser();
        node.fftSize = 1024;
        source.connect(node).connect(audio.destination);
        const start = audio.currentTime + (i > from ? parts[i].pauseSec : 0);
        meter.source = node;
        meter.played = () =>
          Math.max(0, Math.min(1, (audio.currentTime - start) / buffer.duration));
        player.current = source;
        await new Promise<void>((resolve) => {
          source.onended = () => resolve();
          source.start(start);
        });
        if (turn.current !== mine) return;
      }
      hush();
      setActivity("still");
    },
    [hush, meter, parts, takes, wake]
  );

  /** One file with everything in it. */
  const finish = useCallback(
    (onProgress: (share: number) => void) =>
      joinTakes(
        parts.flatMap((part) => {
          const take = takes?.[part.id];
          return take ? [{ ...take, pauseSec: part.pauseSec }] : [];
        }),
        onProgress
      ),
    [parts, takes]
  );

  const forget = useCallback(async () => {
    stop();
    setCurrent(0);
    setTakes({});
    await dropTakes(videoId, Object.keys(takes ?? {}));
  }, [stop, takes, videoId]);

  // A phone cuts the microphone off when the page goes away. The take until then is kept.
  useEffect(() => {
    const onHide = () => {
      if (!document.hidden) return;
      const busy = activityNow.current;
      if (busy === "recording") {
        setProblem(
          t("Recording stopped because you left this page. Listen to it before you go on.")
        );
      }
      if (busy !== "still") stop();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [stop]);

  const awake = activity === "recording" || activity === "counting";
  useEffect(() => {
    if (!awake || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let over = false;
    navigator.wakeLock.request("screen").then(
      (held) => {
        lock = held;
        if (over) void held.release();
      },
      () => undefined
    );
    return () => {
      over = true;
      void lock?.release();
    };
  }, [awake]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      hush();
      if (recorder.current?.state === "recording") recorder.current.stop();
      recorder.current = null;
      closeMic();
      claimAudio("auto");
      void context.current?.close();
      context.current = null;
    };
  }, [closeMic, hush]);

  const lengthSec = parts.reduce((sum, part) => {
    const take = takes?.[part.id];
    return take ? sum + take.to - take.from + part.pauseSec : sum;
  }, 0);

  return {
    meter,
    mic,
    settings,
    devices,
    openMic,
    takes: takes ?? {},
    loaded: takes !== null,
    current,
    choose,
    activity,
    count,
    checking,
    problem,
    unkept,
    record,
    stop,
    next,
    play,
    finish,
    forget,
    lengthSec,
    left: parts.filter((part) => !takes?.[part.id]).length,
  };
}

export type Booth = ReturnType<typeof useBooth>;
