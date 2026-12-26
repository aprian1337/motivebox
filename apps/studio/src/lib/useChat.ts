import { useCallback, useEffect, useState } from "react";
import type { DeferredMediaAction } from "./api.js";

/** One thing that was said about a video, by its maker or by the AI. */
export interface ChatLine {
  id: string;
  from: "you" | "ai" | "problem";
  text: string;
  /** Paid work the AI proposes, until somebody says yes or no. */
  jobs?: DeferredMediaAction[];
  answered?: boolean;
}

const KEPT_LINES = 60;
const keyOf = (videoId: string) => `motivebox_chat_${videoId}`;

function kept(videoId: string): ChatLine[] {
  try {
    return JSON.parse(window.localStorage.getItem(keyOf(videoId)) ?? "[]") as ChatLine[];
  } catch {
    return [];
  }
}

/** What was asked for about one video. It stays in this browser. */
export function useChat(videoId: string) {
  const [lines, setLines] = useState(() => kept(videoId));
  useEffect(() => {
    try {
      window.localStorage.setItem(keyOf(videoId), JSON.stringify(lines));
    } catch {
      // Storage can be blocked. The conversation then lasts as long as the page.
    }
  }, [lines, videoId]);

  const say = useCallback((line: Omit<ChatLine, "id">) => {
    const id = crypto.randomUUID();
    setLines((prev) => [...prev, { ...line, id }].slice(-KEPT_LINES));
    return id;
  }, []);
  const answer = useCallback(
    (id: string) =>
      setLines((prev) => prev.map((line) => (line.id === id ? { ...line, answered: true } : line))),
    []
  );
  return { lines, say, answer };
}
