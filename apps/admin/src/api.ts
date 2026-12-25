import type { ApiComponents } from "@motivebox/contracts";

type Schemas = ApiComponents["schemas"];
export type AdminSession = Schemas["AdminSessionResponse"];
export type Overview = Schemas["OverviewResponse"];
export type OrganizationRow = Schemas["OrganizationRow"];
export type OrganizationDetail = Schemas["OrganizationDetail"];
export type OrganizationChange = Schemas["OrganizationChange"];
export type OrganizationBilling = Schemas["OrganizationBilling"];
export type AdminPayment = Schemas["AdminPayment"];
export type AdminPayout = Schemas["AdminPayout"];
export type InviteRow = Schemas["InviteRow"];
export type IssuedLink = Schemas["IssuedLink"];
export type JobRow = Schemas["AdminJobRow"];
export type AuditRow = Schemas["AuditRow"];
export type RefusedText = Schemas["RefusedText"];
export type ServiceName = Schemas["Service"];
export type ServiceSettings = Schemas["ServiceSettings"];
export type ModelChoice = Schemas["ModelChoice"];
export type Promotion = Schemas["PromotionResponse"];
export type PromotionPlan = Schemas["PromotionPlan"];
export type PromotionPreview = Schemas["PromotionPreview"];
export type PromotionPerson = Schemas["PromotionPerson"];
export type SegmentPreset = Schemas["SegmentPreset"];
export type Reward = Schemas["Reward"];
export type Audience = Schemas["Audience"];
export type OperatorRow = Schemas["OperatorRow"];

let signedOut: (() => void) | null = null;

/** Called when the session has ended, for instance after 8 idle hours. */
export function onSignedOut(listener: () => void) {
  signedOut = listener;
}

async function send<T>(method: string, path: string, body?: unknown): Promise<T> {
  const resp = await fetch(`/api/v1/admin${path}`, {
    method,
    headers: body === undefined ? {} : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!resp.ok) {
    if (resp.status === 401 && !path.startsWith("/auth/")) signedOut?.();
    const problem = (await resp.json().catch(() => null)) as { message?: string } | null;
    throw new Error(problem?.message ?? `The server answered ${resp.status}`);
  }
  return (resp.status === 202 || resp.status === 204 ? undefined : await resp.json()) as T;
}

const query = (values: Record<string, string | number>) =>
  `?${new URLSearchParams(Object.entries(values).map(([k, v]) => [k, String(v)]))}`;

export const adminApi = {
  session: () => send<AdminSession>("GET", "/auth/session"),
  login: (email: string, password: string) =>
    send<AdminSession>("POST", "/auth/login", { email, password }),
  forgotPassword: (email: string) => send<void>("POST", "/auth/forgot-password", { email }),
  setup: (token: string, password: string) =>
    send<AdminSession>("POST", "/auth/setup", { token, password }),
  enroll: () => send<Schemas["EnrollResponse"]>("POST", "/auth/enroll"),
  verify: (code: string) => send<AdminSession>("POST", "/auth/verify", { code }),
  logout: () => send<void>("POST", "/auth/logout"),

  overview: () => send<Overview>("GET", "/overview"),
  organizations: (search: string, page: number) =>
    send<OrganizationRow[]>("GET", `/organizations${query({ search, page })}`),
  organization: (id: string) => send<OrganizationDetail>("GET", `/organizations/${id}`),
  changeOrganization: (id: string, change: OrganizationChange) =>
    send<OrganizationDetail>("PATCH", `/organizations/${id}`, change),
  organizationBilling: (id: string) =>
    send<OrganizationBilling>("GET", `/organizations/${id}/billing`),
  adjustCredits: (id: string, body: Schemas["AdjustCreditsRequest"]) =>
    send<OrganizationBilling>("POST", `/organizations/${id}/credits`, body),
  setPass: (id: string, body: Schemas["SetPassRequest"]) =>
    send<OrganizationBilling>("PUT", `/organizations/${id}/pass`, body),
  payments: (status: string, page: number) =>
    send<AdminPayment[]>("GET", `/payments${query({ status, page })}`),
  checkPayment: (id: string) => send<AdminPayment>("POST", `/payments/${id}/check`),
  resolvePayment: (id: string, body: Schemas["ResolvePaymentRequest"]) =>
    send<AdminPayment>("POST", `/payments/${id}/resolve`, body),
  payouts: () => send<AdminPayout[]>("GET", "/payouts"),
  settlePayout: (id: string, body: Schemas["SettlePayoutRequest"]) =>
    send<void>("POST", `/payouts/${id}/settle`, body),
  promotions: () => send<Promotion[]>("GET", "/promotions"),
  promotion: (id: string) => send<Promotion>("GET", `/promotions/${id}`),
  promotionPeople: (id: string, page: number) =>
    send<PromotionPerson[]>("GET", `/promotions/${id}/people${query({ page })}`),
  segments: () => send<SegmentPreset[]>("GET", "/promotions/segments"),
  previewPromotion: (body: Schemas["PreviewRequest"]) =>
    send<PromotionPreview>("POST", "/promotions/preview", body),
  savePromotion: (id: string | null, plan: PromotionPlan) =>
    id
      ? send<Promotion>("PUT", `/promotions/${id}`, plan)
      : send<Promotion>("POST", "/promotions", plan),
  deletePromotion: (id: string) => send<void>("DELETE", `/promotions/${id}`),
  changePromotion: (id: string, body: Schemas["ChangePromotionRequest"]) =>
    send<Promotion>("POST", `/promotions/${id}/change`, body),
  money: () => send<Schemas["MoneyResponse"]>("GET", "/money"),
  services: () => send<Schemas["ServicesResponse"]>("GET", "/services"),
  settings: () => send<ServiceSettings[]>("GET", "/settings"),
  saveSettings: (service: ServiceName, values: Record<string, string>) =>
    send<ServiceSettings>("PUT", `/settings/${service}`, { values }),
  resetSettings: (service: ServiceName) => send<ServiceSettings>("DELETE", `/settings/${service}`),
  modelChoices: () => send<ModelChoice[]>("GET", "/model-choices"),
  testEmail: () => send<void>("POST", "/test-email"),
  google: () => send<Schemas["GoogleClientResponse"]>("GET", "/google"),
  saveGoogle: (body: Schemas["SaveGoogleClientRequest"]) =>
    send<Schemas["GoogleClientResponse"]>("PUT", "/google", body),
  telegram: () => send<Schemas["TelegramResponse"]>("GET", "/telegram"),
  saveTelegram: (token: string) => send<Schemas["TelegramResponse"]>("PUT", "/telegram", { token }),
  removeTelegram: () => send<void>("DELETE", "/telegram"),
  testTelegram: () => send<void>("POST", "/telegram/test"),
  refusedTexts: (decided: boolean, page: number) =>
    send<RefusedText[]>("GET", `/refused-texts${query({ decided: String(decided), page })}`),
  decideRefused: (id: string, allow: boolean) =>
    send<void>("POST", `/refused-texts/${id}`, { allow }),
  auditExportUrl: (from: Date, to: Date) =>
    `/api/v1/admin/audit-logs/export?${new URLSearchParams({ from: from.toISOString(), to: to.toISOString() })}`,
  removeGoogle: () => send<void>("DELETE", "/google"),
  resetPassword: (userId: string) => send<IssuedLink>("POST", `/users/${userId}/password-reset`),

  invites: () => send<InviteRow[]>("GET", "/invites"),
  invite: (body: Schemas["CreateInviteRequest"]) => send<IssuedLink>("POST", "/invites", body),
  revokeInvite: (id: string) => send<void>("DELETE", `/invites/${id}`),

  jobs: (status: string, page: number) => send<JobRow[]>("GET", `/jobs${query({ status, page })}`),
  changeJob: (id: string, action: "retry" | "cancel") =>
    send<JobRow>("POST", `/jobs/${id}/${action}`),

  auditLogs: (page: number) => send<AuditRow[]>("GET", `/audit-logs${query({ page })}`),
  operators: () => send<OperatorRow[]>("GET", "/operators"),
  addOperator: (body: Schemas["CreateOperatorRequest"]) =>
    send<IssuedLink>("POST", "/operators", body),
  changeOperator: (id: string, body: Schemas["UpdateOperatorRequest"]) =>
    send<void>("PATCH", `/operators/${id}`, body),
};
