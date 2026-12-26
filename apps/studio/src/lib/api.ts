import { fromServer, numberLocale, t } from "./i18n.js";
import { referral } from "./referral.js";
import type { ApiComponents, Direction, SceneDocumentV1, StyleTokens } from "@motivebox/contracts";

export type HealthResponse = ApiComponents["schemas"]["HealthResponse"];
export type SessionResponse = ApiComponents["schemas"]["SessionResponse"];
export type AccountLinkResponse = ApiComponents["schemas"]["AccountLinkResponse"];
export type ProviderKeyResponse = ApiComponents["schemas"]["ProviderKeyResponse"];
export type KeyProvider = ApiComponents["schemas"]["KeyProvider"];
export type WorkspaceResponse = ApiComponents["schemas"]["WorkspaceResponse"];
export type ProjectResponse = ApiComponents["schemas"]["ProjectResponse"];
export type IdentityVersionResponse = ApiComponents["schemas"]["IdentityVersionResponse"];
export type YoutubeStatus = ApiComponents["schemas"]["YoutubeStatus"];
export type YoutubeDetails = ApiComponents["schemas"]["YoutubeDetails"];
export type YoutubeUploadRequest = ApiComponents["schemas"]["UploadToYoutubeRequest"];
export type PublishingResponse = ApiComponents["schemas"]["PublishingResponse"];
export type PublishKit = ApiComponents["schemas"]["PublishKit"];
export type Readiness = ApiComponents["schemas"]["Readiness"];
export type Finding = ApiComponents["schemas"]["Finding"];
export type Moment = ApiComponents["schemas"]["Moment"];
export type AssetOrigin = ApiComponents["schemas"]["AssetOrigin"];
export type MakeShortRequest = ApiComponents["schemas"]["MakeShortRequest"];
export type MakeShortResponse = ApiComponents["schemas"]["MakeShortResponse"];
export type ReviewResponse = ApiComponents["schemas"]["ReviewResponse"];
export type ReviewNote = ApiComponents["schemas"]["ReviewNote"];
export type SharedEpisode = Omit<ApiComponents["schemas"]["SharedEpisode"], "scene_document"> & {
  scene_document: SceneDocumentV1;
};
export type SuggestionInbox = ApiComponents["schemas"]["SuggestionInbox"];
export type IdentitySuggestion = ApiComponents["schemas"]["IdentitySuggestion"];
export type SuggestionAnswers = ApiComponents["schemas"]["AnswerSuggestionsRequest"];
export type IdeaBoard = ApiComponents["schemas"]["IdeaBoard"];
export type IdeaResponse = ApiComponents["schemas"]["IdeaResponse"];
export type TopicIdea = ApiComponents["schemas"]["TopicIdea"];
export type FootageClip = ApiComponents["schemas"]["FootageClip"];
export type FootageCredit = ApiComponents["schemas"]["FootageCredit"];
export type FootageSource = ApiComponents["schemas"]["FootageSource"];
export type OwnMedia = ApiComponents["schemas"]["OwnMedia"];
export type OwnLook = ApiComponents["schemas"]["OwnLook"];
export type ProjectLogo = ApiComponents["schemas"]["ProjectLogo"];
export type AddedMedia = ApiComponents["schemas"]["AddedMedia"];
export type SceneDrawing = ApiComponents["schemas"]["SceneDrawing"];
export type FootageResults = ApiComponents["schemas"]["FootageResults"];
export type CharacterResponse = ApiComponents["schemas"]["CharacterResponse"];
export type VideoResponse = ApiComponents["schemas"]["VideoResponse"];
export type Voice = ApiComponents["schemas"]["Voice"];
export type Character = ApiComponents["schemas"]["Character"];
export type Cast = ApiComponents["schemas"]["Cast"];
export type JobRecord = ApiComponents["schemas"]["JobRecord"];
export type JobProgressEvent = ApiComponents["schemas"]["JobProgressEvent"];
export type CostSummaryResponse = ApiComponents["schemas"]["CostSummaryResponse"];
export type ReliabilityResponse = ApiComponents["schemas"]["ReliabilityResponse"];
export type VideoEstimateInput = ApiComponents["schemas"]["VideoEstimateInput"];
export type VideoCreditEstimate = ApiComponents["schemas"]["VideoCreditEstimate"];
/** Uses the document type generated from JSON Schema, which knows there is at least one scene. */
export type ProductionResponse = Omit<
  ApiComponents["schemas"]["ProductionResponse"],
  "scene_document"
> & { scene_document?: SceneDocumentV1 | null };
export type BillingResponse = ApiComponents["schemas"]["BillingResponse"];
export type Level = ApiComponents["schemas"]["Level"];
export type Work = ApiComponents["schemas"]["Work"];
export type VideoPrices = ApiComponents["schemas"]["VideoPrices"];
export type Price = ApiComponents["schemas"]["Price"];
export type CreditEntry = ApiComponents["schemas"]["CreditEntry"];
export type ShopResponse = ApiComponents["schemas"]["ShopResponse"];
export type AffiliateResponse = ApiComponents["schemas"]["AffiliateResponse"];
export type Offer = ApiComponents["schemas"]["OfferResponse"];
export type PassOffer = ApiComponents["schemas"]["PassOffer"];
export type OrderResponse = ApiComponents["schemas"]["OrderResponse"];
export type Purchase = ApiComponents["schemas"]["Purchase"];
export type PaymentMethod = ApiComponents["schemas"]["PaymentMethod"];
export type MembersResponse = ApiComponents["schemas"]["MembersResponse"];
export type EpisodeSummary = VideoResponse & {
  cover_document?: SceneDocumentV1 | null;
  /** Its scenes are planned and none is made yet. */
  is_draft?: boolean;
};
export type StageJobResponse = ApiComponents["schemas"]["StageJobResponse"];
export type ExportResponse = ApiComponents["schemas"]["ExportResponse"];
export type Language = ApiComponents["schemas"]["Language"];
export type TranslateVideoResponse = ApiComponents["schemas"]["TranslateVideoResponse"];
export type ApiKeyResponse = ApiComponents["schemas"]["ApiKeyResponse"];
export type WebhookEndpoint = ApiComponents["schemas"]["WebhookEndpoint"];
export type RunResponse = ApiComponents["schemas"]["RunResponse"];
export type RunUntil = ApiComponents["schemas"]["RunUntil"];
export type WholeVideoPrices = ApiComponents["schemas"]["WholeVideoPrices"];
export type PromptVideoRequest = ApiComponents["schemas"]["PromptVideoRequest"];
export type PromptVideoResponse = ApiComponents["schemas"]["PromptVideoResponse"];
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
    message: string,
    readonly code = ""
  ) {
    super(message);
  }
}

const errorFrom = async (resp: Response) => errorOf(resp.status, await resp.text());

function errorOf(status: number, text: string): ApiError {
  let message = `HTTP ${status}`;
  let code = "";
  try {
    const body = JSON.parse(text) as { message?: string; code?: string };
    if (body.message) message = body.message;
    if (body.code) code = body.code;
  } catch {
    // The body was not JSON, so the status has to do.
  }
  const error = new ApiError(status, fromServer(message), code);
  if (status === 402) paymentNeeded?.(error);
  return error;
}

let paymentNeeded: ((error: ApiError) => void) | null = null;

/** Called when something needs more credits or a bigger pass. */
export function onPaymentNeeded(listener: (error: ApiError) => void) {
  paymentNeeded = listener;
}

let signedOut: (() => void) | null = null;

/** Called when the server no longer knows the session, for instance after a password change. */
export function onSignedOut(listener: () => void) {
  signedOut = listener;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(url, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  if (resp.status === 401 && !url.startsWith("/api/v1/auth/")) signedOut?.();
  if (!resp.ok) throw await errorFrom(resp);
  // Some answers have no body.
  const body = await resp.text();
  return (body ? JSON.parse(body) : undefined) as T;
}

/** Fetch cannot tell how much of a file has been sent. */
function sendFile<T>(url: string, file: Blob, onSent: (percent: number) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("PUT", url);
    request.setRequestHeader("content-type", "application/octet-stream");
    request.upload.onprogress = (e) => onSent(Math.round((100 * e.loaded) / (e.total || 1)));
    request.onerror = () => reject(new Error("The connection was lost. Try again."));
    request.onload = () => {
      if (request.status === 401) signedOut?.();
      if (request.status >= 200 && request.status < 300) {
        resolve(JSON.parse(request.responseText) as T);
      } else {
        reject(errorOf(request.status, request.responseText));
      }
    };
    request.send(file);
  });
}

export const studioApi = {
  health: () => requestJson<HealthResponse>("/health"),

  session: () => requestJson<SessionResponse>("/api/v1/auth/session"),

  login: (email: string, password: string) =>
    requestJson<SessionResponse>("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),

  /** Google's page, and the way back into Studio. `link` accepts an invitation there. */
  startGoogle: (link?: string) =>
    requestJson<{ url: string }>("/api/v1/auth/google", {
      method: "POST",
      body: JSON.stringify({ link, affiliate_code: referral() }),
    }),

  confirmGoogle: (password: string) =>
    requestJson<SessionResponse>("/api/v1/auth/google/confirm", {
      method: "POST",
      body: JSON.stringify({ password }),
    }),

  logout: () => requestJson<void>("/api/v1/auth/logout", { method: "POST" }),

  signUp: (email: string) =>
    requestJson<void>("/api/v1/auth/signup", {
      method: "POST",
      body: JSON.stringify({ email, affiliate_code: referral() }),
    }),

  forgotPassword: (email: string) =>
    requestJson<void>("/api/v1/auth/forgot-password", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),

  switchWorkspace: (workspace_id: string) =>
    requestJson<SessionResponse>("/api/v1/auth/workspace", {
      method: "POST",
      body: JSON.stringify({ workspace_id }),
    }),

  listMembers: () => requestJson<MembersResponse>("/api/v1/members"),

  inviteMember: (email: string, role: string) =>
    requestJson<{ url: string }>("/api/v1/members", {
      method: "POST",
      body: JSON.stringify({ email, role }),
    }),

  updateMember: (userId: string, role: string) =>
    requestJson<void>(`/api/v1/members/${userId}`, {
      method: "PATCH",
      body: JSON.stringify({ role }),
    }),

  removeMember: (userId: string) =>
    requestJson<void>(`/api/v1/members/${userId}`, { method: "DELETE" }),

  withdrawInvite: (inviteId: string) =>
    requestJson<void>(`/api/v1/members/invites/${inviteId}`, {
      method: "DELETE",
    }),

  searchFootage: (videoId: string, q: string, photos: boolean, sceneMs: number, page: number) =>
    requestJson<FootageResults>(
      `/api/v1/videos/${videoId}/footage?${new URLSearchParams({ q, photos: String(photos), scene_ms: String(sceneMs), page: String(page) })}`
    ),

  listDrawings: (videoId: string, sceneId: string) =>
    requestJson<SceneDrawing[]>(
      `/api/v1/videos/${videoId}/scenes/${encodeURIComponent(sceneId)}/drawings`
    ),

  listMedia: (projectId: string) => requestJson<OwnMedia[]>(`/api/v1/projects/${projectId}/media`),

  addMedia: (
    videoId: string,
    file: Blob,
    query: { name: string; scene_id?: string; shot?: number },
    onSent: (percent: number) => void
  ) => {
    const params = new URLSearchParams(
      Object.entries(query).map(([key, value]) => [key, String(value)])
    );
    return sendFile<AddedMedia>(`/api/v1/videos/${videoId}/media?${params}`, file, onSent);
  },

  deleteMedia: (projectId: string, assetId: string) =>
    requestJson<void>(`/api/v1/projects/${projectId}/media/${assetId}`, {
      method: "DELETE",
    }),

  listLooks: () => requestJson<OwnLook[]>("/api/v1/looks"),

  saveLook: (name: string, style: StyleTokens) =>
    requestJson<OwnLook>("/api/v1/looks", {
      method: "POST",
      body: JSON.stringify({ name, style }),
    }),

  deleteLook: (id: string) => requestJson<void>(`/api/v1/looks/${id}`, { method: "DELETE" }),

  listLogos: (projectId: string) =>
    requestJson<ProjectLogo[]>(`/api/v1/projects/${projectId}/logos`),

  addLogo: (projectId: string, file: Blob) =>
    sendFile<ProjectLogo>(`/api/v1/projects/${projectId}/logos`, file, () => undefined),

  getBilling: () => requestJson<BillingResponse>("/api/v1/billing"),

  getPrices: (videoId: string) => requestJson<VideoPrices>(`/api/v1/videos/${videoId}/prices`),

  getAffiliate: () => requestJson<AffiliateResponse>("/api/v1/billing/earnings"),

  /** Takes out everything that is ready. */
  requestPayout: (to: ApiComponents["schemas"]["PayoutRequest"]) =>
    requestJson<AffiliateResponse>("/api/v1/billing/earnings/payouts", {
      method: "POST",
      body: JSON.stringify(to),
    }),

  openGift: (giftId: string) =>
    requestJson<Offer>(`/api/v1/billing/gifts/${giftId}/open`, {
      method: "POST",
    }),

  /** A gift opens at once, an offer waits for the next purchase. */
  enterCode: (code: string) =>
    requestJson<Offer>("/api/v1/billing/codes", {
      method: "POST",
      body: JSON.stringify({ code }),
    }),

  stopOffers: (key: string) =>
    requestJson<void>(`/api/v1/unsubscribe/${encodeURIComponent(key)}`, {
      method: "POST",
    }),

  getShop: () => requestJson<ShopResponse>("/api/v1/billing/shop"),

  listCredits: (before?: number) =>
    requestJson<CreditEntry[]>(`/api/v1/billing/history${before ? `?before=${before}` : ""}`),

  listOrders: () => requestJson<OrderResponse[]>("/api/v1/billing/orders"),

  createOrder: (purchase: Purchase, method: PaymentMethod) =>
    requestJson<OrderResponse>("/api/v1/billing/orders", {
      method: "POST",
      body: JSON.stringify({ purchase, method }),
    }),

  getOrder: (orderId: string) => requestJson<OrderResponse>(`/api/v1/billing/orders/${orderId}`),

  accountLink: (token: string) =>
    requestJson<AccountLinkResponse>(`/api/v1/auth/links/${encodeURIComponent(token)}`),

  acceptLink: (token: string, body: { password: string; name?: string; workspace_name?: string }) =>
    requestJson<SessionResponse>(`/api/v1/auth/links/${encodeURIComponent(token)}`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  changePassword: (current_password: string, new_password: string) =>
    requestJson<void>("/api/v1/auth/password", {
      method: "POST",
      body: JSON.stringify({ current_password, new_password }),
    }),

  renameWorkspace: (name: string) =>
    requestJson<WorkspaceResponse>("/api/v1/workspace", {
      method: "PATCH",
      body: JSON.stringify({ name }),
    }),

  listProviderKeys: () => requestJson<ProviderKeyResponse[]>("/api/v1/provider-keys"),

  saveProviderKey: (provider: KeyProvider, api_key: string) =>
    requestJson<ProviderKeyResponse>(`/api/v1/provider-keys/${provider}`, {
      method: "PUT",
      body: JSON.stringify({ api_key }),
    }),

  /** Finishes "Connect" after OpenRouter's page. See `lib/connect.ts`. */
  connectOpenrouter: (body: ApiComponents["schemas"]["ConnectOpenrouterRequest"]) =>
    requestJson<ProviderKeyResponse>("/api/v1/provider-keys/openrouter/connect", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  testProviderKey: (provider: KeyProvider) =>
    requestJson<ApiComponents["schemas"]["ProviderKeyTest"]>(
      `/api/v1/provider-keys/${provider}/test`,
      { method: "POST" }
    ),

  deleteProviderKey: (provider: KeyProvider) =>
    requestJson<void>(`/api/v1/provider-keys/${provider}`, {
      method: "DELETE",
    }),

  listProjects: () => requestJson<ProjectResponse[]>("/api/v1/projects"),

  createProject: (body: {
    name: string;
    about?: string;
    language?: Language;
    default_aspect_ratio?: "9:16" | "16:9";
    style?: StyleTokens;
  }) =>
    requestJson<ProjectResponse>("/api/v1/projects", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  updateProject: (
    projectId: string,
    body: {
      name?: string;
      about?: string;
      language?: Language;
      default_aspect_ratio?: "9:16" | "16:9";
    }
  ) =>
    requestJson<ProjectResponse>(`/api/v1/projects/${projectId}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),

  archiveProject: (projectId: string, archived: boolean) =>
    requestJson<ProjectResponse>(`/api/v1/projects/${projectId}/archive`, {
      method: "PUT",
      body: JSON.stringify({ archived }),
    }),

  deleteProject: (projectId: string) =>
    requestJson<void>(`/api/v1/projects/${projectId}`, { method: "DELETE" }),

  listIdentities: (projectId: string) =>
    requestJson<IdentityVersionResponse[]>(`/api/v1/projects/${projectId}/identity`),

  listSuggestions: (projectId: string) =>
    requestJson<SuggestionInbox>(`/api/v1/projects/${projectId}/suggestions`),

  /** Returns the identity in use afterwards: a new version when anything was accepted. */
  answerSuggestions: (projectId: string, body: SuggestionAnswers) =>
    requestJson<IdentityVersionResponse>(`/api/v1/projects/${projectId}/suggestions/answers`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  listIdeas: (projectId: string) => requestJson<IdeaBoard>(`/api/v1/projects/${projectId}/ideas`),

  /** Without a wish the project decides what to look for. */
  findIdeas: (projectId: string, wish: string | null, level: Level) =>
    requestJson<JobRecord>(`/api/v1/projects/${projectId}/ideas`, {
      method: "POST",
      body: JSON.stringify({ wish, level }),
    }),

  answerIdea: (projectId: string, ideaId: string, status: IdeaResponse["status"]) =>
    requestJson<IdeaResponse>(`/api/v1/projects/${projectId}/ideas/${ideaId}`, {
      method: "PUT",
      body: JSON.stringify({ status }),
    }),

  makeFromIdea: (projectId: string, ideaId: string) =>
    requestJson<VideoResponse>(`/api/v1/projects/${projectId}/ideas/${ideaId}/episode`, {
      method: "POST",
    }),

  /** Speaks one line with the given voice and returns the audio. */
  previewVoice: async (
    projectId: string,
    body: {
      text: string;
      provider: string | null;
      model_id: string | null;
      voice_id: string | null;
      pronunciation_rules: string[][];
      /** Speaks as somebody in a story, whatever voice the project has. */
      character?: Voice;
    }
  ): Promise<Blob> => {
    const resp = await fetch(`/api/v1/projects/${projectId}/voice-preview`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!resp.ok) throw await errorFrom(resp);
    return resp.blob();
  },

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

  updateCharacter: (
    projectId: string,
    characterId: string,
    body: {
      name?: string;
      role?: string;
      traits_json?: Record<string, unknown>;
    }
  ) =>
    requestJson<CharacterResponse>(`/api/v1/projects/${projectId}/characters/${characterId}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),

  deleteCharacter: (projectId: string, characterId: string) =>
    requestJson<void>(`/api/v1/projects/${projectId}/characters/${characterId}`, {
      method: "DELETE",
    }),

  drawCharacter: (projectId: string, characterId: string) =>
    requestJson<JobRecord>(`/api/v1/projects/${projectId}/characters/${characterId}/drawings`, {
      method: "POST",
    }),

  keepDrawings: (projectId: string, characterId: string, keep: string[]) =>
    requestJson<CharacterResponse>(
      `/api/v1/projects/${projectId}/characters/${characterId}/drawings`,
      { method: "PUT", body: JSON.stringify({ keep }) }
    ),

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
    body: {
      title?: string;
      topic_brief?: string;
      target_duration_sec?: number;
      /** Null lets the scene planner choose. */
      direction?: Direction | null;
      /** The usual level counts as no choice. */
      ai_levels?: Partial<Record<Work, Level>>;
      /** For this episode alone. Scenes that exist already keep theirs. */
      look?: StyleTokens;
    }
  ) =>
    requestJson<VideoResponse>(`/api/v1/videos/${videoId}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),

  deleteVideo: (videoId: string) =>
    requestJson<void>(`/api/v1/videos/${videoId}`, { method: "DELETE" }),

  getReview: (videoId: string) => requestJson<ReviewResponse>(`/api/v1/videos/${videoId}/review`),

  openReviewLink: (videoId: string) =>
    requestJson<ReviewResponse>(`/api/v1/videos/${videoId}/review/link`, {
      method: "PUT",
    }),

  closeReviewLink: (videoId: string) =>
    requestJson<ReviewResponse>(`/api/v1/videos/${videoId}/review/link`, {
      method: "DELETE",
    }),

  addReviewNote: (videoId: string, body: ApiComponents["schemas"]["AddNoteRequest"]) =>
    requestJson<ReviewResponse>(`/api/v1/videos/${videoId}/review/notes`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  resolveReviewNote: (videoId: string, noteId: string, resolved: boolean) =>
    requestJson<ReviewResponse>(`/api/v1/videos/${videoId}/review/notes/${noteId}`, {
      method: "PUT",
      body: JSON.stringify({ resolved }),
    }),

  deleteReviewNote: (videoId: string, noteId: string) =>
    requestJson<ReviewResponse>(`/api/v1/videos/${videoId}/review/notes/${noteId}`, {
      method: "DELETE",
    }),

  /** The episode behind a review link. Needs no account. */
  sharedEpisode: (token: string) => requestJson<SharedEpisode>(`/api/v1/review/${token}`),

  leaveNote: (token: string, body: ApiComponents["schemas"]["LeaveNoteRequest"]) =>
    requestJson<ReviewNote[]>(`/api/v1/review/${token}/notes`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  getYoutube: (projectId: string) =>
    requestJson<YoutubeStatus>(`/api/v1/projects/${projectId}/youtube`),

  /** Google's page, which leads back to the episode, or to Connections without one. */
  connectYoutube: (projectId: string, video_id?: string) =>
    requestJson<{ url: string }>(`/api/v1/projects/${projectId}/youtube/connect`, {
      method: "POST",
      body: JSON.stringify({ video_id }),
    }),

  disconnectYoutube: (projectId: string) =>
    requestJson<void>(`/api/v1/projects/${projectId}/youtube`, {
      method: "DELETE",
    }),

  uploadToYoutube: (videoId: string, body: YoutubeUploadRequest) =>
    requestJson<JobRecord>(`/api/v1/videos/${videoId}/youtube`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  setPublication: (videoId: string, body: { published: boolean; url?: string | null }) =>
    requestJson<VideoResponse>(`/api/v1/videos/${videoId}/publication`, {
      method: "PUT",
      body: JSON.stringify(body),
    }),

  setVideoIdentity: (videoId: string, identity_version_id: string) =>
    requestJson<VideoResponse>(`/api/v1/videos/${videoId}/identity`, {
      method: "PUT",
      body: JSON.stringify({ identity_version_id }),
    }),

  getProduction: (videoId: string) =>
    requestJson<ProductionResponse>(`/api/v1/videos/${videoId}/production`),

  saveScript: (videoId: string, script_text: string) =>
    requestJson<void>(`/api/v1/videos/${videoId}/script`, {
      method: "PUT",
      body: JSON.stringify({ script_text }),
    }),

  saveCast: (videoId: string, cast: Cast) =>
    requestJson<Cast>(`/api/v1/videos/${videoId}/cast`, {
      method: "PUT",
      body: JSON.stringify(cast),
    }),

  saveSceneDocument: (videoId: string, base_revision: number, scene_document: SceneDocumentV1) =>
    requestJson<{ scene_revision: number }>(`/api/v1/videos/${videoId}/scene-document`, {
      method: "PUT",
      body: JSON.stringify({ base_revision, scene_document }),
    }),

  uploadSprite: (projectId: string, characterId: string, expression: string, file: File) =>
    requestJson<CharacterResponse>(
      `/api/v1/projects/${projectId}/characters/${characterId}/sprites/${expression}`,
      {
        method: "PUT",
        body: file,
        headers: { "content-type": "application/octet-stream" },
      }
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

  uploadNarration: (videoId: string, recording: Blob, sceneId?: string) =>
    requestJson<JobRecord>(
      `/api/v1/videos/${videoId}/narration${sceneId ? `?${new URLSearchParams({ scene_id: sceneId })}` : ""}`,
      {
        method: "PUT",
        headers: { "content-type": "application/octet-stream" },
        body: recording,
      }
    ),

  translateVideo: (videoId: string, language: Language) =>
    requestJson<TranslateVideoResponse>(`/api/v1/videos/${videoId}/translations`, {
      method: "POST",
      body: JSON.stringify({ language }),
    }),

  getPublishing: (videoId: string) =>
    requestJson<PublishingResponse>(`/api/v1/videos/${videoId}/publishing`),

  savePublishWords: (videoId: string, body: { intro: string; tags: string[] }) =>
    requestJson<PublishKit>(`/api/v1/videos/${videoId}/publishing`, {
      method: "PUT",
      body: JSON.stringify(body),
    }),

  judgeFinding: (videoId: string, key: string, accepted: boolean) =>
    requestJson<Readiness>(`/api/v1/videos/${videoId}/findings`, {
      method: "PUT",
      body: JSON.stringify({ key, accepted }),
    }),

  makeShort: (videoId: string, body: MakeShortRequest) =>
    requestJson<MakeShortResponse>(`/api/v1/videos/${videoId}/shorts`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  startRun: (videoId: string, until: RunUntil, level?: Level) =>
    requestJson<RunResponse>(`/api/v1/videos/${videoId}/runs`, {
      method: "POST",
      body: JSON.stringify({ until, level }),
    }),

  /** What a video of this length takes, before there is one. */
  getPromptVideoPrices: (projectId: string, seconds: number) =>
    requestJson<WholeVideoPrices>(
      `/api/v1/projects/${projectId}/prompt-videos/prices?target_duration_sec=${seconds}`
    ),

  makePromptVideo: (projectId: string, body: PromptVideoRequest) =>
    requestJson<PromptVideoResponse>(`/api/v1/projects/${projectId}/prompt-videos`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  getRun: (videoId: string) =>
    requestJson<RunResponse | null>(`/api/v1/videos/${videoId}/runs/latest`),

  cancelRun: (videoId: string) =>
    requestJson<void>(`/api/v1/videos/${videoId}/runs/latest`, {
      method: "DELETE",
    }),

  listApiKeys: () => requestJson<ApiKeyResponse[]>("/api/v1/api-keys"),

  createApiKey: (name: string) =>
    requestJson<ApiComponents["schemas"]["CreatedApiKey"]>("/api/v1/api-keys", {
      method: "POST",
      body: JSON.stringify({ name }),
    }),

  deleteApiKey: (keyId: string) =>
    requestJson<void>(`/api/v1/api-keys/${keyId}`, { method: "DELETE" }),

  listWebhooks: () => requestJson<WebhookEndpoint[]>("/api/v1/webhook-endpoints"),

  createWebhook: (url: string) =>
    requestJson<ApiComponents["schemas"]["CreatedWebhook"]>("/api/v1/webhook-endpoints", {
      method: "POST",
      body: JSON.stringify({ url }),
    }),

  deleteWebhook: (endpointId: string) =>
    requestJson<void>(`/api/v1/webhook-endpoints/${endpointId}`, {
      method: "DELETE",
    }),

  testWebhook: (endpointId: string) =>
    requestJson<void>(`/api/v1/webhook-endpoints/${endpointId}/test`, {
      method: "POST",
    }),

  cancelJob: (jobId: string) =>
    requestJson<JobRecord>(`/api/v1/jobs/${jobId}/cancel`, { method: "POST" }),

  getCosts: () => requestJson<CostSummaryResponse>("/api/v1/costs"),

  getReliability: () => requestJson<ReliabilityResponse>("/api/v1/reliability"),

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

export const formatCredits = (credits: number): string =>
  `${credits.toLocaleString(numberLocale())} ${Math.abs(credits) === 1 ? t("credit") : t("credits")}`;

export function formatTimecode(ms: number): string {
  const safe = Math.max(0, Math.round(ms));
  const mins = Math.floor(safe / 60000);
  const secs = Math.floor((safe % 60000) / 1000);
  const centis = Math.floor((safe % 1000) / 10);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${String(centis).padStart(2, "0")}`;
}
