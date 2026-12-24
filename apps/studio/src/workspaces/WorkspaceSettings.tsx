import React, { useState } from "react";
import { ConfirmDialog } from "@motivebox/ui";
import { FormError, PasswordField } from "../components/AccountLayout.js";
import { shortDate } from "../components/PublishForm.js";
import { ApiKeys, Webhooks } from "../components/Developers.js";
import { People } from "../components/People.js";
import { studioApi, type KeyProvider } from "../lib/api.js";
import type { Studio } from "../lib/useStudio.js";
import { useSubmit } from "../lib/useSubmit.js";

const PROVIDERS: Array<{
  id: KeyProvider;
  name: string;
  use: string;
  href: string;
}> = [
  {
    id: "openrouter",
    name: "OpenRouter",
    use: "Research, scripts, scenes, drawings and voices.",
    href: "https://openrouter.ai/settings/keys",
  },
  {
    id: "elevenlabs",
    name: "ElevenLabs",
    use: "Optional. Speaks when the OpenRouter voice is unavailable.",
    href: "https://elevenlabs.io/app/settings/api-keys",
  },
];

const KeyRow: React.FC<{
  studio: Studio;
  provider: (typeof PROVIDERS)[number];
  canEdit: boolean;
}> = ({ studio, provider, canEdit }) => {
  const saved = studio.providerKeys.find((k) => k.provider === provider.id);
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [key, setKey] = useState("");
  const others = studio.providerKeys.filter((k) => k.provider !== provider.id);
  const form = useSubmit(
    async () => {
      const next = await studioApi.saveProviderKey(provider.id, key);
      studio.setProviderKeys([...others, next]);
      await studio.reloadBilling();
    },
    () => {
      setKey("");
      setEditing(false);
    }
  );

  return (
    <li className="border-t border-line py-6 first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 max-w-[46ch]">
          <h3 className="text-[17px] font-bold">{provider.name}</h3>
          <p className="mt-1 text-[15px] text-ink-secondary">{provider.use}</p>
          {saved ? (
            <p className="mt-2 text-sm">
              <span className="mb-mono">••••{saved.last_four}</span>
              <span className={saved.status === "active" ? "text-ok" : "text-warn"}>
                {saved.status === "active" ? "  Working" : "  Paused"}
              </span>
              <span className="text-ink-secondary">, saved {shortDate(saved.updated_at)}</span>
            </p>
          ) : null}
        </div>
        {canEdit && !editing ? (
          <div className="flex gap-2">
            {saved ? (
              <button type="button" className="mb-btn" onClick={() => setRemoving(true)}>
                Remove
              </button>
            ) : null}
            <button
              type="button"
              className={saved || provider.id !== "openrouter" ? "mb-btn" : "mb-btn mb-btn-primary"}
              onClick={() => setEditing(true)}
            >
              {saved ? "Replace" : "Add key"}
            </button>
          </div>
        ) : null}
      </div>
      {editing ? (
        <form className="mt-5 max-w-[520px]" onSubmit={form.onSubmit}>
          <label className="mb-label" htmlFor={`key-${provider.id}`}>
            {provider.name} API key
            <a
              href={provider.href}
              target="_blank"
              rel="noreferrer"
              className="font-semibold text-accent-text hover:underline"
            >
              Create one
            </a>
          </label>
          <input
            id={`key-${provider.id}`}
            type="password"
            className="mb-input mb-mono"
            autoComplete="off"
            spellCheck={false}
            autoFocus
            required
            value={key}
            onChange={(e) => setKey(e.target.value)}
          />
          <p className="mt-2 mb-4 text-sm text-ink-secondary">
            We check it with {provider.name}, encrypt it, and never show it again.
          </p>
          <FormError error={form.error} />
          <div className="flex gap-2">
            <button type="submit" className="mb-btn mb-btn-primary" disabled={form.busy}>
              {form.busy ? "Checking..." : "Save key"}
            </button>
            <button type="button" className="mb-btn" onClick={() => setEditing(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : null}
      <ConfirmDialog
        open={removing}
        onOpenChange={setRemoving}
        title={`Remove the ${provider.name} key?`}
        body={
          provider.id === "openrouter"
            ? "Motivebox deletes it. New episodes, voices and drawings stop until you add another one."
            : "Motivebox deletes it. Voices through OpenRouter keep working."
        }
        action="Remove key"
        onConfirm={async () => {
          await studioApi.deleteProviderKey(provider.id);
          studio.setProviderKeys(others);
          await studio.reloadBilling();
        }}
      />
    </li>
  );
};

const PasswordForm: React.FC = () => {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [done, setDone] = useState(false);
  const form = useSubmit(
    () => {
      setDone(false);
      return studioApi.changePassword(current, next);
    },
    () => {
      setCurrent("");
      setNext("");
      setDone(true);
    }
  );
  return (
    <form className="max-w-[400px]" onSubmit={form.onSubmit}>
      <PasswordField
        id="current-password"
        label="Current password"
        autoComplete="current-password"
        value={current}
        onChange={setCurrent}
      />
      <PasswordField
        id="next-password"
        label="New password"
        hint="At least 10 characters"
        autoComplete="new-password"
        value={next}
        onChange={setNext}
      />
      <FormError error={form.error} />
      <div className="flex items-center gap-4">
        <button type="submit" className="mb-btn" disabled={form.busy || !current || !next}>
          {form.busy ? "Changing..." : "Change password"}
        </button>
        <p role="status" className="text-sm text-ok">
          {done ? "Changed. Other devices are signed out." : null}
        </p>
      </div>
    </form>
  );
};

const Section: React.FC<{
  title: string;
  note?: React.ReactNode;
  children: React.ReactNode;
}> = ({ title, note, children }) => (
  <section className="grid gap-x-16 gap-y-6 border-t border-line py-10 lg:grid-cols-[280px_minmax(0,1fr)]">
    <div>
      <h2 className="font-display text-2xl font-extrabold tracking-[-0.03em]">{title}</h2>
      {note ? <p className="mt-2 text-[15px] text-ink-secondary">{note}</p> : null}
    </div>
    <div className="min-w-0">{children}</div>
  </section>
);

/** The workspace and the signed-in person. Only in cloud mode. */
export const WorkspaceSettings: React.FC<{
  studio: Studio;
  onOpenBilling: () => void;
}> = ({ studio, onOpenBilling }) => {
  const { account, billing } = studio;
  const workspace = account?.workspace;
  const [name, setName] = useState(workspace?.name ?? "");
  const [error, setError] = useState<string | null>(null);
  if (!account?.user || !workspace) return null;
  const canEdit = account.role === "owner" || account.role === "admin";

  const rename = async () => {
    const next = name.trim();
    if (!next || next === workspace.name) return setName(workspace.name);
    setError(null);
    try {
      studio.setAccount({
        ...account,
        workspace: await studioApi.renameWorkspace(next),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div>
      <h1 className="mb-10 font-display text-[40px] leading-none font-extrabold tracking-[-0.04em]">
        Workspace
      </h1>
      {workspace.ai_access === "byok" || billing?.pass?.state === "active" ? (
        <Section
          title="AI keys"
          note={
            workspace.ai_access === "byok"
              ? "Providers bill you directly. Motivebox adds nothing on top."
              : "Optional. With a key the provider bills you, and those steps cost no credits."
          }
        >
          <ul>
            {PROVIDERS.map((provider) => (
              <KeyRow key={provider.id} studio={studio} provider={provider} canEdit={canEdit} />
            ))}
          </ul>
          {canEdit ? null : (
            <p className="text-sm text-ink-secondary">Only an owner or admin can change keys.</p>
          )}
        </Section>
      ) : billing?.pays_with_credits ? (
        <Section title="AI access">
          <p className="max-w-[52ch] text-[17px] leading-relaxed">
            Motivebox runs the AI and each step takes credits. A Studio Pass lets you use your own
            keys instead.
          </p>
          <button type="button" className="mb-btn mt-5" onClick={onOpenBilling}>
            Compare passes
          </button>
        </Section>
      ) : (
        <Section title="AI access">
          <p className="max-w-[52ch] text-[17px] leading-relaxed">
            This workspace runs on Motivebox's own AI accounts, so there is no key to set up.
          </p>
        </Section>
      )}
      <Section title="Name">
        <label className="mb-label" htmlFor="workspace-name">
          Workspace name
        </label>
        <input
          id="workspace-name"
          className="mb-input max-w-[400px]"
          maxLength={80}
          disabled={!canEdit}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
          onBlur={() => void rename()}
        />
        {error ? (
          <p role="alert" className="mt-3 text-sm text-err">
            {error}
          </p>
        ) : null}
      </Section>
      <Section title="People" note="They see every project in this workspace.">
        <People studio={studio} canEdit={canEdit} />
      </Section>
      {canEdit ? (
        <Section
          title="Developers"
          note={
            <>
              Make episodes from your own programs.{" "}
              <a href="/developers" className="font-semibold text-accent-text hover:underline">
                Read the guide
              </a>
            </>
          }
        >
          <ApiKeys />
          <Webhooks />
        </Section>
      ) : null}
      <Section title="Your account" note={account.user.email}>
        <PasswordForm />
        <button type="button" className="mb-btn mt-10" onClick={() => void studio.signOut()}>
          Sign out
        </button>
      </Section>
    </div>
  );
};
