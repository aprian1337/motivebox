import React, { useRef, useState } from "react";
import { ArrowRight } from "@phosphor-icons/react";
import { STARTERS, aspectIn, lengthIn } from "../../lib/prompts.js";
import { useIdeas } from "../../lib/useIdeas.js";
import type { Studio } from "../../lib/useStudio.js";
import { t } from "../../lib/i18n.js";
import { MakeSummary } from "./MakeSummary.js";
import { Raka } from "../Raka.js";
import { identityStyle } from "../../lib/episodeDefaults.js";

const MAX_CHARS = 4000;
const MAX_CHIPS = 4;

/** The quickest way to a video: say what it is about, look over the plan, done. */
export const PromptBox: React.FC<{
  studio: Studio;
  /** The first video of a channel gets a large panel with the host. */
  first?: boolean;
  onFindTopic: () => void;
  onStepByStep: () => void;
}> = ({ studio, first = false, onFindTopic, onStepByStep }) => {
  const [prompt, setPrompt] = useState("");
  const [planning, setPlanning] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const { board } = useIdeas(studio);
  const open = (board?.ideas ?? []).filter(({ status }) => status === "open" || status === "kept");
  const chips = open.length
    ? open.slice(0, MAX_CHIPS).map(({ id, idea }) => ({
        id,
        name: idea.title,
        prompt: `${idea.question} ${idea.angle}`.trim(),
      }))
    : STARTERS.slice(0, first ? undefined : MAX_CHIPS).map((starter) => ({
        id: starter.name,
        ...starter,
      }));

  const usual = studio.project?.default_aspect_ratio === "16:9" ? "16:9" : "9:16";
  const next = () => {
    if (prompt.trim() && !studio.readOnly) setPlanning(true);
  };

  return (
    <section aria-labelledby="prompt-box" className="make-box" data-first={first || undefined}>
      <div>
        <h2 id="prompt-box">
          {first
            ? t("What should your first video be about?")
            : t("What should the next video be about?")}
        </h2>
        {first ? (
          <p className="make-box-hint">
            {t(
              "Write it the way you would tell a person. AI finds the facts, writes, records, draws and edits the whole video."
            )}
          </p>
        ) : null}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            next();
          }}
        >
          <textarea
            ref={field}
            aria-labelledby="prompt-box"
            value={prompt}
            maxLength={MAX_CHARS}
            rows={first ? 3 : 1}
            placeholder={t(
              "A 60 second video on why cats always land on their feet, with a bit of humor"
            )}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
              e.preventDefault();
              next();
            }}
          />
          <div className="make-box-foot">
            <span>{t("You see the model, the look and the price first.")}</span>
            <button
              type="submit"
              className="mb-btn mb-btn-primary mb-btn-lg"
              disabled={!prompt.trim() || studio.readOnly}
            >
              {t("Continue")}
              <ArrowRight size={16} weight="bold" aria-hidden="true" />
            </button>
          </div>
        </form>
        <div className="make-box-ideas">
          <p className={first ? undefined : "sr-only"}>
            {open.length ? t("From your ideas") : t("Or start from one of these")}
          </p>
          <div>
            {chips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                className="make-chip"
                onClick={() => {
                  setPrompt(chip.prompt);
                  field.current?.focus();
                }}
              >
                {chip.name}
              </button>
            ))}
          </div>
        </div>
        <p className="make-box-other">
          <button type="button" className="mb-text-btn" onClick={onFindTopic}>
            {t("Find topics for my channel")}
          </button>
          <button
            type="button"
            className="mb-text-btn"
            disabled={studio.readOnly}
            onClick={onStepByStep}
          >
            {t("Make it step by step instead")}
          </button>
        </p>
      </div>
      {first ? (
        <div className="make-box-host">
          <Raka expression="curious" />
        </div>
      ) : null}
      {planning ? (
        <MakeSummary
          studio={studio}
          idea={prompt.trim()}
          look={identityStyle(studio.identity)}
          seconds={lengthIn(prompt) ?? 60}
          aspect={aspectIn(prompt) ?? usual}
          onClose={() => setPlanning(false)}
        />
      ) : null}
    </section>
  );
};
