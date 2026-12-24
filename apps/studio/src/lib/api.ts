import type { ApiComponents, SceneDocumentV1, StyleTokens } from "@motivebox/contracts";

export type HealthResponse = ApiComponents["schemas"]["HealthResponse"];
export type ProjectResponse = ApiComponents["schemas"]["ProjectResponse"];
export type IdentityVersionResponse = ApiComponents["schemas"]["IdentityVersionResponse"];
export type CharacterResponse = ApiComponents["schemas"]["CharacterResponse"];
export type VideoResponse = ApiComponents["schemas"]["VideoResponse"];
export type JobRecord = ApiComponents["schemas"]["JobRecord"];
export type JobProgressEvent = ApiComponents["schemas"]["JobProgressEvent"];
export type CostSummaryResponse = ApiComponents["schemas"]["CostSummaryResponse"];
export type VideoEstimateInput = ApiComponents["schemas"]["VideoEstimateInput"];
export type VideoCreditEstimate = ApiComponents["schemas"]["VideoCreditEstimate"];
/** Uses the document type generated from JSON Schema, which knows there is at least one scene. */
export type ProductionResponse = Omit<
  ApiComponents["schemas"]["ProductionResponse"],
  "scene_document"
> & { scene_document?: SceneDocumentV1 | null };
export type EpisodeSummary = VideoResponse & { cover_document?: SceneDocumentV1 | null };
export type StageJobResponse = ApiComponents["schemas"]["StageJobResponse"];
export type ExportResponse = ApiComponents["schemas"]["ExportResponse"];
export type JobStage = ApiComponents["schemas"]["JobStage"];
export type JsonPatchOp = ApiComponents["schemas"]["JsonPatchOp"];
export type DeferredMediaAction = ApiComponents["schemas"]["DeferredMediaAction"];
export type IdentityLocks = ApiComponents["schemas"]["IdentityLocks"];

export interface CoEditorProposeRequest {
  instruction: string;
  current_document: SceneDocumentV1;
  selected_scene_id?: string | null;
  narration_duration_ms?: number | null;
  identity_locks?: IdentityLocks;
}

export interface CoEditorProposeResponse {
  summary_id: string;
  applied_patches: JsonPatchOp[];
  proposed_document: SceneDocumentV1;
  deferred_media_jobs: DeferredMediaAction[];
  identity_warnings: string[];
  estimated_credits: number;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message);
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(url, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  if (!resp.ok) {
    let message = `HTTP ${resp.status}`;
    try {
      const errBody = (await resp.json()) as { message?: string };
      if (errBody.message) message = errBody.message;
    } catch {
      // ignore non-JSON error body
    }
    throw new ApiError(resp.status, message);
  }
  if (resp.status === 204) return undefined as T;
  return (await resp.json()) as T;
}

export const studioApi = {
  health: () => requestJson<HealthResponse>("/health"),

  listProjects: () => requestJson<ProjectResponse[]>("/api/v1/projects"),

  createProject: (body: {
    name: string;
    language?: string;
    default_aspect_ratio?: "9:16" | "16:9";
    style?: StyleTokens;
  }) =>
    requestJson<ProjectResponse>("/api/v1/projects", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  createIdentityVersion: (
    projectId: string,
    body: {
      style_bible_json: Record<string, unknown>;
      voice_bible_json: Record<string, unknown>;
      storytelling_bible_json: Record<string, unknown>;
      content_rules_json?: Record<string, unknown>;
      locks_json?: Record<string, unknown>;
    }
  ) =>
    requestJson<IdentityVersionResponse>(`/api/v1/projects/${projectId}/identity`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  getLatestIdentity: (projectId: string) =>
    requestJson<IdentityVersionResponse>(`/api/v1/projects/${projectId}/identity/latest`),

  listCharacters: (projectId: string) =>
    requestJson<CharacterResponse[]>(`/api/v1/projects/${projectId}/characters`),

  createCharacter: (
    projectId: string,
    body: { name: string; role?: string; traits_json: Record<string, unknown> }
  ) =>
    requestJson<CharacterResponse>(`/api/v1/projects/${projectId}/characters`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  createVideo: (body: {
    project_id: string;
    identity_version_id: string;
    title: string;
    topic_brief: string;
    aspect_ratio?: "9:16" | "16:9";
    target_duration_sec?: number;
  }) =>
    requestJson<VideoResponse>("/api/v1/videos", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  listVideos: (projectId: string) =>
    requestJson<EpisodeSummary[]>(`/api/v1/projects/${projectId}/videos`),

  updateVideo: (
    videoId: string,
    body: { title?: string; topic_brief?: string; target_duration_sec?: number }
  ) =>
    requestJson<VideoResponse>(`/api/v1/videos/${videoId}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),

  getProduction: (videoId: string) =>
    requestJson<ProductionResponse>(`/api/v1/videos/${videoId}/production`),

  saveScript: (videoId: string, script_text: string) =>
    requestJson<void>(`/api/v1/videos/${videoId}/script`, {
      method: "PUT",
      body: JSON.stringify({ script_text }),
    }),

  saveSceneDocument: (videoId: string, base_revision: number, scene_document: SceneDocumentV1) =>
    requestJson<{ scene_revision: number }>(`/api/v1/videos/${videoId}/scene-document`, {
      method: "PUT",
      body: JSON.stringify({ base_revision, scene_document }),
    }),

  uploadSprite: (projectId: string, characterId: string, expression: string, file: File) =>
    requestJson<CharacterResponse>(
      `/api/v1/projects/${projectId}/characters/${characterId}/sprites/${expression}`,
      { method: "PUT", body: file, headers: { "content-type": "application/octet-stream" } }
    ),

  estimateVideo: (videoId: string, input: VideoEstimateInput) =>
    requestJson<VideoCreditEstimate>(`/api/v1/videos/${videoId}/estimate`, {
      method: "POST",
      body: JSON.stringify(input),
    }),

  proposeCoEditorEdit: (videoId: string, body: CoEditorProposeRequest) =>
    requestJson<CoEditorProposeResponse>(`/api/v1/videos/${videoId}/co-editor/propose`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  enqueueStage: (
    videoId: string,
    stage: JobStage,
    payload_json: Record<string, unknown>,
    idempotency_key?: string
  ) =>
    requestJson<JobRecord>(`/api/v1/videos/${videoId}/stages/${stage}`, {
      method: "POST",
      body: JSON.stringify({ payload_json, idempotency_key }),
    }),

  cancelJob: (jobId: string) =>
    requestJson<JobRecord>(`/api/v1/jobs/${jobId}/cancel`, { method: "POST" }),

  getCosts: () => requestJson<CostSummaryResponse>("/api/v1/costs"),

  /** `onOpen` also fires after a reconnect, when events may have been missed. */
  subscribeJobEvents: (
    onEvent: (ev: JobProgressEvent) => void,
    onOpen: () => void
  ): (() => void) => {
    const source = new EventSource("/api/v1/events/jobs");
    source.addEventListener("open", onOpen);
    source.addEventListener("job_progress", (raw) => {
      try {
        onEvent(JSON.parse((raw as MessageEvent<string>).data) as JobProgressEvent);
      } catch {
        // ignore malformed SSE payload
      }
    });
    return () => source.close();
  },
};

export function formatIdr(amount: number): string {
  return `Rp ${Math.round(amount).toLocaleString("id-ID")}`;
}

export function formatTimecode(ms: number): string {
  const safe = Math.max(0, Math.round(ms));
  const mins = Math.floor(safe / 60000);
  const secs = Math.floor((safe % 60000) / 1000);
  const centis = Math.floor((safe % 1000) / 10);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${String(centis).padStart(2, "0")}`;
}
