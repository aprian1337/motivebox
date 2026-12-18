import type { ApiComponents } from "@motivebox/contracts";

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
export type JobStage = ApiComponents["schemas"]["JobStage"];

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
    throw new Error(message);
  }
  return (await resp.json()) as T;
}

export const studioApi = {
  health: () => requestJson<HealthResponse>("/health"),

  listProjects: () => requestJson<ProjectResponse[]>("/api/v1/projects"),

  createProject: (body: {
    name: string;
    language?: string;
    default_aspect_ratio?: "9:16" | "16:9";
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

  estimateVideo: (videoId: string, input: VideoEstimateInput) =>
    requestJson<VideoCreditEstimate>(`/api/v1/videos/${videoId}/estimate`, {
      method: "POST",
      body: JSON.stringify(input),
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

  subscribeJobEvents: (onEvent: (ev: JobProgressEvent) => void): (() => void) => {
    const source = new EventSource("/api/v1/events/jobs");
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
