import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SceneDocumentV1, StyleTokens } from "@motivebox/contracts";
import {
  ApiError,
  onPaymentNeeded,
  onSignedOut,
  studioApi,
  type BillingResponse,
  type Cast,
  type CharacterResponse,
  type EpisodeSummary,
  type HealthResponse,
  type IdentityVersionResponse,
  type JobRecord,
  type JobStage,
  type MakeShortRequest,
  type Language,
  type ProductionResponse,
  type ProjectLogo,
  type ProjectResponse,
  type ProviderKeyResponse,
  type PromptVideoRequest,
  type RunResponse,
  type RunUntil,
  type SessionResponse,
  type SuggestionAnswers,
  type SuggestionInbox,
  type Level,
  type VideoPrices,
  type Work,
  type YoutubeUploadRequest,
} from "./api.js";
import { dropAllTakes } from "./booth/takes.js";
import { DEFAULT_BGM_ASSET_URLS } from "./audioCatalog.js";
import { mergeDocuments, sameDocument } from "./mergeDocuments.js";
import { STARTER_ASSET_URLS, STARTER_SCENE_DOCUMENT } from "./sampleProject.js";
import { exampleOf } from "../examples/index.js";
import { useOwnMedia } from "./ownMedia.js";
import { useDocumentHistory } from "./useDocumentHistory.js";
import { fromServer, t } from "./i18n.js";

export type Connection = "connecting" | "online" | "offline" | "signed_out";
export type SaveState = "saved" | "saving" | "error";

export interface StudioJob {
  id: string;
  stage: string;
  status: string;
  progressPct: number;
  sceneId: string | null;
  error: string | null;
}

export interface NewProject {
  name: string;
  about: string;
  language: Language;
  default_aspect_ratio: "9:16" | "16:9";
  style: StyleTokens;
}

export interface NewEpisode {
  title: string;
  topic_brief: string;
  target_duration_sec: number;
  aspect_ratio: "9:16" | "16:9";
}

const AUTOSAVE_MS = 700;
/** Until then a film prepares what its scenes share. */
const FILM_SCENES_FROM_PCT = 35;
const RUN_POLL_MS = 2000;
const isActive = (status: string) => status === "queued" || status === "running";
const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err));
const videoFromUrl = () => new URLSearchParams(window.location.search).get("video");

/** Opening an episode is a page of its own, so the browser's back button returns to the library. */
function setVideoInUrl(videoId: string | null) {
  if (videoFromUrl() === videoId) return;
  const url = new URL(window.location.href);
  if (videoId) url.searchParams.set("video", videoId);
  else url.searchParams.delete("video");
  window.history.pushState(null, "", url);
}

/**
 * Everything the Studio screens share: the selected channel and episode, the scene document with
 * undo and autosave, and running jobs. Without a server it serves the demo episode instead, and
 * edits stay in the page.
 */
export function useStudio(enabled: boolean) {
  const [connection, setConnection] = useState<Connection>("connecting");
  const [health, setHealth] = useState<HealthResponse | null>(null);
  /** Null in local mode, which has no accounts. */
  const [account, setAccount] = useState<SessionResponse | null>(null);
  const [providerKeys, setProviderKeys] = useState<ProviderKeyResponse[]>([]);
  /** Null in local mode, which costs nothing. */
  const [billing, setBilling] = useState<BillingResponse | null>(null);
  const [prices, setPrices] = useState<VideoPrices | null>(null);
  const [paywall, setPaywall] = useState<ApiError | null>(null);
  const [projects, setProjects] = useState<ProjectResponse[]>([]);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [videos, setVideos] = useState<EpisodeSummary[]>([]);
  const [videoId, setVideoId] = useState<string | null>(null);
  const [identity, setIdentity] = useState<IdentityVersionResponse | null>(null);
  const [inbox, setInbox] = useState<SuggestionInbox | null>(null);
  const projectRef = useRef<string | null>(null);
  const [characters, setCharacters] = useState<CharacterResponse[]>([]);
  const [production, setProduction] = useState<ProductionResponse | null>(null);
  /** The newest order to make everything in one go, also when a program gave it. */
  const [wholeRun, setWholeRun] = useState<RunResponse | null>(null);
  const [jobs, setJobs] = useState<Record<string, StudioJob>>({});
  const [script, setScriptState] = useState("");
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [error, setError] = useState<string | null>(null);
  const history = useDocumentHistory(STARTER_SCENE_DOCUMENT);

  // The autosave loop runs outside React's render cycle, so it reads the latest values here.
  const current = useRef({
    document: history.document,
    script: "",
    videoId: null as string | null,
    readOnly: false,
  });
  current.current.document = history.document;
  current.current.script = script;
  current.current.videoId = videoId;
  const saved = useRef<{
    document: SceneDocumentV1 | null;
    revision: number;
    script: string;
  }>({
    document: null,
    revision: 0,
    script: "",
  });
  const queue = useRef<Promise<void>>(Promise.resolve());
  /** Stores the cast of a story that was changed a moment ago. */
  const waitingCast = useRef<(() => Promise<void>) | null>(null);

  /** Saves and reloads never overlap, so revisions always advance one at a time. */
  const enqueue = useCallback((task: () => Promise<void>) => {
    const next = queue.current.then(task, task);
    queue.current = next.catch(() => undefined);
    return next;
  }, []);

  const { push, reset } = history;

  const applyProduction = useCallback(
    (next: ProductionResponse, firstLoad: boolean) => {
      setProduction(next);
      setVideos((prev) => prev.map((v) => (v.id === next.video.id ? { ...v, ...next.video } : v)));
      setJobs((prev) => {
        const merged: Record<string, StudioJob> = firstLoad ? {} : { ...prev };
        for (const job of next.jobs) {
          merged[job.id] = {
            id: job.id,
            stage: job.stage,
            status: job.status,
            progressPct: job.progress_pct,
            sceneId: job.scene_id ?? null,
            error: job.last_error ?? null,
          };
        }
        return merged;
      });

      const serverScript = next.script_text ?? "";
      if (firstLoad || current.current.script === saved.current.script) {
        setScriptState(serverScript);
        current.current.script = serverScript;
      }
      saved.current.script = serverScript;

      const theirs = next.scene_document ?? null;
      if (!theirs) {
        saved.current.document = null;
        saved.current.revision = next.scene_revision;
        return;
      }
      const base = saved.current.document;
      if (firstLoad || !base) {
        reset(theirs);
        current.current.document = theirs;
        saved.current.document = theirs;
      } else if (next.scene_revision !== saved.current.revision) {
        const mine = current.current.document;
        const merged = sameDocument(base, mine) ? theirs : mergeDocuments(base, mine, theirs);
        push(merged);
        current.current.document = merged;
        saved.current.document = theirs;
      }
      saved.current.revision = next.scene_revision;
    },
    [push, reset]
  );

  const save = useCallback(async () => {
    const id = current.current.videoId;
    // An archived project can be looked at, but nothing in it changes.
    if (!id || current.current.readOnly) return;
    const nextScript = current.current.script;
    const document = current.current.document;
    const scriptDirty = nextScript !== saved.current.script;
    const documentDirty =
      saved.current.document !== null && !sameDocument(saved.current.document, document);
    if (!scriptDirty && !documentDirty) {
      setSaveState("saved");
      return;
    }
    setSaveState("saving");
    try {
      if (scriptDirty) {
        await studioApi.saveScript(id, nextScript);
        saved.current.script = nextScript;
      }
      if (documentDirty) {
        try {
          const res = await studioApi.saveSceneDocument(id, saved.current.revision, document);
          saved.current.document = document;
          saved.current.revision = res.scene_revision;
        } catch (err) {
          if (!(err instanceof ApiError) || err.status !== 409) throw err;
          // Artwork arrived meanwhile: take it in, then save the combination.
          applyProduction(await studioApi.getProduction(id), false);
          const merged = current.current.document;
          const res = await studioApi.saveSceneDocument(id, saved.current.revision, merged);
          saved.current.document = merged;
          saved.current.revision = res.scene_revision;
        }
      }
      setSaveState("saved");
      setError(null);
      if (scriptDirty) setProduction(await studioApi.getProduction(id));
    } catch (err) {
      setSaveState("error");
      setError(t("Could not save: {err}", { err: messageOf(err) }));
      throw err;
    }
  }, [applyProduction]);

  const flush = useCallback(() => {
    // The cast goes first, so that a changed name is known when the script arrives.
    void waitingCast.current?.();
    return enqueue(save);
  }, [enqueue, save]);

  const reload = useCallback(
    (id: string) =>
      enqueue(async () => {
        const next = await studioApi.getProduction(id);
        if (current.current.videoId === id) applyProduction(next, false);
      }),
    [applyProduction, enqueue]
  );

  // Autosave after a pause in editing.
  useEffect(() => {
    if (!videoId) return;
    const dirty =
      script !== saved.current.script ||
      (saved.current.document !== null && !sameDocument(saved.current.document, history.document));
    if (!dirty) return;
    setSaveState("saving");
    const timer = window.setTimeout(() => void flush().catch(() => undefined), AUTOSAVE_MS);
    return () => window.clearTimeout(timer);
  }, [flush, history.document, script, videoId]);

  useEffect(() => {
    if (saveState === "saved") return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [saveState]);

  const openVideo = useCallback(
    async (id: string | null) => {
      if (current.current.videoId && current.current.videoId !== id) {
        await flush().catch(() => undefined);
      }
      current.current.videoId = id;
      saved.current = { document: null, revision: 0, script: "" };
      setVideoId(id);
      setVideoInUrl(id);
      setProduction(null);
      setWholeRun(null);
      setJobs({});
      setScriptState("");
      setSaveState("saved");
      setError(null);
      if (!id) return null;
      try {
        const next = await studioApi.getProduction(id);
        if (current.current.videoId === id) applyProduction(next, true);
        return next;
      } catch (err) {
        setError(t("Could not open this episode: {err}", { err: messageOf(err) }));
        return null;
      }
    },
    [applyProduction, flush]
  );

  /** Suggestions are extra: without them everything else still works. */
  const loadInbox = useCallback(async (id: string) => {
    const next = await studioApi.listSuggestions(id).catch(() => null);
    if (projectRef.current === id) setInbox(next);
  }, []);

  const answerSuggestions = useCallback(
    async (answers: SuggestionAnswers) => {
      if (!projectId) return;
      try {
        setIdentity(await studioApi.answerSuggestions(projectId, answers));
      } finally {
        await loadInbox(projectId);
      }
    },
    [loadInbox, projectId]
  );

  const openProject = useCallback(
    async (id: string) => {
      setProjectId(id);
      projectRef.current = id;
      setInbox(null);
      void loadInbox(id);
      setIdentity(null);
      setCharacters([]);
      setVideos([]);
      try {
        const [nextVideos, nextIdentity, nextCast] = await Promise.all([
          studioApi.listVideos(id),
          studioApi.getLatestIdentity(id).catch((err: unknown) => {
            if (err instanceof ApiError && err.status === 404) return null;
            throw err;
          }),
          studioApi.listCharacters(id),
        ]);
        setVideos(nextVideos);
        setIdentity(nextIdentity);
        setCharacters(nextCast);
      } catch (err) {
        setError(t("Could not open this channel: {err}", { err: messageOf(err) }));
      }
    },
    [loadInbox]
  );

  const connect = useCallback(async () => {
    setConnection("connecting");
    let list: ProjectResponse[];
    try {
      const nextHealth = await studioApi.health();
      const session = await studioApi.session();
      const cloud = session.mode === "cloud";
      setAccount(cloud ? session : null);
      if (cloud && !session.user) {
        setConnection("signed_out");
        return;
      }
      if (cloud) {
        setProviderKeys(await studioApi.listProviderKeys());
        setBilling(await studioApi.getBilling());
      }
      list = await studioApi.listProjects();
      setHealth(nextHealth);
    } catch {
      setHealth(null);
      setConnection("offline");
      return;
    }
    setProjects(list);
    const linked = videoFromUrl();
    const opened = linked ? await openVideo(linked) : null;
    const project = opened?.video.project_id ?? list[0]?.id;
    if (project) await openProject(project);
    setConnection("online");
  }, [openProject, openVideo]);

  useEffect(() => {
    if (enabled) void connect();
    onSignedOut(() => setConnection("signed_out"));
    onPaymentNeeded(setPaywall);
  }, [connect, enabled]);

  const cloud = account !== null;
  const reloadBilling = useCallback(async () => {
    if (cloud) setBilling(await studioApi.getBilling());
  }, [cloud]);

  // A gift may have come while Studio stood open in another tab.
  useEffect(() => {
    let last = Date.now();
    const onVisible = () => {
      if (document.visibilityState !== "visible" || Date.now() - last < 60_000) return;
      last = Date.now();
      void reloadBilling().catch(() => undefined);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [reloadBilling]);

  // Prices follow the script, the scenes, the levels of the AI, the pass and the keys. Who pays
  // nothing still needs the levels.
  useEffect(() => {
    if (!videoId || connection !== "online") {
      setPrices(null);
      return;
    }
    let active = true;
    studioApi
      .getPrices(videoId)
      .then((next) => active && setPrices(next))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [billing, connection, production, videoId]);

  const signOut = useCallback(async () => {
    try {
      await studioApi.logout();
    } catch (err) {
      setError(messageOf(err));
      return;
    }
    await dropAllTakes();
    // A full load leaves nothing of this account in memory.
    window.location.assign("/studio");
  }, []);

  /** Back to the library, with titles and covers as they are now. */
  const closeVideo = useCallback(async () => {
    await openVideo(null);
    // The edits just made may complete a pattern.
    if (projectId) void loadInbox(projectId);
    if (projectId) setVideos(await studioApi.listVideos(projectId).catch(() => videos));
  }, [loadInbox, openVideo, projectId, videos]);

  useEffect(() => {
    const onPopState = () => {
      const id = videoFromUrl();
      if (id === current.current.videoId) return;
      void (id ? openVideo(id) : closeVideo());
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [closeVideo, openVideo]);

  const reloadCast = useCallback(async () => {
    if (projectId) setCharacters(await studioApi.listCharacters(projectId));
  }, [projectId]);

  useEffect(() => {
    if (!enabled || connection !== "online") return;
    return studioApi.subscribeJobEvents(
      (ev) => {
        if (!isActive(ev.status)) void reloadBilling().catch(() => undefined);
        if (ev.stage === "character_sheet") {
          void reloadCast().catch(() => undefined);
          return;
        }
        if (!ev.video_id || ev.video_id !== current.current.videoId) return;
        setJobs((prev) => ({
          ...prev,
          [ev.job_id]: {
            id: ev.job_id,
            stage: ev.stage,
            status: ev.status,
            progressPct: ev.progress_pct,
            sceneId: prev[ev.job_id]?.sceneId ?? null,
            error: isActive(ev.status) ? null : (ev.message ?? null),
          },
        }));
        // The scenes of a film come in one by one.
        const sceneCameIn = ev.stage === "film" && ev.progress_pct > FILM_SCENES_FROM_PCT;
        if ((!isActive(ev.status) || sceneCameIn) && ev.video_id)
          void reload(ev.video_id).catch(() => undefined);
      },
      () => {
        const id = current.current.videoId;
        if (id) void reload(id).catch(() => undefined);
      }
    );
  }, [connection, enabled, reload, reloadBilling, reloadCast]);

  /** Shows a job from the moment it is queued. */
  const track = useCallback((job: JobRecord, sceneId: string | null = null) => {
    setJobs((prev) => ({
      ...prev,
      // An event may have come first. It does not say which scene the job is for.
      [job.id]: prev[job.id]
        ? { ...prev[job.id], sceneId }
        : {
            id: job.id,
            stage: job.stage,
            status: job.status,
            progressPct: job.progress_pct,
            sceneId,
            error: null,
          },
    }));
  }, []);

  const ownMedia = useOwnMedia(production?.video.project_id ?? null, track);

  const uploadToYoutube = useCallback(
    async (body: YoutubeUploadRequest) => {
      const id = current.current.videoId;
      if (id) track(await studioApi.uploadToYoutube(id, body));
    },
    [track]
  );

  const run = useCallback(
    async (stage: JobStage, payload: Record<string, unknown> = {}): Promise<boolean> => {
      const id = current.current.videoId;
      if (!id) return false;
      setError(null);
      try {
        // Every stage reads what is stored, so store the latest edits first.
        await flush();
        const job = await studioApi.enqueueStage(id, stage, payload);
        track(job, typeof payload.scene_id === "string" ? payload.scene_id : null);
        await reloadBilling();
        return true;
      } catch (err) {
        // A missing payment has a dialog of its own.
        if (!(err instanceof ApiError && err.status === 402)) setError(messageOf(err));
        return false;
      }
    },
    [flush, reloadBilling, track]
  );

  /**
   * Uses the creator's own voice, for the episode or one scene. The script follows what is said.
   * False when it was not taken.
   */
  const uploadNarration = useCallback(
    async (recording: Blob, sceneId?: string): Promise<boolean> => {
      const id = current.current.videoId;
      if (!id) return false;
      setError(null);
      try {
        await flush();
        track(await studioApi.uploadNarration(id, recording, sceneId), sceneId ?? null);
        await reloadBilling();
        return true;
      } catch (err) {
        if (!(err instanceof ApiError && err.status === 402)) setError(messageOf(err));
        return false;
      }
    },
    [flush, reloadBilling, track]
  );

  const runActive = wholeRun?.status === "running";
  const readRun = useCallback(
    async (id: string) => {
      const next = await studioApi.getRun(id);
      // What it made has to be there before it counts as done.
      if (runActive && next?.status !== "running") await reload(id);
      if (current.current.videoId === id) setWholeRun(next);
    },
    [reload, runActive]
  );
  useEffect(() => {
    if (!videoId || connection !== "online") return;
    const read = () => void readRun(videoId).catch(() => undefined);
    read();
    if (!runActive) return;
    const timer = window.setInterval(read, RUN_POLL_MS);
    return () => window.clearInterval(timer);
  }, [connection, readRun, runActive, videoId]);

  /** Lets AI do every step that is missing. False when it was not taken. */
  const makeVideo = useCallback(
    async (until: RunUntil, level?: Level): Promise<boolean> => {
      const id = current.current.videoId;
      if (!id) return false;
      setError(null);
      try {
        await flush();
        setWholeRun(await studioApi.startRun(id, until, level));
        await reload(id);
        return true;
      } catch (err) {
        if (!(err instanceof ApiError && err.status === 402)) setError(messageOf(err));
        return false;
      }
    },
    [flush, reload]
  );

  const stopRun = useCallback(async () => {
    const id = current.current.videoId;
    if (!id) return;
    try {
      await studioApi.cancelRun(id);
      await readRun(id);
    } catch (err) {
      setError(t("Could not stop: {err}", { err: messageOf(err) }));
    }
  }, [readRun]);

  const cancel = useCallback(async (jobId: string) => {
    try {
      await studioApi.cancelJob(jobId);
    } catch (err) {
      setError(t("Could not cancel: {err}", { err: messageOf(err) }));
    }
  }, []);

  const createProject = useCallback(
    async (body: NewProject) => {
      const project = await studioApi.createProject(body);
      setProjects((prev) => [project, ...prev]);
      await openVideo(null);
      await openProject(project.id);
    },
    [openProject, openVideo]
  );

  const createEpisode = useCallback(
    async (body: NewEpisode) => {
      if (!projectId || !identity) throw new Error(t("Open a channel first."));
      const video = await studioApi.createVideo({
        ...body,
        project_id: projectId,
        identity_version_id: identity.id,
      });
      setVideos((prev) => [video, ...prev]);
      await openVideo(video.id);
    },
    [identity, openVideo, projectId]
  );

  /** Starts a video that AI makes from a prompt alone, and opens it. */
  const makeFromPrompt = useCallback(
    async (body: PromptVideoRequest) => {
      if (!projectId) throw new Error(t("Open a channel first."));
      const { video } = await studioApi.makePromptVideo(projectId, body);
      setVideos((prev) => [video, ...prev]);
      await openVideo(video.id);
    },
    [openVideo, projectId]
  );

  /** Opens a copy of an example, in the look and with the host of the open project. */
  const makeFromExample = useCallback(
    async (exampleId: string) => {
      if (!projectId || !identity) throw new Error(t("Open a channel first."));
      const project = projects.find((p) => p.id === projectId);
      const tongue = project?.language === "id" ? "id" : "en";
      const { title, brief, sources, aspect, durationMs } = exampleOf(exampleId, tongue);
      const video = await studioApi.createVideo({
        project_id: projectId,
        identity_version_id: identity.id,
        title,
        topic_brief: `${brief}\n\n${sources.join("\n")}`,
        aspect_ratio: aspect,
        target_duration_sec: Math.round(durationMs / 1000),
      });
      const host = characters[0];
      const copy = exampleOf(exampleId, tongue, {
        videoId: video.id,
        identityVersionId: identity.id,
        style: identity.style_bible_json as StyleTokens,
        host: host
          ? {
              characterId: host.id,
              sprites: host.approved_sprite_ids_json as Record<string, string>,
            }
          : null,
      });
      try {
        await studioApi.saveScript(video.id, copy.script);
        await studioApi.saveSceneDocument(video.id, 0, copy.document);
      } catch (err) {
        await studioApi.deleteVideo(video.id).catch(() => undefined);
        throw err;
      }
      setVideos((prev) => [video, ...prev]);
      await openVideo(video.id);
    },
    [characters, identity, openVideo, projects, projectId]
  );

  /** Opens a new episode that starts with what is known about a topic idea. */
  const makeFromIdea = useCallback(
    async (ideaId: string) => {
      if (!projectId) return;
      const video = await studioApi.makeFromIdea(projectId, ideaId);
      setVideos((prev) => [video, ...prev]);
      await openVideo(video.id);
    },
    [openVideo, projectId]
  );

  /** Makes the open episode in another language and opens that version. */
  const translateEpisode = useCallback(
    async (language: Language) => {
      const id = current.current.videoId;
      if (!id) return;
      setError(null);
      try {
        await flush();
        const { video } = await studioApi.translateVideo(id, language);
        setVideos((prev) => [video, ...prev]);
        await openVideo(video.id);
        await reloadBilling();
      } catch (err) {
        if (!(err instanceof ApiError && err.status === 402)) setError(messageOf(err));
      }
    },
    [flush, openVideo, reloadBilling]
  );

  /** Makes an upright episode from a part of the open one. This one stays open. */
  const makeShort = useCallback(
    async (body: MakeShortRequest) => {
      const id = current.current.videoId;
      if (!id) return;
      await flush();
      const { video } = await studioApi.makeShort(id, body);
      setVideos((prev) => [video, ...prev]);
    },
    [flush]
  );

  const updateEpisode = useCallback(async (body: Parameters<typeof studioApi.updateVideo>[1]) => {
    const id = current.current.videoId;
    if (!id) return;
    try {
      const video = await studioApi.updateVideo(id, body);
      setVideos((prev) => prev.map((v) => (v.id === id ? { ...v, ...video } : v)));
      setProduction((prev) => (prev ? { ...prev, video } : prev));
    } catch (err) {
      setError(messageOf(err));
    }
  }, []);

  /** Shown at once and stored when the changes stop for a moment. */
  const castTimer = useRef(0);
  const saveCast = useCallback(
    (cast: Cast) => {
      const id = current.current.videoId;
      if (!id) return;
      setProduction((prev) => prev && { ...prev, video: { ...prev.video, cast } });
      setSaveState("saving");
      window.clearTimeout(castTimer.current);
      const store = () =>
        enqueue(async () => {
          if (waitingCast.current !== store) return;
          waitingCast.current = null;
          try {
            await studioApi.saveCast(id, cast);
            const next = await studioApi.getProduction(id);
            // Newer changes may have been made meanwhile. They are stored in their turn.
            if (current.current.videoId === id && !waitingCast.current) setProduction(next);
            setSaveState(current.current.script === saved.current.script ? "saved" : "saving");
          } catch (err) {
            setSaveState("error");
            setError(t("Could not save: {err}", { err: messageOf(err) }));
          }
        });
      waitingCast.current = store;
      castTimer.current = window.setTimeout(() => void store(), AUTOSAVE_MS);
    },
    [enqueue]
  );

  const chooseLevel = useCallback(
    (work: Work, level: Level) => {
      // Shown at once. The prices of the other steps come with the answer.
      setPrices(
        (prev) =>
          prev && {
            ...prev,
            levels: prev.levels.map((one) => (one.work === work ? { ...one, level } : one)),
          }
      );
      return updateEpisode({ ai_levels: { [work]: level } });
    },
    [updateEpisode]
  );

  /** One model for the whole video: it writes the script and makes the scenes. */
  const chooseVideoLevel = useCallback(
    (level: Level) => {
      setPrices((prev) => prev && { ...prev, whole_video: { ...prev.whole_video, level } });
      return updateEpisode({ ai_levels: { script: level, drawing: level } });
    },
    [updateEpisode]
  );

  const saveIdentity = useCallback(
    async (patch: {
      style?: StyleTokens;
      voice?: Record<string, unknown>;
      storytelling?: Record<string, unknown>;
      rules?: Record<string, unknown>;
      locks?: Record<string, unknown>;
    }) => {
      if (!projectId || !identity) throw new Error(t("Open a channel first."));
      const next = await studioApi.createIdentityVersion(projectId, {
        style_bible_json: {
          ...(patch.style ?? (identity.style_bible_json as object)),
        },
        voice_bible_json: {
          ...(identity.voice_bible_json as object),
          ...patch.voice,
        },
        storytelling_bible_json: {
          ...(identity.storytelling_bible_json as object),
          ...patch.storytelling,
        },
        content_rules_json: {
          ...(identity.content_rules_json as object),
          ...patch.rules,
        },
        locks_json: { ...(identity.locks_json as object), ...patch.locks },
      });
      setIdentity(next);
      return next;
    },
    [identity, projectId]
  );

  /** Copies an old version to the top, so nothing in the history is lost. */
  const restoreIdentity = useCallback(async (version: IdentityVersionResponse) => {
    setIdentity(
      await studioApi.createIdentityVersion(version.project_id, {
        style_bible_json: version.style_bible_json as Record<string, unknown>,
        voice_bible_json: version.voice_bible_json as Record<string, unknown>,
        storytelling_bible_json: version.storytelling_bible_json as Record<string, unknown>,
        content_rules_json: version.content_rules_json as Record<string, unknown>,
        locks_json: version.locks_json as Record<string, unknown>,
      })
    );
  }, []);

  const updateProject = useCallback(
    async (body: Parameters<typeof studioApi.updateProject>[1]) => {
      if (!projectId) return;
      const project = await studioApi.updateProject(projectId, body);
      setProjects((prev) => prev.map((p) => (p.id === project.id ? project : p)));
    },
    [projectId]
  );

  /** Puts a project aside or brings it back. A plan for one project swaps the two. */
  const archiveProject = useCallback(
    async (id: string, archived: boolean) => {
      const change = async (project: string, value: boolean) => {
        const next = await studioApi.archiveProject(project, value);
        setProjects((prev) => prev.map((p) => (p.id === next.id ? next : p)));
      };
      const active = projects.filter((p) => !p.archived_at);
      if (!archived && billing?.limits?.projects === 1 && active[0]) {
        await change(active[0].id, true);
      }
      await change(id, archived);
      await reloadBilling();
    },
    [billing, projects, reloadBilling]
  );

  const deleteProject = useCallback(async () => {
    if (!projectId) return;
    await studioApi.deleteProject(projectId);
    const rest = projects.filter((p) => p.id !== projectId);
    setProjects(rest);
    if (rest[0]) await openProject(rest[0].id);
    else setProjectId(null);
  }, [openProject, projectId, projects]);

  const deleteEpisode = useCallback(async (id: string) => {
    await studioApi.deleteVideo(id);
    setVideos((prev) => prev.filter((v) => v.id !== id));
  }, []);

  const publishEpisode = useCallback(async (id: string, published: boolean, url?: string) => {
    const video = await studioApi.setPublication(id, {
      published,
      url: url || null,
    });
    setVideos((prev) => prev.map((v) => (v.id === id ? { ...v, ...video } : v)));
    setProduction((prev) => (prev?.video.id === id ? { ...prev, video } : prev));
  }, []);

  /** Moves the open episode to an identity version, its look included. */
  const adoptIdentity = useCallback(
    async (identityId: string) => {
      const id = current.current.videoId;
      if (!id) return;
      await flush();
      await studioApi.setVideoIdentity(id, identityId);
      await reload(id);
    },
    [flush, reload]
  );

  const removeCharacter = useCallback(async (character: CharacterResponse) => {
    await studioApi.deleteCharacter(character.project_id, character.id);
    setCharacters((prev) => prev.filter((c) => c.id !== character.id));
  }, []);

  const upsertCharacter = useCallback((character: CharacterResponse) => {
    setCharacters((prev) =>
      prev.some((c) => c.id === character.id)
        ? prev.map((c) => (c.id === character.id ? character : c))
        : [...prev, character]
    );
  }, []);

  const jobList = useMemo(() => Object.values(jobs), [jobs]);
  const activeJobs = useMemo(() => jobList.filter((job) => isActive(job.status)), [jobList]);

  /** Why the newest job of these stages failed, or null when it did not. Ids sort by time. */
  const failureOf = useCallback(
    (...stages: string[]) => {
      const latest = jobList
        .filter((job) => stages.includes(job.stage))
        .reduce<StudioJob | null>((a, b) => (a && a.id > b.id ? a : b), null);
      const failed = latest && (latest.status === "failed" || latest.status === "dead_letter");
      return failed
        ? latest.error
          ? fromServer(latest.error)
          : t("It failed without a reason.")
        : null;
    },
    [jobList]
  );

  const online = connection === "online";
  const [logos, setLogos] = useState<ProjectLogo[]>([]);
  useEffect(() => {
    setLogos([]);
    if (!projectId || !online) return;
    let stale = false;
    studioApi.listLogos(projectId).then(
      (found) => {
        if (!stale) setLogos(found);
      },
      () => undefined
    );
    return () => {
      stale = true;
    };
  }, [online, projectId]);
  const addLogo = async (file: File) => {
    if (!projectId) throw new Error(t("Open a channel first."));
    const logo = await studioApi.addLogo(projectId, file);
    setLogos((prev) => [logo, ...prev]);
    return logo;
  };
  const project =
    projects.find((p) => p.id === (production?.video.project_id ?? projectId)) ?? null;
  const readOnly = Boolean(project?.archived_at);
  current.current.readOnly = readOnly;
  const assetUrls = useMemo<Record<string, string>>(() => {
    const cast = characters.flatMap((c) => {
      const ids = c.approved_sprite_ids_json as Record<string, string>;
      return Object.entries(c.sprite_urls).map(([name, url]) => [ids[name], url]);
    });
    return online
      ? {
          ...DEFAULT_BGM_ASSET_URLS,
          ...(Object.fromEntries(cast) as Record<string, string>),
          ...Object.fromEntries(logos.map((logo) => [logo.id, logo.url])),
          ...Object.fromEntries((ownMedia.media ?? []).map((m) => [m.id, m.url])),
          ...production?.asset_urls,
        }
      : { ...DEFAULT_BGM_ASSET_URLS, ...STARTER_ASSET_URLS };
  }, [characters, logos, online, ownMedia.media, production?.asset_urls]);

  return {
    connection,
    online,
    /** Demo mode: no server, sample episode, nothing is stored. */
    demo: connection === "offline",
    health,
    connect,
    account,
    setAccount,
    signOut,
    providerKeys,
    setProviderKeys,
    billing,
    reloadBilling,
    prices,
    /** What was refused for lack of credits or room in the plan. */
    paywall,
    dismissPaywall: () => setPaywall(null),
    canBuy: account?.role === "owner" || account?.role === "admin",
    readOnly,
    archiveProject,
    projects,
    project,
    openProject,
    createProject,
    videos,
    video: production?.video ?? videos.find((v) => v.id === videoId) ?? null,
    videoId,
    openVideo,
    closeVideo,
    createEpisode,
    makeFromIdea,
    makeFromExample,
    translateEpisode,
    makeShort,
    updateEpisode,
    saveCast,
    chooseLevel,
    identity,
    inbox,
    answerSuggestions,
    saveIdentity,
    restoreIdentity,
    adoptIdentity,
    updateProject,
    deleteProject,
    deleteEpisode,
    uploadToYoutube,
    publishEpisode,
    characters,
    reloadCast,
    removeCharacter,
    upsertCharacter,
    production,
    history,
    hasScenes: connection === "offline" || Boolean(production?.scene_document),
    script,
    setScript: setScriptState,
    saveState,
    retrySave: () => void flush().catch(() => undefined),
    activeJobs,
    failureOf,
    run,
    uploadNarration,
    ownMedia,
    wholeRun,
    makeVideo,
    makeFromPrompt,
    chooseVideoLevel,
    stopRun,
    cancel,
    assetUrls,
    logos,
    addLogo,
    error,
    dismissError: () => setError(null),
  };
}

export type Studio = ReturnType<typeof useStudio>;
