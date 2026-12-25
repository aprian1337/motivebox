const STORAGE_KEY = "motivebox_referral";
const KEPT_MS = 60 * 86_400_000;

/** Remembers whose link led here (`?ref=CODE`) and takes the code out of the address. */
export function keepReferral() {
  const url = new URL(window.location.href);
  const code = url.searchParams.get("ref");
  if (code === null) return;
  url.searchParams.delete("ref");
  window.history.replaceState(null, "", url);
  if (!/^[0-9a-z]{4,32}$/.test(code)) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ code, until: Date.now() + KEPT_MS }));
  } catch {
    // Storage can be blocked.
  }
}

/** The code a new account is opened with. */
export function referral(): string | undefined {
  try {
    const { code, until } = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "{}");
    return until > Date.now() ? code : undefined;
  } catch {
    return undefined;
  }
}
