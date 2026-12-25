import React, { useEffect, useState } from "react";
import { ArrowLeft, ArrowUpRight } from "@phosphor-icons/react";
import { ConfirmDialog, SecretInput } from "@motivebox/ui";
import { adminApi } from "../api.js";
import { Outside, Step } from "../Steps.js";
import { FormError, ListState, PageTitle, useLoad, useSubmit } from "../shared.js";

/** Connects a Telegram bot that tells an operator about problems. */
export const TelegramPage: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const [waiting, setWaiting] = useState(false);
  // Pressing Start happens in Telegram, so this page keeps looking whether it did.
  const { data, error, setData, reload } = useLoad(
    adminApi.telegram,
    "telegram",
    waiting ? 3_000 : undefined
  );
  const [token, setToken] = useState("");
  const [removing, setRemoving] = useState(false);
  const [sent, setSent] = useState(false);
  const form = useSubmit(async () => {
    setData(await adminApi.saveTelegram(token));
    setToken("");
    setSent(false);
  });
  const test = useSubmit(async () => {
    setSent(false);
    await adminApi.testTelegram();
    setSent(true);
  });
  const unfinished = Boolean(data?.username && !data.chat_name);
  useEffect(() => setWaiting(unfinished), [unfinished]);

  return (
    <>
      <button
        type="button"
        className="mb-text-btn mb-4 inline-flex min-h-11 items-center gap-1.5"
        onClick={onBack}
      >
        <ArrowLeft size={16} aria-hidden="true" />
        Services
      </button>
      <PageTitle title="Telegram" />
      <p className="mb-10 max-w-[56ch] text-[17px] text-ink-secondary">
        A bot writes to you when jobs get stuck, exports fail, AI costs more than usual or a payment
        needs you, and again when it is over.
        {data?.by_email ? " Operators get the same by email." : ""}
      </p>
      {!data ? (
        <ListState loading error={error} empty={false} onRetry={reload} />
      ) : data.chat_name ? (
        <>
          <p role="status" className="text-[15px]">
            <span aria-hidden="true" className="mr-2 inline-block size-2 rounded-full bg-ok" />
            <span className="font-semibold text-ok">On.</span> @{data.username} writes to{" "}
            {data.chat_name}.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="mb-btn"
              disabled={test.busy}
              onClick={() => void test.onSubmit()}
            >
              {test.busy ? "Sending..." : "Send a test"}
            </button>
            <button type="button" className="mb-btn" onClick={() => setRemoving(true)}>
              Remove
            </button>
            {sent ? (
              <span role="status" className="text-[15px] text-ink-secondary">
                Sent. Look in Telegram.
              </span>
            ) : null}
          </div>
          <div className="mt-4">
            <FormError error={test.error} />
          </div>
        </>
      ) : (
        <ol className="border-b border-line">
          <Step number={1} title="Make a bot">
            <p>
              Open <Outside href="https://t.me/BotFather">BotFather</Outside> in Telegram, send{" "}
              <code className="mb-mono text-sm">/newbot</code> and pick a name. It answers with a
              token.
            </p>
          </Step>
          <Step number={2} title="Paste the token">
            {data.username ? (
              <p className="mb-5">
                <span className="font-semibold text-ok">Saved.</span> The bot is @{data.username}.
              </p>
            ) : (
              <p className="mb-5">We check it with Telegram and store it encrypted.</p>
            )}
            <form className="max-w-[520px]" onSubmit={form.onSubmit}>
              <div className="mb-field">
                <label className="mb-label" htmlFor="telegram-token">
                  {data.username ? "Another token" : "Token"}
                </label>
                <SecretInput
                  id="telegram-token"
                  showLabel="Show token"
                  hideLabel="Hide token"
                  className="mb-mono"
                  autoComplete="off"
                  required
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                />
              </div>
              <FormError error={form.error} />
              <button
                type="submit"
                className={data.username ? "mb-btn" : "mb-btn mb-btn-primary"}
                disabled={form.busy}
              >
                {form.busy ? "Checking..." : data.username ? "Replace" : "Save"}
              </button>
            </form>
          </Step>
          <Step number={3} title="Press Start in your bot">
            <p>
              Whoever presses Start on this link gets the messages. This page notices it by itself.
            </p>
            {data.start_url ? (
              <a
                href={data.start_url}
                target="_blank"
                rel="noreferrer"
                className="mb-btn mb-btn-primary mt-5"
              >
                Open the bot
                <ArrowUpRight size={16} aria-hidden="true" />
              </a>
            ) : null}
            {error ? (
              <p role="alert" className="mt-3 text-err">
                {error}
              </p>
            ) : null}
          </Step>
        </ol>
      )}
      <ConfirmDialog
        open={removing}
        onOpenChange={setRemoving}
        title="Remove the bot?"
        body="Nobody hears about problems in Telegram any more."
        action="Remove"
        onConfirm={async () => {
          await adminApi.removeTelegram();
          reload();
        }}
      />
    </>
  );
};
