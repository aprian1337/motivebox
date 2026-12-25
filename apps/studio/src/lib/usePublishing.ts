import { useCallback, useEffect, useRef, useState } from "react";
import { studioApi, type MakeShortRequest, type PublishingResponse } from "./api.js";
import { SAMPLE_PUBLISHING } from "./samplePublishing.js";
import type { Studio } from "./useStudio.js";
import { t } from "./i18n.js";

const SHORTS_POLL_MS = 1500;
const making = (status: string) => status === "queued" || status === "running";

/** The check, the words, the picture and the Shorts of the open episode, as they are stored. */
export function usePublishing(studio: Studio) {
  const { demo, production, saveState, videoId } = studio;
  const [publishing, setPublishing] = useState<PublishingResponse | null>(
    demo ? SAMPLE_PUBLISHING : null
  );
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);

  const reload = useCallback(async () => {
    if (!videoId) return;
    const turn = ++latest.current;
    try {
      const next = await studioApi.getPublishing(videoId);
      if (turn !== latest.current) return;
      setPublishing(next);
      setError(null);
    } catch (err) {
      if (turn === latest.current) setError(err instanceof Error ? err.message : String(err));
    }
  }, [videoId]);

  // The check looks at what is stored, so it follows every save and every finished job.
  useEffect(() => {
    if (saveState === "saved") void reload();
  }, [production, reload, saveState]);

  // A Short is an episode of its own, so its job does not report here.
  const waiting = publishing?.shorts.some((short) => making(short.status)) ?? false;
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(() => void reload(), SHORTS_POLL_MS);
    return () => window.clearInterval(timer);
  }, [reload, waiting]);

  const judge = async (key: string, accepted: boolean) => {
    const change = (prev: PublishingResponse | null) =>
      prev && {
        ...prev,
        readiness: {
          ...prev.readiness,
          findings: prev.readiness.findings.map((f) => (f.key === key ? { ...f, accepted } : f)),
        },
      };
    setPublishing(change);
    if (!videoId) return;
    try {
      await studioApi.judgeFinding(videoId, key, accepted);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
    await reload();
  };

  const saveWords = async (words: { intro: string; tags: string[] }) => {
    if (!videoId) return;
    try {
      const kit = await studioApi.savePublishWords(videoId, words);
      setPublishing((prev) => prev && { ...prev, kit });
      setError(null);
    } catch (err) {
      setError(t("Could not save: {v}", { v: err instanceof Error ? err.message : String(err) }));
    }
  };

  const { makeShort: order } = studio;
  const makeShort = async (body: MakeShortRequest) => {
    await order(body);
    await reload();
  };

  return { publishing, error, reload, judge, saveWords, makeShort };
}

export type Publishing = ReturnType<typeof usePublishing>;
