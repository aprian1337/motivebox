import React, { useState } from "react";
import { ApiKeys, Webhooks } from "../components/Developers.js";
import { People } from "../components/People.js";
import { SettingsSection as Section } from "../components/SettingsSection.js";
import { studioApi } from "../lib/api.js";
import type { Studio } from "../lib/useStudio.js";
import { t } from "../lib/i18n.js";

/** The workspace and the people in it. Only in cloud mode. */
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
        {t("Workspace")}
      </h1>
      <Section title={t("Name")}>
        <label className="mb-label" htmlFor="workspace-name">
          {t("Workspace name")}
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
      <Section title={t("People")} note={t("They see every project in this workspace.")}>
        <People studio={studio} canEdit={canEdit} />
      </Section>
      {canEdit ? (
        <Section
          title={t("Developers")}
          note={
            <>
              {t("Make episodes from your own programs. ")}
              <a href="/developers" className="font-semibold text-accent-text hover:underline">
                {t("Read the guide")}
              </a>
            </>
          }
        >
          <ApiKeys />
          <Webhooks />
        </Section>
      ) : null}
    </div>
  );
};
