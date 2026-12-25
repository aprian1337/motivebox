import React from "react";
import type { Studio } from "../lib/useStudio.js";
import { STAGE_LABELS } from "../lib/stages.js";
import { Cost } from "./billing/Cost.js";
import { t, tx } from "../lib/i18n.js";

/** Makes everything up to planned scenes with one press. An experiment from Labs. */
export const WholeEpisode: React.FC<{ studio: Studio; onStart: () => Promise<void> }> = ({
  studio,
  onStart,
}) => {
  const { wholeRun } = studio;
  const running = wholeRun?.status === "running";
  const step = wholeRun?.stages[0] ?? "";
  const job = studio.activeJobs.find((j) => j.id === wholeRun?.job_id);
  return (
    <section
      aria-label={t("Whole episode")}
      className="mt-10 flex flex-wrap items-center justify-between gap-x-8 gap-y-5 rounded-lg bg-accent-soft p-6"
    >
      <div className="min-w-0 flex-[1_1_300px]">
        <h2 className="font-display text-xl font-extrabold tracking-[-0.03em]">
          {running ? t("Making the whole episode") : t("Make it in one go")}
        </h2>
        <p role="status" className="mt-1 text-[15px] text-ink-secondary">
          {running
            ? t("{v}. {v2} You can close this page.", {
                v: STAGE_LABELS[step]?.running ?? t("Working"),
                v2:
                  wholeRun.stages.length > 1
                    ? t("{v} more to go.", { v: wholeRun.stages.length - 1 })
                    : t("This is the last step."),
              })
            : t(
                "Everything up to the scenes, without stopping. Check the sources and the words afterwards."
              )}
        </p>
        {running ? (
          <div className="mb-meter mt-4">
            <i style={{ width: `${Math.max(4, job?.progressPct ?? 0)}%` }} />
          </div>
        ) : wholeRun?.status === "failed" ? (
          <p role="alert" className="mt-3 text-[15px] text-err">
            {tx("It stopped. {error}", { error: wholeRun.error })}
          </p>
        ) : null}
      </div>
      {running ? (
        <button
          type="button"
          className="mb-btn mb-btn-lg !bg-surface"
          onClick={() => void studio.stopWholeEpisode()}
        >
          {t("Stop")}
        </button>
      ) : (
        <button
          type="button"
          className="mb-btn mb-btn-lg mb-btn-primary"
          disabled={studio.activeJobs.length > 0}
          onClick={() => void onStart()}
        >
          {t("Make the whole episode")}
          <Cost price={studio.prices?.whole_episode} />
        </button>
      )}
    </section>
  );
};
