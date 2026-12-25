import React, { useState } from "react";
import { FormError, PasswordField } from "../components/AccountLayout.js";
import { ApiKeys, Webhooks } from "../components/Developers.js";
import { People } from "../components/People.js";
import { studioApi } from "../lib/api.js";
import type { Studio } from "../lib/useStudio.js";
import { useSubmit } from "../lib/useSubmit.js";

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
export const WorkspaceSettings: React.FC<{ studio: Studio }> = ({ studio }) => {
  const { account } = studio;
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
