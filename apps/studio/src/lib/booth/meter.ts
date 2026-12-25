import { useEffect, useRef } from "react";

export interface Reading {
  /** For a picture, 0 to 1. */
  level: number;
  /** Somebody speaks now, or did a moment ago. */
  voiced: boolean;
  /** Seconds since the last reading. */
  dt: number;
  /** How much of the part has been played, while one plays. */
  played: number | null;
}

type Listener = (reading: Reading) => void;

const QUIETEST_DB = -52;
const LOUDEST_DB = -10;
/** A breath between two words does not count as silence. */
const HOLD_MS = 240;

/** Reads an analyser on every frame, for everything on screen that moves with a voice. */
export class Meter {
  /** What is listened to now: the microphone or a take. */
  source: AnalyserNode | null = null;
  played: (() => number) | null = null;
  private listeners = new Set<Listener>();
  private frame = 0;
  private last = 0;
  private heardAt = 0;
  private floor = 0.01;
  private samples = new Float32Array(1024);

  listen(listener: Listener): () => void {
    this.listeners.add(listener);
    if (this.listeners.size === 1) {
      this.last = performance.now();
      this.frame = requestAnimationFrame(this.read);
    }
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) cancelAnimationFrame(this.frame);
    };
  }

  private read = (now: number) => {
    this.frame = requestAnimationFrame(this.read);
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    let loud = 0;
    if (this.source) {
      this.source.getFloatTimeDomainData(this.samples);
      for (const v of this.samples) loud += v * v;
      loud = Math.sqrt(loud / this.samples.length);
      // Falls at once and rises slowly, so it settles on the sound of the room.
      this.floor = Math.max(0.0008, Math.min(loud, this.floor * (1 + dt * 0.25)));
      if (loud > Math.max(0.006, this.floor * 3)) this.heardAt = now;
    }
    const db = 20 * Math.log10(loud || 1e-6);
    const reading: Reading = {
      level: Math.max(0, Math.min(1, (db - QUIETEST_DB) / (LOUDEST_DB - QUIETEST_DB))),
      voiced: this.source !== null && now - this.heardAt < HOLD_MS,
      dt,
      played: this.played?.() ?? null,
    };
    for (const listener of this.listeners) listener(reading);
  };
}

export function useMeter(meter: Meter, listener: Listener, on = true): void {
  const latest = useRef(listener);
  latest.current = listener;
  useEffect(
    () => (on ? meter.listen((reading) => latest.current(reading)) : undefined),
    [meter, on]
  );
}
