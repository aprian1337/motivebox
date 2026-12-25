import React, { useCallback, useEffect, useRef, useState } from "react";
import { YoutubeLogo } from "@phosphor-icons/react";
import { ConfirmDialog, SecretInput } from "@motivebox/ui";
import { FormError } from "../components/AccountLayout.js";
import { shortDate } from "../components/PublishForm.js";
import { studioApi, type KeyProvider, type YoutubeStatus } from "../lib/api.js";
import { YOUTUBE_PROBLEMS, openOpenrouter, takeArrival, type Arrival } from "../lib/connect.js";
import type { Studio } from "../lib/useStudio.js";
import { useSubmit } from "../lib/useSubmit.js";
import { t, tx } from "../lib/i18n.js";

const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err));

type Tone = "ok" | "warn" | "off";
const TONES: Record<Tone, string> = { ok: "text-ok", warn: "text-warn", off: "text-ink-secondary" };
const DOTS: Record<Tone, string> = { ok: "bg-ok", warn: "bg-warn", off: "bg-ink-muted" };

interface Note {
  text: string;
  failed: boolean;
}

/** One service: who it is and what it does, how it is doing, and what can be done about it. */
const ServiceRow: React.FC<{
  mark: React.ReactNode;
  name: string;
  use: string;
  state: { tone: Tone; text: string; detail?: React.ReactNode };
  /** What the last press led to. */
  note?: Note | null;
  actions?: React.ReactNode;
  dialog?: React.ReactNode;
  children?: React.ReactNode;
}> = ({ mark, name, use, state, note, actions, dialog, children }) => (
  <li className="border-t border-line py-7">
    <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-4 md:grid-cols-[auto_minmax(0,1fr)_auto]">
      <span
        aria-hidden="true"
        className="grid size-12 place-items-center rounded-md bg-muted font-display text-lg font-extrabold"
      >
        {mark}
      </span>
      <div className="min-w-0 max-w-[56ch]">
        <h3 className="text-[17px] font-bold">{name}</h3>
        <p className="mt-1 text-[15px] text-ink-secondary">{use}</p>
        <p className="mt-3 flex flex-wrap items-center gap-x-2 text-sm">
          <span aria-hidden="true" className={`size-2 rounded-full ${DOTS[state.tone]}`} />
          <span className={`font-semibold ${TONES[state.tone]}`}>{state.text}</span>
          {state.detail ? <span className="text-ink-secondary">{state.detail}</span> : null}
        </p>
        {note ? (
          <p
            role={note.failed ? "alert" : "status"}
            className={`mt-2 text-sm ${note.failed ? "text-err" : "text-ok"}`}
          >
            {note.text}
          </p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex flex-wrap items-start gap-2 max-md:col-start-2">{actions}</div>
      ) : null}
      {children ? <div className="col-start-2 min-w-0 md:col-end-4">{children}</div> : null}
    </div>
    {dialog}
  </li>
);

const KEY_PAGES: Record<KeyProvider, string> = {
  openrouter: "https://openrouter.ai/settings/keys",
  elevenlabs: "https://elevenlabs.io/app/settings/api-keys",
};
const NAMES: Record<KeyProvider, string> = {
  openrouter: t("OpenRouter"),
  elevenlabs: t("ElevenLabs"),
};

const KeyForm: React.FC<{
  provider: KeyProvider;
  onSave: (key: string) => Promise<void>;
  onClose: () => void;
}> = ({ provider, onSave, onClose }) => {
  const [key, setKey] = useState("");
  const form = useSubmit(() => onSave(key), onClose);
  return (
    <form className="max-w-[520px]" onSubmit={form.onSubmit}>
      <label className="mb-label" htmlFor={`key-${provider}`}>
        {tx("{v} API key", { v: NAMES[provider] })}
        <a
          href={KEY_PAGES[provider]}
          target="_blank"
          rel="noreferrer"
          className="font-semibold text-accent-text hover:underline"
        >
          {t("Create one")}
        </a>
      </label>
      <SecretInput
        id={`key-${provider}`}
        showLabel={t("Show key")}
        hideLabel={t("Hide key")}
        className="mb-mono"
        autoComplete="off"
        spellCheck={false}
        autoFocus
        required
        value={key}
        onChange={(e) => setKey(e.target.value)}
      />
      <p className="mt-2 mb-4 text-sm text-ink-secondary">
        {tx("We check it with {v}, encrypt it, and never show it again.", { v: NAMES[provider] })}
      </p>
      <FormError error={form.error} />
      <div className="flex gap-2">
        <button type="submit" className="mb-btn mb-btn-primary" disabled={form.busy}>
          {form.busy ? t("Checking...") : t("Save key")}
        </button>
        <button type="button" className="mb-btn" onClick={onClose}>
          {t("Cancel")}
        </button>
      </div>
    </form>
  );
};

/** OpenRouter connects with one press on its own page. ElevenLabs has no such page, so it takes a key. */
const ProviderRow: React.FC<{
  studio: Studio;
  provider: KeyProvider;
  canEdit: boolean;
  /** The workspace may not use keys of its own yet. */
  locked: boolean;
  arrival?: Arrival;
}> = ({ studio, provider, canEdit, locked, arrival }) => {
  const { providerKeys, setProviderKeys, reloadBilling } = studio;
  const saved = providerKeys.find((k) => k.provider === provider);
  const [busy, setBusy] = useState<"connect" | "test" | null>(null);
  const [note, setNote] = useState<Note | null>(null);
  const [typing, setTyping] = useState(false);
  const [removing, setRemoving] = useState(false);
  const name = NAMES[provider];
  const oauth = provider === "openrouter";

  const keep = useCallback(
    async (next: (typeof providerKeys)[number]) => {
      setProviderKeys([next, ...providerKeys.filter((k) => k.provider !== provider)]);
      await reloadBilling();
    },
    [provider, providerKeys, reloadBilling, setProviderKeys]
  );
  const attempt = async (kind: "connect" | "test", task: () => Promise<Note | null>) => {
    setBusy(kind);
    setNote(null);
    try {
      setNote(await task());
    } catch (err) {
      setNote({ text: messageOf(err), failed: true });
    } finally {
      setBusy(null);
    }
  };

  // The code works once, so it must not be sent again when React runs this twice.
  const finished = useRef(false);
  useEffect(() => {
    if (!arrival || finished.current) return;
    finished.current = true;
    const { openrouter } = arrival;
    if (openrouter) {
      void attempt("connect", async () => {
        await keep(await studioApi.connectOpenrouter(openrouter));
        return { text: t("Connected. You can make episodes now."), failed: false };
      });
    } else if (arrival.openrouterFailed) {
      setNote({ text: t("OpenRouter was not connected. Try again."), failed: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arrival]);

  const connect = () =>
    void attempt("connect", async () => {
      await openOpenrouter(studio.account?.workspace?.name ?? "Studio");
      return null;
    });
  const test = () =>
    void attempt("test", async () => {
      const { limit_usd, left_usd } = await studioApi.testProviderKey(provider);
      const left =
        limit_usd != null && left_usd != null
          ? t(" ${toFixed} of its ${toFixed2} limit is left.", {
              toFixed: left_usd.toFixed(2),
              toFixed2: limit_usd.toFixed(2),
            })
          : "";
      return {
        text: t("{name} accepts the key.{left}", { name, left }),
        failed: left_usd != null && left_usd <= 0,
      };
    });

  return (
    <ServiceRow
      mark={oauth ? "OR" : "11"}
      name={name}
      use={
        oauth
          ? "The AI behind research, scripts, scenes, drawings and voices. OpenRouter bills you for what you use."
          : "Optional. Speaks with your own ElevenLabs voices."
      }
      state={
        busy === "connect"
          ? { tone: "off", text: t("Connecting...") }
          : !saved
            ? { tone: "off", text: t("Not connected") }
            : {
                tone: saved.status === "active" ? "ok" : "warn",
                text: saved.status === "active" ? t("Connected") : t("Paused"),
                detail: (
                  <>
                    {tx("{part}, since {updatedat}", {
                      part: <span className="mb-mono">••••{saved.last_four}</span>,
                      updatedat: shortDate(saved.updated_at),
                    })}
                  </>
                ),
              }
      }
      note={note}
      actions={
        !canEdit || typing ? null : saved ? (
          <>
            <button type="button" className="mb-btn" disabled={busy !== null} onClick={test}>
              {busy === "test" ? t("Testing...") : t("Test")}
            </button>
            <button
              type="button"
              className="mb-btn"
              disabled={busy !== null}
              onClick={() => setRemoving(true)}
            >
              {t("Disconnect")}
            </button>
          </>
        ) : locked ? null : (
          <button
            type="button"
            className={oauth ? "mb-btn mb-btn-primary" : "mb-btn"}
            disabled={busy !== null}
            onClick={oauth ? connect : () => setTyping(true)}
          >
            {oauth ? t("Connect") : t("Add key")}
          </button>
        )
      }
      dialog={
        <ConfirmDialog
          open={removing}
          onOpenChange={setRemoving}
          title={t("Disconnect {name}?", { name })}
          body={t(
            "{v} Motivebox deletes the key. To end it at {name} too, delete it in your account there.",
            {
              v: oauth
                ? t("New scripts, voices and drawings stop until you connect it again.")
                : t("Voices from ElevenLabs stop."),
              name,
            }
          )}
          action={t("Disconnect")}
          onConfirm={async () => {
            await studioApi.deleteProviderKey(provider);
            setProviderKeys(providerKeys.filter((k) => k.provider !== provider));
            setNote(null);
            await reloadBilling();
          }}
        />
      }
    >
      {typing ? (
        <KeyForm
          provider={provider}
          onSave={async (key) => {
            await keep(await studioApi.saveProviderKey(provider, key));
            setNote(null);
          }}
          onClose={() => setTyping(false)}
        />
      ) : oauth && !saved && canEdit && !locked ? (
        <p className="text-sm text-ink-secondary">
          {t("You agree on OpenRouter's page and set a spending limit there. ")}
          <button type="button" className="mb-text-btn" onClick={() => setTyping(true)}>
            {t("Paste a key instead")}
          </button>
        </p>
      ) : null}
    </ServiceRow>
  );
};

const YoutubeRow: React.FC<{ studio: Studio; canEdit: boolean; result: string | null }> = ({
  studio,
  canEdit,
  result,
}) => {
  const { project } = studio;
  const projectId = project?.id;
  const [status, setStatus] = useState<YoutubeStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [note, setNote] = useState<Note | null>(
    result
      ? result === "connected"
        ? { text: t("Connected. Exports can go to this channel."), failed: false }
        : { text: YOUTUBE_PROBLEMS[result] ?? t("Google did not answer. Try again."), failed: true }
      : null
  );
  useEffect(() => {
    if (!projectId) return;
    let active = true;
    setStatus(null);
    studioApi
      .getYoutube(projectId)
      .then((next) => active && setStatus(next))
      .catch((err) => active && setNote({ text: messageOf(err), failed: true }));
    return () => {
      active = false;
    };
  }, [projectId]);

  const channel = status?.channel;
  const connect = async () => {
    if (!projectId) return;
    setBusy(true);
    setNote(null);
    try {
      window.location.assign((await studioApi.connectYoutube(projectId)).url);
    } catch (err) {
      setNote({ text: messageOf(err), failed: true });
      setBusy(false);
    }
  };
  return (
    <ServiceRow
      mark={
        channel?.thumbnail_url ? (
          <img
            src={channel.thumbnail_url}
            alt=""
            referrerPolicy="no-referrer"
            className="size-12 rounded-md"
          />
        ) : (
          <YoutubeLogo size={24} weight="fill" />
        )
      }
      name="YouTube"
      use={
        project
          ? `Where the exports of ${project.name} go. Every project has a channel of its own.`
          : "Sends exports to your channel. Make a project first."
      }
      state={
        channel
          ? {
              tone: channel.needs_reconnect ? "warn" : "ok",
              text: channel.needs_reconnect ? t("Needs a new permission") : t("Connected"),
              detail: channel.title,
            }
          : status && !status.available
            ? { tone: "off", text: t("Not available on this server yet") }
            : {
                tone: "off",
                text: project && !status && !note ? t("Checking...") : t("Not connected"),
              }
      }
      note={note}
      actions={
        canEdit && status?.available ? (
          <>
            {!channel || channel.needs_reconnect ? (
              <button
                type="button"
                className="mb-btn"
                disabled={busy || studio.readOnly}
                onClick={() => void connect()}
              >
                {busy ? t("Opening Google...") : channel ? t("Connect again") : t("Connect")}
              </button>
            ) : null}
            {channel ? (
              <button type="button" className="mb-btn" onClick={() => setRemoving(true)}>
                {t("Disconnect")}
              </button>
            ) : null}
          </>
        ) : null
      }
      dialog={
        <ConfirmDialog
          open={removing}
          onOpenChange={setRemoving}
          title={t("Disconnect {v}?", { v: channel?.title ?? t("the channel") })}
          body={t("Motivebox can no longer upload to it. The videos already there stay.")}
          action={t("Disconnect")}
          onConfirm={async () => {
            if (!projectId || !status) return;
            await studioApi.disconnectYoutube(projectId);
            setStatus({ ...status, channel: null });
            setNote(null);
          }}
        />
      }
    />
  );
};

/** Every outside account this workspace uses, and whether it works. */
export const ConnectionsWorkspace: React.FC<{
  studio: Studio;
  onOpenBilling: () => void;
}> = ({ studio, onOpenBilling }) => {
  const { account, billing } = studio;
  const [arrival] = useState(takeArrival);
  const access = account?.workspace?.ai_access;
  const canEdit = account?.role === "owner" || account?.role === "admin";
  const locked = access === "credits" && billing?.pass?.state !== "active";
  return (
    <div>
      <h1 className="font-display text-[40px] leading-none font-extrabold tracking-[-0.04em]">
        {t("Connections")}
      </h1>
      <p className="mt-4 mb-10 max-w-[56ch] text-[17px] text-ink-secondary">
        {canEdit
          ? t("The accounts Motivebox works with. Keys are encrypted and never shown again.")
          : t("The accounts Motivebox works with. Only an owner or admin can change them.")}
      </p>
      <ul className="max-w-[920px] border-b border-line">
        {access === "managed" ? (
          <ServiceRow
            mark="AI"
            name="AI"
            use={t(
              "Research, scripts, scenes, drawings and voices run on Motivebox's own accounts."
            )}
            state={{ tone: "ok", text: t("Included, nothing to set up") }}
          />
        ) : (
          <>
            {locked ? (
              <ServiceRow
                mark="AI"
                name="AI"
                use={t(
                  "Motivebox runs the AI and each step takes credits. A plan lets you use your own accounts instead, and there is one just for that."
                )}
                state={{ tone: "ok", text: t("Included, paid with credits") }}
                actions={
                  <button type="button" className="mb-btn" onClick={onOpenBilling}>
                    {t("Compare plans")}
                  </button>
                }
              />
            ) : null}
            {(["openrouter", "elevenlabs"] as const)
              .filter((id) => !locked || studio.providerKeys.some((k) => k.provider === id))
              .map((id) => (
                <ProviderRow
                  key={id}
                  studio={studio}
                  provider={id}
                  canEdit={canEdit}
                  locked={locked}
                  arrival={id === "openrouter" ? arrival : undefined}
                />
              ))}
          </>
        )}
        <YoutubeRow studio={studio} canEdit={canEdit} result={arrival.youtube} />
      </ul>
    </div>
  );
};
