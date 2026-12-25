import React, { useState } from "react";
import { LanguageOptions } from "../LanguageOptions.js";
import type { Language } from "../../lib/languages.js";
import { ConfirmDialog } from "@motivebox/ui";
import type { Studio } from "../../lib/useStudio.js";
import { AspectField } from "../StudioDialogs.js";
import { t } from "../../lib/i18n.js";

/** Name, language and format of the project. Each change is saved when it is made. */
export const ProjectSettings: React.FC<{ studio: Studio }> = ({ studio }) => {
  const project = studio.project!;
  const [name, setName] = useState(project.name);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const count = studio.videos.length;

  const save = async (body: Parameters<Studio["updateProject"]>[0]) => {
    setError(null);
    try {
      await studio.updateProject(body);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="max-w-[520px]">
      <div className="mb-field">
        <label className="mb-label" htmlFor="project-rename">
          {t("Channel name")}
        </label>
        <input
          id="project-rename"
          className="mb-input"
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
          onBlur={() => {
            const next = name.trim();
            if (!next) setName(project.name);
            else if (next !== project.name) void save({ name: next });
          }}
        />
      </div>
      <div className="mb-field">
        <label className="mb-label" htmlFor="project-speech">
          {t("Spoken language")}
        </label>
        <select
          id="project-speech"
          className="mb-select"
          value={project.language}
          onChange={(e) => void save({ language: e.target.value as Language })}
        >
          <LanguageOptions />
        </select>
      </div>
      <AspectField
        value={project.default_aspect_ratio === "16:9" ? "16:9" : "9:16"}
        onChange={(default_aspect_ratio) => void save({ default_aspect_ratio })}
      />
      {error ? (
        <p role="alert" className="mb-4 text-sm text-err">
          {error}
        </p>
      ) : null}
      {studio.billing && !studio.readOnly ? (
        <div className="mt-2 mb-6 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
          <p className="max-w-[34ch] text-sm text-ink-secondary">
            {t("Archive it to make room for another project. You can bring it back.")}
          </p>
          <button
            type="button"
            className="mb-btn"
            onClick={() =>
              void studio
                .archiveProject(project.id, true)
                .catch((err: Error) => setError(err.message))
            }
          >
            {t("Archive project")}
          </button>
        </div>
      ) : null}
      <button
        type="button"
        className="mt-2 min-h-10 text-sm font-semibold text-err hover:underline"
        onClick={() => setDeleting(true)}
      >
        {t("Delete this project")}
      </button>
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={t("Delete {name}?", { name: project.name })}
        body={t("This also deletes {v}, exports and drawings. It cannot be undone.", {
          v: count === 1 ? t("its episode") : t("its {count} episodes", { count }),
        })}
        action={t("Delete project")}
        onConfirm={studio.deleteProject}
      />
    </div>
  );
};
