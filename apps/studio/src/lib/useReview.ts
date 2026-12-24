import { useCallback, useEffect, useState } from "react";
import { studioApi, type ReviewResponse } from "./api.js";

/** 72000 is "1:12". */
export const moment = (ms: number) =>
  `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

/** The review link and the notes of the open episode, looked up again when the person comes back. */
export function useReview(videoId: string | null) {
  const [review, setReview] = useState<ReviewResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const change = useCallback(async (request: Promise<ReviewResponse>) => {
    try {
      setReview(await request);
      setError(null);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      return false;
    }
  }, []);

  useEffect(() => {
    setReview(null);
    if (!videoId) return;
    const load = () => {
      if (!window.document.hidden) void change(studioApi.getReview(videoId));
    };
    load();
    window.document.addEventListener("visibilitychange", load);
    return () => window.document.removeEventListener("visibilitychange", load);
  }, [change, videoId]);

  const openNotes = review?.notes.filter((n) => n.kind === "note" && !n.resolved_at).length ?? 0;
  return { review, error, change, openNotes };
}

export type Review = ReturnType<typeof useReview>;
