import { t } from "./i18n.js";

/** The way to another service's page and back: OpenRouter (OAuth with PKCE) and YouTube. */

const PENDING = "motivebox.openrouter-connect";

const base64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");

const random = () => base64Url(crypto.getRandomValues(new Uint8Array(32)));

/** Leaves Studio for the page where the person agrees. The secret stays in this tab. */
export async function openOpenrouter(workspaceName: string): Promise<void> {
  const verifier = random();
  const state = random();
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  sessionStorage.setItem(PENDING, JSON.stringify({ verifier, state }));
  const url = new URL("https://openrouter.ai/auth");
  url.search = new URLSearchParams({
    callback_url: `${window.location.origin}/studio?page=connections`,
    code_challenge: base64Url(new Uint8Array(hash)),
    code_challenge_method: "S256",
    state,
    key_label: t("Motivebox, {workspaceName}", { workspaceName }).slice(0, 80),
  }).toString();
  window.location.assign(url);
}

export interface Arrival {
  /** For the server, once. Null when this tab did not ask for it. */
  openrouter: { code: string; code_verifier: string } | null;
  /** The person came back from OpenRouter without a usable answer. */
  openrouterFailed: boolean;
  /** What Google answered. */
  youtube: string | null;
}

/** Reads what the other page answered and takes it out of the address. */
export function takeArrival(): Arrival {
  const url = new URL(window.location.href);
  const { searchParams } = url;
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const youtube = searchParams.get("youtube");
  for (const name of ["code", "state", "youtube", "page", "error"]) searchParams.delete(name);
  window.history.replaceState(null, "", url);

  const saved = sessionStorage.getItem(PENDING);
  sessionStorage.removeItem(PENDING);
  const pending = saved ? (JSON.parse(saved) as { verifier: string; state: string }) : null;
  const ours = code !== null && pending !== null && state === pending.state;
  return {
    openrouter: ours ? { code, code_verifier: pending.verifier } : null,
    openrouterFailed: !ours && (code !== null || (pending !== null && youtube === null)),
    youtube,
  };
}

export const arrivesAtConnections = () =>
  new URLSearchParams(window.location.search).get("page") === "connections";

/** What Google's page answered, when it was not a channel. */
export const YOUTUBE_PROBLEMS: Record<string, string> = {
  declined: t("The channel was not connected, because the permission was not given."),
  no_channel: t(
    "That Google account has no YouTube channel. Create one on YouTube, then try again."
  ),
  failed: t("Google did not confirm the channel. Try again."),
};
