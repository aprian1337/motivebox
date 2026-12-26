import React from "react";
import { Check } from "@phosphor-icons/react";
import type { JobStage } from "../../lib/api.js";
import { STAGE_LABELS } from "../../lib/stages.js";
import type { Studio } from "../../lib/useStudio.js";
import { t } from "../../lib/i18n.js";

const STEPS: Array<{ stage: JobStage; name: string }> = [
  { stage: "research", name: t("Look up the facts") },
  { stage: "script", name: t("Write the script") },
  { stage: "voice", name: t("Record the voice") },
  { stage: "scene_plan", name: t("Plan the scenes") },
  { stage: "film", name: t("Film, draw and edit") },
];

/** The way from a prompt to a video, with where the AI is now. */
export const MakeSteps: React.FC<{ studio: Studio }> = ({ studio }) => {
  const { wholeRun, production } = studio;
  if (wholeRun?.status !== "running") return null;
  const [now] = wholeRun.stages;
  const job = studio.activeJobs.find((one) => one.id === wholeRun.job_id);
  const made: Partial<Record<JobStage, boolean>> = {
    research: Boolean(production?.research),
    script: Boolean(production?.script_text),
    voice: Boolean(production?.narration),
    scene_plan: Boolean(production?.scene_document),
  };
  const steps = STEPS.filter(({ stage }) => wholeRun.stages.includes(stage) || made[stage]);
  return (
    <section className="make-steps" aria-label={t("What AI is doing")}>
      <ol>
        {steps.map(({ stage, name }) => {
          const state = stage === now ? "now" : wholeRun.stages.includes(stage) ? "later" : "done";
          return (
            <li key={stage} data-state={state} aria-current={state === "now" ? "step" : undefined}>
              <span aria-hidden="true">
                {state === "done" ? <Check size={14} weight="bold" /> : null}
                {state === "now" ? <i className="mb-waiting" /> : null}
              </span>
              <span role={state === "now" ? "status" : undefined}>
                {state === "now" ? (STAGE_LABELS[stage]?.running ?? name) : name}
              </span>
              {state === "now" && job ? <span className="mb-mono">{job.progressPct}%</span> : null}
            </li>
          );
        })}
      </ol>
      <p>
        {t("You can close this page, it goes on without you.")}
        <button type="button" className="mb-text-btn" onClick={() => void studio.stopRun()}>
          {t("Stop")}
        </button>
      </p>
    </section>
  );
};
