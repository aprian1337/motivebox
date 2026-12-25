import React, { useState } from "react";
import { ArrowLeft, ArrowUpRight, Check, Copy } from "@phosphor-icons/react";
import { ConfirmDialog } from "@motivebox/ui";
import { adminApi } from "../api.js";
import { when } from "../format.js";
import { FormError, ListState, PageTitle, useLoad, useSubmit } from "../shared.js";

const Outside: React.FC<{ href: string; children: React.ReactNode }> = ({ href, children }) => (
  <a
    href={href}
    target="_blank"
    rel="noreferrer"
    className="inline-flex items-center gap-1 font-semibold text-accent-text hover:underline"
  >
    {children}
    <ArrowUpRight size={14} aria-hidden="true" />
  </a>
);

const CopyLine: React.FC<{ label: string; text: string }> = ({ label, text }) => {
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-3 flex items-center gap-2 rounded-md bg-muted py-1.5 pr-1.5 pl-4">
      <code className="mb-mono min-w-0 flex-1 text-sm break-all">{text}</code>
      <button
        type="button"
        className="mb-icon-btn shrink-0"
        aria-label={copied ? "Copied" : `Copy the address for ${label}`}
        onClick={() => void navigator.clipboard.writeText(text).then(() => setCopied(true))}
      >
        {copied ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />}
      </button>
    </div>
  );
};

const Step: React.FC<{ number: number; title: string; children: React.ReactNode }> = ({
  number,
  title,
  children,
}) => (
  <li className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 border-t border-line py-7">
    <span
      aria-hidden="true"
      className="w-6 font-display text-2xl leading-7 font-extrabold tracking-[-0.03em] text-ink-muted"
    >
      {number}
    </span>
    <div className="max-w-[64ch] text-[15px] leading-relaxed text-ink-secondary">
      <h2 className="mb-2 text-[17px] leading-7 font-bold text-ink">{title}</h2>
      {children}
    </div>
  </li>
);

/** Walks an operator through the OAuth client at Google and stores it. */
export const GooglePage: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { data, error, setData, reload } = useLoad(adminApi.google, "google");
  const [id, setId] = useState("");
  const [secret, setSecret] = useState("");
  const [removing, setRemoving] = useState(false);
  const form = useSubmit(async () => {
    setData(await adminApi.saveGoogle({ client_id: id, client_secret: secret }));
    setId("");
    setSecret("");
  });

  return (
    <>
      <button type="button" className="mb-text-btn mb-4 inline-flex min-h-11 items-center gap-1.5" onClick={onBack}>
        <ArrowLeft size={16} aria-hidden="true" />
        Services
      </button>
      <PageTitle title="Google" />
      <p className="mb-10 max-w-[56ch] text-[17px] text-ink-secondary">
        One client at Google lets people sign in with their Google account and connect their YouTube
        channel. It is free.
      </p>
      {!data ? (
        <ListState loading error={error} empty={false} onRetry={reload} />
      ) : (
        <>
          {data.client_id ? (
            <div className="mb-10 flex flex-wrap items-center gap-x-6 gap-y-3">
              <p role="status" className="min-w-0 text-[15px]">
                <span aria-hidden="true" className="mr-2 inline-block size-2 rounded-full bg-ok" />
                <span className="font-semibold text-ok">On.</span>{" "}
                <span className="mb-mono text-sm break-all">{data.client_id}</span>
                <span className="block text-sm text-ink-secondary">
                  {data.from_server
                    ? "From the settings of the server. A client saved here replaces it."
                    : `Saved by ${data.updated_by} ${data.updated_at ? when(data.updated_at) : ""}`}
                </span>
              </p>
              {data.from_server ? null : (
                <button type="button" className="mb-btn" onClick={() => setRemoving(true)}>
                  Remove
                </button>
              )}
            </div>
          ) : null}
          <ol className="border-b border-line">
            <Step number={1} title="Make a project">
              <p>
                <Outside href="https://console.cloud.google.com/projectcreate">
                  Create a project
                </Outside>{" "}
                named Motivebox. Then open{" "}
                <Outside href="https://console.cloud.google.com/auth/overview">
                  Google Auth Platform
                </Outside>{" "}
                and press Get started. Enter Motivebox as the app name and your email, and choose
                External as the audience.
              </p>
            </Step>
            <Step number={2} title="Make a client">
              <p>
                Under{" "}
                <Outside href="https://console.cloud.google.com/auth/clients">Clients</Outside>{" "}
                press Create client and choose Web application. Add both addresses to Authorized
                redirect URIs, letter for letter.
              </p>
              <CopyLine label="sign-in" text={data.sign_in_redirect} />
              <CopyLine label="YouTube" text={data.youtube_redirect} />
            </Step>
            <Step number={3} title="Paste what Google shows">
              <p className="mb-5">
                Google shows the secret only once. We check it with Google and store it encrypted.
              </p>
              <form className="max-w-[520px]" onSubmit={form.onSubmit}>
                <div className="mb-field">
                  <label className="mb-label" htmlFor="google-id">
                    Client ID
                  </label>
                  <input
                    id="google-id"
                    className="mb-input mb-mono"
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="....apps.googleusercontent.com"
                    required
                    value={id}
                    onChange={(e) => setId(e.target.value)}
                  />
                </div>
                <div className="mb-field">
                  <label className="mb-label" htmlFor="google-secret">
                    Client secret
                  </label>
                  <input
                    id="google-secret"
                    type="password"
                    className="mb-input mb-mono"
                    autoComplete="off"
                    required
                    value={secret}
                    onChange={(e) => setSecret(e.target.value)}
                  />
                </div>
                <FormError error={form.error} />
                <button type="submit" className="mb-btn mb-btn-primary" disabled={form.busy}>
                  {form.busy ? "Checking..." : data.client_id ? "Replace" : "Save"}
                </button>
              </form>
            </Step>
            <Step number={4} title="Open it to everyone">
              <p>
                Under{" "}
                <Outside href="https://console.cloud.google.com/auth/audience">Audience</Outside>{" "}
                press Publish app. Signing in needs no review by Google.
              </p>
            </Step>
            <Step number={5} title="For YouTube, turn on its API">
              <p>
                Enable the{" "}
                <Outside href="https://console.cloud.google.com/apis/library/youtube.googleapis.com">
                  YouTube Data API v3
                </Outside>{" "}
                in the same project. Until Google has reviewed the app, connecting a channel shows a
                warning and works for 100 people at most.
              </p>
            </Step>
          </ol>
        </>
      )}
      <ConfirmDialog
        open={removing}
        onOpenChange={setRemoving}
        title="Remove the Google client?"
        body="Nobody can sign in with Google any more, and connected YouTube channels stop. People without a password need a reset link."
        action="Remove"
        onConfirm={async () => {
          await adminApi.removeGoogle();
          reload();
        }}
      />
    </>
  );
};
