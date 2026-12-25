import React from "react";
import { CheckCircle, MinusCircle } from "@phosphor-icons/react";
import { adminApi } from "../api.js";
import { STAGES, ago, usd, when } from "../format.js";
import { ListState, PageTitle, useLoad } from "../shared.js";

const CAPABILITIES: Record<string, string> = {
  research: "Research",
  text_llm: "Writing and drawing",
  co_editor_patch: "Requested edits",
  image_gen: "Images",
  image_vision: "Image checks",
  voice_tts: "Voice",
  stt_align: "Caption timing",
  render: "Export",
  video_gen: "Video clips",
};

/** Whether what Motivebox stands on works, and what it costs. */
export const ServicesPage: React.FC<{ onSetUp?: (part: string) => void }> = ({ onSetUp }) => {
  const { data, error, reload } = useLoad(adminApi.services, "services", 30_000);
  if (!data) {
    return (
      <>
        <PageTitle title="Services" />
        <ListState loading error={error} empty={false} onRetry={reload} />
      </>
    );
  }
  const heading = "mb-4 font-display text-2xl font-extrabold tracking-[-0.03em]";
  const has = (id: string) => data.providers.includes(id);
  const parts: Array<{ name: string; on: boolean; note: string; part?: string }> = [
    {
      name: "OpenRouter",
      on: has("openrouter"),
      note: "Research, writing, drawing and voices",
      part: "openrouter",
    },
    {
      name: "AI models",
      on: has("openrouter"),
      note: "Four levels from cheap to clever, and which step uses which",
      part: "models",
    },
    {
      name: "ElevenLabs",
      on: has("elevenlabs"),
      note: "Optional second voice",
      part: "elevenlabs",
    },
    {
      name: "Pexels and Pixabay",
      on: data.stock_footage,
      note: "More camera footage. The free archives always work",
      part: "footage",
    },
    {
      name: "Midtrans",
      on: data.payments,
      note: data.payments_sandbox ? "Test mode, no real money" : "QRIS and bank transfers",
      part: "midtrans",
    },
    {
      name: "Dodo Payments",
      on: data.dollars,
      note: data.dollars_sandbox ? "Test mode, no real money" : "Cards, in dollars",
      part: "dodo",
    },
    {
      name: "Resend",
      on: data.email,
      note: data.emails_waiting ? `${data.emails_waiting} emails waiting` : "Emails go out",
      part: "resend",
    },
    {
      name: "Google",
      on: data.google,
      note: "Sign-in, and uploads to YouTube channels",
      part: "google",
    },
    {
      name: "Telegram",
      on: data.telegram,
      note: "Tells you when something is wrong",
      part: "telegram",
    },
    {
      name: "Open sign-up",
      on: data.open_signup,
      note: data.open_signup ? "Anyone can create a workspace" : "By invitation only",
      part: "signup",
    },
  ];
  return (
    <>
      <PageTitle title="Services" />
      <ul className="mb-14 grid gap-x-12 sm:grid-cols-2">
        {parts.map(({ name, on, note, part }) => (
          <li key={name} className="flex items-start gap-3 border-t border-line py-4">
            {on ? (
              <CheckCircle
                size={22}
                weight="fill"
                className="shrink-0 text-ok"
                aria-hidden="true"
              />
            ) : (
              <MinusCircle size={22} className="shrink-0 text-ink-muted" aria-hidden="true" />
            )}
            <div>
              <p className="text-[15px] font-semibold">
                {name}
                {on ? null : (
                  <span className="font-normal text-ink-secondary">
                    {part === "signup" ? ", closed" : ", not set up"}
                  </span>
                )}
              </p>
              <p className="text-sm text-ink-secondary">{note}</p>
            </div>
            {part && onSetUp ? (
              <button type="button" className="mb-btn ml-auto" onClick={() => onSetUp(part)}>
                {on || part === "signup" ? "Change" : "Set up"}
                <span className="sr-only"> {name}</span>
              </button>
            ) : null}
          </li>
        ))}
      </ul>

      <section className="mb-14">
        <h2 className={heading}>Steps in the last 24 hours</h2>
        {data.stages.length ? (
          <div className="con-scroll">
            <table className="mb-table">
              <thead>
                <tr>
                  <th>Step</th>
                  <th className="text-right">Finished</th>
                  <th className="text-right">Failed</th>
                  <th className="text-right">Usual time</th>
                  <th>Last problem</th>
                </tr>
              </thead>
              <tbody>
                {data.stages.map((stage) => (
                  <tr key={stage.stage}>
                    <td className="font-semibold">{STAGES[stage.stage] ?? stage.stage}</td>
                    <td className="mb-mono text-right text-sm">{stage.finished}</td>
                    <td className={`mb-mono text-right text-sm ${stage.failed ? "text-err" : ""}`}>
                      {stage.failed}
                    </td>
                    <td className="mb-mono text-right text-sm">
                      {stage.median_seconds == null ? "" : `${Math.round(stage.median_seconds)} s`}
                    </td>
                    <td className="max-w-[44ch] text-sm whitespace-normal text-ink-secondary">
                      {stage.last_error}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-[15px] text-ink-secondary">Nothing ran.</p>
        )}
      </section>

      <section className="mb-14">
        <h2 className={heading}>Models in the last 30 days</h2>
        {data.models.length ? (
          <div className="con-scroll">
            <table className="mb-table">
              <thead>
                <tr>
                  <th>Model</th>
                  <th>Used for</th>
                  <th className="text-right">Calls</th>
                  <th className="text-right">Per call</th>
                  <th className="text-right">Total</th>
                  <th>Last used</th>
                </tr>
              </thead>
              <tbody>
                {data.models.map((m) => (
                  <tr key={`${m.capability}${m.provider}${m.model}`}>
                    <td>
                      <span className="mb-mono text-sm">{m.model}</span>
                      <span className="block text-sm text-ink-secondary">{m.provider}</span>
                    </td>
                    <td>{CAPABILITIES[m.capability] ?? m.capability}</td>
                    <td className="mb-mono text-right text-sm">{m.calls}</td>
                    <td className="mb-mono text-right text-sm">
                      ${Number(m.usd_per_call).toFixed(4)}
                    </td>
                    <td className="mb-mono text-right text-sm">{usd(m.usd_cost)}</td>
                    <td className="text-ink-secondary">{ago(m.last_used_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-[15px] text-ink-secondary">No paid calls yet.</p>
        )}
      </section>

      {data.failed_emails.length ? (
        <section>
          <h2 className={heading}>Emails that did not arrive</h2>
          <div className="con-scroll">
            <table className="mb-table">
              <tbody>
                {data.failed_emails.map((mail) => (
                  <tr key={mail.id}>
                    <td>
                      <span className="font-semibold">{mail.subject}</span>
                      <span className="block text-sm text-ink-secondary">{mail.to_email}</span>
                    </td>
                    <td className="max-w-[44ch] text-sm whitespace-normal text-err">
                      {mail.last_error}
                    </td>
                    <td className="text-ink-secondary">{when(mail.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </>
  );
};
