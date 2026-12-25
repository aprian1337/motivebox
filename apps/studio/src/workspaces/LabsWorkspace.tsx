import React, { useState } from "react";
import { Raka } from "../components/Raka.js";
import type { Experiment } from "../lib/api.js";
import type { Studio } from "../lib/useStudio.js";
import { t } from "../lib/i18n.js";

const EXPERIMENTS: Array<{ id: Experiment; name: string; what: string; know: string }> = [
  {
    id: "hands_off",
    name: t("Whole episode in one go"),
    what: t(
      "Adds a button to the Write page. It finds sources, writes the script, records it and plans the scenes, one after the other."
    ),
    know: t(
      "Every step costs what it costs on its own, and nobody checks the script before it is recorded."
    ),
  },
];

/** Tools that work but may still change, each with its own switch. */
export const LabsWorkspace: React.FC<{ studio: Studio }> = ({ studio }) => {
  const [error, setError] = useState<string | null>(null);
  const role = studio.account?.role;
  const canEdit = !studio.demo && (!studio.account || role === "owner" || role === "admin");
  return (
    <div>
      <div className="grid overflow-hidden rounded-xl bg-[#b593ff] text-night md:grid-cols-[minmax(0,1fr)_300px]">
        <div className="p-7 md:p-12">
          <h1 className="font-display text-[clamp(2.25rem,4.4vw,3.75rem)] leading-none font-extrabold tracking-[-0.04em]">
            {t("Labs")}
          </h1>
          <p className="mt-5 max-w-[40ch] text-lg leading-snug">
            {t("Tools that work, and may still change or go away. Turn on what you want to try.")}
          </p>
        </div>
        <div className="relative min-h-[220px]">
          <div className="absolute inset-0">
            <Raka expression="curious" />
          </div>
        </div>
      </div>
      <ul className="mt-10">
        {EXPERIMENTS.map(({ id, name, what, know }) => {
          const on = studio.labs.includes(id);
          return (
            <li key={id} className="flex items-start justify-between gap-6 py-2">
              <div className="max-w-[62ch]">
                <h2
                  id={`lab-${id}`}
                  className="font-display text-2xl font-extrabold tracking-[-0.03em]"
                >
                  {name}
                </h2>
                <p className="mt-2 text-[17px] leading-relaxed">{what}</p>
                <p className="mt-2 text-[15px] text-ink-secondary">{know}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={on}
                aria-labelledby={`lab-${id}`}
                className="mb-switch"
                disabled={!canEdit}
                onClick={() => {
                  setError(null);
                  studio.setLab(id, !on).catch((err: Error) => setError(err.message));
                }}
              />
            </li>
          );
        })}
      </ul>
      {error ? (
        <p role="alert" className="mt-4 text-[15px] text-err">
          {error}
        </p>
      ) : null}
      {canEdit || studio.demo ? null : (
        <p className="mt-6 text-sm text-ink-secondary">
          {t("Only an owner or admin can turn these on or off.")}
        </p>
      )}
    </div>
  );
};
