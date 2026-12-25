import React, { useMemo, useState } from "react";
import { DownloadSimple } from "@phosphor-icons/react";
import type { AssetOrigin, ProductionResponse } from "../../lib/api.js";
import { sourcesOf } from "../../lib/description.js";
import { csvText, downloadText, fileName } from "../../lib/download.js";
import { licenceName, LIBRARIES } from "../../lib/footage.js";
import { Step } from "../Step.js";
import { t, tx } from "../../lib/i18n.js";

const FIRST_ROWS = 8;

const WHAT: Record<string, string> = {
  scene_clip: t("Footage"),
  background: t("Picture"),
  sprite: t("Character"),
  narration: t("Narration"),
  bgm: t("Music"),
};

const FROM: Record<AssetOrigin["origin"], string> = {
  library: t("Free library"),
  own: t("Your own file"),
  ai: t("Made with AI"),
  motivebox: t("Made by Motivebox"),
  unknown: t("Not known"),
};

interface Row {
  key: string;
  origin: AssetOrigin;
  scenes: Set<string>;
}

/** The proof as a table: one line for each file, then one for each source of the facts. */
function proofText(origins: AssetOrigin[], production: ProductionResponse | null): string {
  const files = origins.map((o) => [
    WHAT[o.what] ?? o.what,
    FROM[o.origin],
    o.credit?.author ?? o.name ?? "",
    o.credit?.page_url ?? "",
    o.credit ? licenceName(o.credit) : "",
    o.credit?.licence_url ?? "",
    o.added_at,
    String(o.scene_ids.length || ""),
    o.sha256,
  ]);
  const sources = production
    ? sourcesOf(production).map((s) => [
        t("Source of facts"),
        "Web",
        s.title,
        s.url,
        "",
        "",
        "",
        "",
        "",
      ])
    : [];
  return csvText([
    [
      "What",
      "From",
      "Who",
      "Link",
      "Licence",
      "Terms",
      "Added",
      "Scenes",
      t("SHA-256 of the file"),
    ],
    ...files,
    ...sources,
  ]);
}

/** Where everything on screen came from, to look up and to show when somebody asks. */
export const OriginsSection: React.FC<{
  title: string;
  origins: AssetOrigin[];
  production: ProductionResponse | null;
}> = ({ title, origins, production }) => {
  const [all, setAll] = useState(false);
  const rows = useMemo(() => {
    // One clip can be fetched for several scenes.
    const found = new Map<string, Row>();
    for (const origin of origins) {
      const key = origin.credit?.page_url ?? origin.asset_id;
      const row = found.get(key) ?? { key, origin, scenes: new Set<string>() };
      origin.scene_ids.forEach((id) => row.scenes.add(id));
      found.set(key, row);
    }
    return [...found.values()];
  }, [origins]);
  const shown = all ? rows : rows.slice(0, FIRST_ROWS);

  return (
    <Step
      id="origins"
      title={t("Where it came from")}
      hint={t(
        "Keep this file. If someone claims a clip or YouTube asks for proof, it says what you used, under which licence and since when."
      )}
      action={
        <button
          type="button"
          className="mb-btn mb-btn-lg"
          onClick={() =>
            downloadText(
              fileName(title, "-licences.csv"),
              proofText(origins, production),
              "text/csv"
            )
          }
        >
          <DownloadSimple size={18} aria-hidden="true" />
          {t("Download the proof")}
        </button>
      }
    >
      <ul>
        {shown.map(({ key, origin, scenes }) => (
          <li
            key={key}
            className="flex flex-wrap items-baseline justify-between gap-x-6 border-t border-line py-3.5 text-[15px]"
          >
            <span className="min-w-0">
              <strong className="font-semibold">{WHAT[origin.what] ?? t("File")}</strong>
              <span className="block text-ink-secondary">
                {origin.credit ? (
                  <a
                    href={origin.credit.page_url}
                    target="_blank"
                    rel="noreferrer"
                    className="hover:text-ink hover:underline"
                  >
                    {origin.credit.author}, {LIBRARIES[origin.credit.source].name}
                  </a>
                ) : (
                  <span className="[overflow-wrap:anywhere]">
                    {origin.name && origin.origin !== "ai"
                      ? `${FROM[origin.origin]}, ${origin.name}`
                      : FROM[origin.origin]}
                  </span>
                )}
                {scenes.size > 1 ? t(", in {size} scenes", { size: scenes.size }) : ""}
              </span>
            </span>
            {origin.credit ? (
              <a
                href={origin.credit.licence_url}
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-accent-text hover:underline"
              >
                {licenceName(origin.credit)}
                <span className="sr-only">{t(" licence")}</span>
              </a>
            ) : null}
          </li>
        ))}
      </ul>
      {rows.length > shown.length ? (
        <button type="button" className="mb-text-btn mt-2" onClick={() => setAll(true)}>
          {tx("Show all {rows}", { rows: rows.length })}
        </button>
      ) : null}
    </Step>
  );
};
