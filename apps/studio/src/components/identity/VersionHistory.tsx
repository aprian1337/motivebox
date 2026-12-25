import React, { useEffect, useState } from "react";
import type { StyleTokens } from "@motivebox/contracts";
import { Modal } from "@motivebox/ui";
import { studioApi, type IdentityVersionResponse } from "../../lib/api.js";
import type { Studio } from "../../lib/useStudio.js";
import { dateLocale, numberLocale, t } from "../../lib/i18n.js";

const PARTS: Array<{ key: keyof IdentityVersionResponse; label: string }> = [
  { key: "style_bible_json", label: "look" },
  { key: "voice_bible_json", label: "voice" },
  { key: "storytelling_bible_json", label: t("tone, scenes or captions") },
  { key: "content_rules_json", label: t("script rules") },
  { key: "locks_json", label: "lock" },
];

/** A field nobody filled in is the same as one that is not there. */
const contents = (value: unknown) =>
  JSON.stringify(
    Object.entries((value ?? {}) as Record<string, unknown>)
      .filter(([, v]) => v !== null && v !== "" && v !== false)
      .sort(([a], [b]) => a.localeCompare(b))
  );

/** What a version changed compared with the one before it. */
function changesSince(
  version: IdentityVersionResponse,
  previous: IdentityVersionResponse | undefined
): string {
  if (!previous) return t("The first version");
  const changed = PARTS.filter(({ key }) => contents(version[key]) !== contents(previous[key])).map(
    ({ label }) => label
  );
  if (changed.length === 0) return t("No changes");
  return t("Changed {changed}", {
    changed: new Intl.ListFormat(numberLocale(), { type: "conjunction" }).format(changed),
  });
}

/** Every saved identity. Using an old one again adds it on top, so nothing is ever lost. */
export const VersionHistory: React.FC<{
  studio: Studio;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}> = ({ studio, open, onOpenChange }) => {
  const [versions, setVersions] = useState<IdentityVersionResponse[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const projectId = studio.project?.id;

  useEffect(() => {
    if (!open || !projectId) return;
    let active = true;
    setVersions(null);
    setError(null);
    studioApi
      .listIdentities(projectId)
      .then((list) => active && setVersions(list))
      .catch((err: unknown) => active && setError(String(err)));
    return () => {
      active = false;
    };
  }, [open, projectId]);

  const restore = async (version: IdentityVersionResponse) => {
    setBusy(version.id);
    setError(null);
    try {
      await studio.restoreIdentity(version);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal open={open} onOpenChange={onOpenChange} title={t("Versions")}>
      {error ? (
        <p role="alert" className="mb-4 text-sm text-err">
          {error}
        </p>
      ) : null}
      {versions ? (
        <ol className="-mt-3 divide-y divide-line">
          {versions.map((version, i) => {
            const style = version.style_bible_json as StyleTokens;
            return (
              <li key={version.id} className="flex items-center gap-4 py-3">
                <span
                  aria-hidden="true"
                  className="grid size-12 shrink-0 place-items-center rounded-md font-display text-lg font-extrabold"
                  style={{ background: style.surface_color, color: style.brand_accent }}
                >
                  {version.version_num}
                </span>
                <span className="min-w-0 flex-1 text-sm">
                  <span className="block font-semibold">
                    {new Date(version.created_at).toLocaleString(dateLocale(), {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                  </span>
                  <span className="text-ink-secondary">
                    {changesSince(version, versions[i + 1])}
                  </span>
                </span>
                {i === 0 ? (
                  <span className="text-sm text-ink-secondary">{t("In use")}</span>
                ) : (
                  <button
                    type="button"
                    className="mb-btn"
                    aria-label={t("Use version {versionnum} again", {
                      versionnum: version.version_num,
                    })}
                    disabled={busy !== null}
                    onClick={() => void restore(version)}
                  >
                    {t("Use again")}
                  </button>
                )}
              </li>
            );
          })}
        </ol>
      ) : error ? null : (
        <p role="status" className="text-sm text-ink-secondary">
          {t("Loading versions...")}
        </p>
      )}
    </Modal>
  );
};
