import React, { useState } from "react";
import { studioApi } from "../lib/api.js";
import { t } from "../lib/i18n.js";
import { FormError } from "./AccountLayout.js";

/** Why Google did not lead into Studio. The server puts the code into the address. */
const PROBLEMS: Record<string, string> = {
  expired: t("That took too long. Continue with Google again."),
  declined: t("Google was not allowed to sign you in."),
  failed: t("Google could not sign you in. Try again."),
  no_account: t(
    "This Google account has no Motivebox account yet. Open the link in your invitation first."
  ),
  other_account: t("That was another Google account. Choose the one with the address above."),
  use_password: t("This address has an account already. Use its password below."),
  full: t("Every seat of this workspace is taken. Ask its owner to make room."),
};

/** Reads the answer once and takes it out of the address. */
export function takeGoogleProblem(): string | null {
  const url = new URL(window.location.href);
  const code = url.searchParams.get("google");
  if (code === null) return null;
  url.searchParams.delete("google");
  window.history.replaceState(null, "", url);
  return PROBLEMS[code] ?? null;
}

/** Google's own mark. Its colors may not change. */
const GoogleMark = () => (
  <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
    <path
      fill="#EA4335"
      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
    />
    <path
      fill="#4285F4"
      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
    />
    <path
      fill="#FBBC05"
      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
    />
    <path
      fill="#34A853"
      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
    />
  </svg>
);

/** The quick way in, above the form it replaces. `link` is the token of an invitation. */
export const GoogleSignIn: React.FC<{ link?: string; problem: string | null; or: string }> = ({
  link,
  problem,
  or,
}) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      window.location.assign((await studioApi.startGoogle(link)).url);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };
  return (
    <div className="mb-7">
      <FormError error={error ?? problem} />
      <button
        type="button"
        className="mb-btn mb-btn-lg mb-btn-google w-full"
        disabled={busy}
        onClick={() => void start()}
      >
        <GoogleMark />
        {busy ? t("Opening Google...") : t("Continue with Google")}
      </button>
      <p className="mt-7 flex items-center gap-4 text-sm text-ink-secondary before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">
        {or}
      </p>
    </div>
  );
};
