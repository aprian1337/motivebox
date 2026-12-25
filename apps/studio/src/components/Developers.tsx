import React, { useCallback, useEffect, useState } from "react";
import { ConfirmDialog, Menu } from "@motivebox/ui";
import { studioApi, type ApiKeyResponse, type WebhookEndpoint } from "../lib/api.js";
import { useSubmit } from "../lib/useSubmit.js";
import { FormError } from "./AccountLayout.js";
import { CopyButton } from "./CopyButton.js";
import { shortDate } from "./PublishForm.js";
import { t, tx } from "../lib/i18n.js";

const REFRESH_MS = 3000;

/** A key or signing secret, right after it was made. The server keeps no copy to show again. */
const Secret: React.FC<{ what: string; value: string; onDone: () => void }> = ({
  what,
  value,
  onDone,
}) => (
  <div className="mt-6 rounded-md bg-accent-soft p-5">
    <p className="text-[15px]">{tx("Copy {what} now. It is shown only this once.", { what })}</p>
    <p className="mb-mono mt-3 text-sm break-all">{value}</p>
    <div className="mt-4 flex gap-2">
      <CopyButton text={value} className="mb-btn mb-btn-primary" />
      <button type="button" className="mb-text-btn px-3" onClick={onDone}>
        {t("I saved it")}
      </button>
    </div>
  </div>
);

const OneField: React.FC<{
  id: string;
  label: string;
  type?: "text" | "url";
  placeholder: string;
  action: string;
  onSubmit: (value: string) => Promise<void>;
}> = ({ id, label, type = "text", placeholder, action, onSubmit }) => {
  const [value, setValue] = useState("");
  const form = useSubmit(
    () => onSubmit(value),
    () => setValue("")
  );
  return (
    <form className="mt-6 max-w-[640px]" onSubmit={form.onSubmit}>
      <label className="mb-label" htmlFor={id}>
        {label}
      </label>
      <div className="flex gap-2 max-sm:flex-col">
        <input
          id={id}
          type={type}
          className="mb-input min-w-0 flex-1"
          placeholder={placeholder}
          autoComplete="off"
          maxLength={type === "url" ? 500 : 60}
          required
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <button type="submit" className="mb-btn" disabled={form.busy}>
          {form.busy ? t("One moment...") : action}
        </button>
      </div>
      <div className="mt-3">
        <FormError error={form.error} />
      </div>
    </form>
  );
};

/** Loads a list, and again after every change. */
function useList<T>(load: () => Promise<T[]>) {
  const [items, setItems] = useState<T[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(
    () =>
      load()
        .then((next) => {
          setItems(next);
          setError(null);
        })
        .catch((err: Error) => setError(err.message)),
    [load]
  );
  useEffect(() => void reload(), [reload]);
  return { items, error, setError, reload };
}

const Problem: React.FC<{ error: string | null }> = ({ error }) =>
  error ? (
    <p role="alert" className="mt-3 text-sm text-err">
      {error}
    </p>
  ) : null;

export const ApiKeys: React.FC = () => {
  const { items, error, reload } = useList(studioApi.listApiKeys);
  const [secret, setSecret] = useState<string | null>(null);
  const [removing, setRemoving] = useState<ApiKeyResponse | null>(null);
  return (
    <div>
      <h3 className="text-[17px] font-bold">{t("API keys")}</h3>
      <p className="mt-1 max-w-[56ch] text-[15px] text-ink-secondary">
        {t(
          "A key can do what an editor can: make, change and export episodes. It cannot buy credits, invite people or see your AI keys."
        )}
      </p>
      {items?.length ? (
        <ul className="mt-5">
          {items.map((key) => (
            <li
              key={key.id}
              className="flex items-center justify-between gap-4 border-t border-line py-3"
            >
              <div className="min-w-0">
                <p className="truncate text-[15px] font-semibold">{key.name}</p>
                <p className="text-sm text-ink-secondary">
                  <span className="mb-mono">{key.prefix}…</span>{" "}
                  {key.last_used_at
                    ? t("Last used {lastusedat}", { lastusedat: shortDate(key.last_used_at) })
                    : t("Not used yet")}
                </p>
              </div>
              <button
                type="button"
                className="mb-btn"
                aria-label={t("Delete {name}", { name: key.name })}
                onClick={() => setRemoving(key)}
              >
                {t("Delete")}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <Problem error={error} />
      {secret ? (
        <Secret what={t("the key")} value={secret} onDone={() => setSecret(null)} />
      ) : (
        <OneField
          id="key-name"
          label={t("What will use the key")}
          placeholder={t("Weekly upload script")}
          action={t("Create key")}
          onSubmit={async (name) => {
            setSecret((await studioApi.createApiKey(name)).secret);
            await reload();
          }}
        />
      )}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={() => setRemoving(null)}
        title={t("Delete the key {v}?", { v: removing?.name ?? "" })}
        body={t("Every program that uses it stops working right away.")}
        action={t("Delete key")}
        onConfirm={async () => {
          if (removing) await studioApi.deleteApiKey(removing.id);
          await reload();
        }}
      />
    </div>
  );
};

const OUTCOMES: Record<string, { label: string; tone: string }> = {
  delivered: { label: t("Arrived"), tone: "text-ok" },
  waiting: { label: t("Trying again"), tone: "text-warn" },
  failed: { label: t("Gave up"), tone: "text-err" },
};

export const Webhooks: React.FC = () => {
  const { items, error, setError, reload } = useList(studioApi.listWebhooks);
  const [secret, setSecret] = useState<string | null>(null);
  const [removing, setRemoving] = useState<WebhookEndpoint | null>(null);
  const waiting = items?.some((e) => e.deliveries.some((d) => d.status === "waiting")) ?? false;
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(() => void reload(), REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [reload, waiting]);

  return (
    <div className="mt-12">
      <h3 className="text-[17px] font-bold">{t("Webhooks")}</h3>
      <p className="mt-1 max-w-[56ch] text-[15px] text-ink-secondary">
        {t(
          "Motivebox tells these addresses when a step, an export or a whole episode is finished, or when it failed."
        )}
      </p>
      {items?.map((endpoint) => (
        <section key={endpoint.id} aria-label={endpoint.url} className="mt-5 border-t border-line">
          <div className="flex items-center justify-between gap-3 py-3">
            <p className="mb-mono min-w-0 text-sm break-all">{endpoint.url}</p>
            <Menu
              label={t("More for {url}", { url: endpoint.url })}
              items={[
                {
                  label: t("Send a test"),
                  onSelect: () =>
                    void studioApi
                      .testWebhook(endpoint.id)
                      .then(reload)
                      .catch((err: Error) => setError(err.message)),
                },
                { label: t("Delete"), danger: true, onSelect: () => setRemoving(endpoint) },
              ]}
            />
          </div>
          {endpoint.deliveries.length > 0 ? (
            <ul aria-label={t("Latest messages")} className="pb-2 text-sm">
              {endpoint.deliveries.slice(0, 5).map((delivery) => (
                <li
                  key={delivery.id}
                  className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 py-1.5 sm:grid-cols-[160px_110px_minmax(0,1fr)_auto]"
                >
                  <span className="mb-mono truncate">{delivery.event}</span>
                  <span className={OUTCOMES[delivery.status]?.tone}>
                    {delivery.status === "waiting" && delivery.attempts === 0
                      ? t("On its way")
                      : OUTCOMES[delivery.status]?.label}
                  </span>
                  <span className="truncate text-ink-secondary">{delivery.answer}</span>
                  <span className="text-ink-secondary max-sm:text-right">
                    {shortDate(delivery.created_at)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="pb-3 text-sm text-ink-secondary">{t("Nothing sent yet.")}</p>
          )}
        </section>
      ))}
      <Problem error={error} />
      {secret ? (
        <Secret what={t("the signing secret")} value={secret} onDone={() => setSecret(null)} />
      ) : (
        <OneField
          id="webhook-url"
          label={t("Address to call")}
          type="url"
          placeholder="https://example.com/motivebox"
          action={t("Add address")}
          onSubmit={async (url) => {
            setSecret((await studioApi.createWebhook(url)).secret);
            await reload();
          }}
        />
      )}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={() => setRemoving(null)}
        title={t("Delete this address?")}
        body={t("Motivebox stops calling {v}. Messages that are still waiting are dropped.", {
          v: removing?.url ?? "",
        })}
        action={t("Delete address")}
        onConfirm={async () => {
          if (removing) await studioApi.deleteWebhook(removing.id);
          await reload();
        }}
      />
    </div>
  );
};
