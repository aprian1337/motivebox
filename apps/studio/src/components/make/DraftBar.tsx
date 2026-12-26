import React, { useState } from "react";
import { MagicWand } from "@phosphor-icons/react";
import { videoState } from "../../lib/picturePlan.js";
import type { Studio } from "../../lib/useStudio.js";
import { t } from "../../lib/i18n.js";
import { Cost } from "../billing/Cost.js";
import { FinishSummary } from "./MakeSummary.js";

/** Says over the preview that the video is not made yet, with the one step that is left. */
export const DraftBar: React.FC<{
  studio: Studio;
  onOpenPrompt: () => void;
}> = ({ studio, onOpenPrompt }) => {
  const [planning, setPlanning] = useState(false);
  const state = videoState(studio);
  if (studio.readOnly || state === "made" || state === "nothing") return null;
  const film = studio.activeJobs.find((job) => job.stage === "film");
  const whole = studio.prices?.whole_video;
  const price = whole?.options.find((option) => option.level === whole.level)?.price;
  const problem = state === "making" ? null : studio.failureOf("film");
  const [title, line] = {
    draft: [
      t("This is not your video yet"),
      t(
        "You see a sketch: the words on simple layouts. AI still has to film, draw and animate it."
      ),
    ],
    partly: [
      t("Your video is only partly made"),
      t("Some scenes are still words on simple layouts."),
    ],
    sample: [
      t("One scene is ready, do you like the look?"),
      t("The other scenes are still a sketch."),
    ],
    making: [t("Making your video"), t("Finished scenes appear here one by one.")],
  }[state];
  return (
    <section className="make-draft" aria-label={title}>
      <div>
        <h2>{title}</h2>
        {problem ? (
          <p role="alert" className="!text-err">
            {problem}
          </p>
        ) : (
          <p>
            {line}{" "}
            {state === "sample" ? (
              <button
                type="button"
                className="font-semibold text-accent-text hover:underline"
                onClick={onOpenPrompt}
              >
                {t("Ask for another look")}
              </button>
            ) : null}
          </p>
        )}
      </div>
      {state === "making" ? (
        <span className="mb-mono" role="status">
          {film ? `${film.progressPct}%` : t("Working on it...")}
        </span>
      ) : (
        <button
          type="button"
          className="mb-btn mb-btn-primary"
          onClick={() => (state === "sample" ? void studio.makeVideo("video") : setPlanning(true))}
        >
          <MagicWand size={16} aria-hidden="true" />
          {state === "sample"
            ? t("Yes, make the rest")
            : state === "partly"
              ? t("Make the rest")
              : t("Make the video")}
          <Cost price={price} />
        </button>
      )}
      {planning ? <FinishSummary studio={studio} onClose={() => setPlanning(false)} /> : null}
    </section>
  );
};
