import { useCallback, useEffect, useState } from "react";
import { ApiError, studioApi, type IdeaBoard, type IdeaResponse, type Level } from "./api.js";
import { SAMPLE_IDEAS } from "./sampleIdeas.js";
import type { Studio } from "./useStudio.js";

const POLL_MS = 1200;
const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** The topic ideas of the open project. The demo has its own, and answers stay in the page. */
export function useIdeas(studio: Studio) {
  const { demo } = studio;
  const projectId = studio.project?.id ?? null;
  const [board, setBoard] = useState<IdeaBoard | null>(demo ? SAMPLE_IDEAS : null);
  const [error, setError] = useState<string | null>(null);

  const read = useCallback(async () => {
    if (!projectId) return;
    setBoard(await studioApi.listIdeas(projectId));
  }, [projectId]);

  useEffect(() => {
    if (demo) return;
    let active = true;
    setBoard(null);
    setError(null);
    if (projectId) {
      studioApi
        .listIdeas(projectId)
        .then((next) => active && setBoard(next))
        .catch((err: unknown) => active && setError(messageOf(err)));
    }
    return () => {
      active = false;
    };
  }, [demo, projectId]);

  const search = board?.search ?? null;
  const looking = search?.status === "queued" || search?.status === "running";
  useEffect(() => {
    if (!looking || demo) return;
    // A missed answer is asked for again the next time.
    const timer = window.setInterval(() => void read().catch(() => undefined), POLL_MS);
    return () => window.clearInterval(timer);
  }, [demo, looking, read]);

  const find = async (wish: string, level: Level) => {
    if (!projectId) return;
    setError(null);
    try {
      await studioApi.findIdeas(projectId, wish.trim() || null, level);
      await read();
    } catch (err) {
      // A missing payment has a dialog of its own.
      if (!(err instanceof ApiError && err.status === 402)) setError(messageOf(err));
    }
  };

  const answer = async (idea: IdeaResponse, status: IdeaResponse["status"]) => {
    const put = (next: IdeaResponse) =>
      setBoard((prev) =>
        prev ? { ...prev, ideas: prev.ideas.map((i) => (i.id === next.id ? next : i)) } : prev
      );
    setError(null);
    put({ ...idea, status });
    if (demo || !projectId) return;
    try {
      put(await studioApi.answerIdea(projectId, idea.id, status));
    } catch (err) {
      put(idea);
      setError(messageOf(err));
    }
  };

  const makeEpisode = async (idea: IdeaResponse) => {
    setError(null);
    try {
      await studio.makeFromIdea(idea.id);
    } catch (err) {
      setError(messageOf(err));
    }
  };

  return { board, search, looking, error, find, answer, makeEpisode, retry: read };
}
