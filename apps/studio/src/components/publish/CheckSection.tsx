import React from "react";
import { Check, Eye, Lightbulb, Warning } from "@phosphor-icons/react";
import type { Finding, Readiness } from "../../lib/api.js";
import { clockText } from "../../lib/chapters.js";
import { adviceFor, areasOf, summaryOf, type Fix } from "../../lib/readiness.js";
import type { Studio } from "../../lib/useStudio.js";
import type { EditorStart } from "../../workspaces/EditorWorkspace.js";
import { SceneThumb } from "../editor/SceneThumb.js";
import { Step } from "../Step.js";
import { t, tx } from "../../lib/i18n.js";

const LEVELS = {
  fix: { label: t("Change this"), icon: Warning },
  look: { label: t("Have a look"), icon: Eye },
  tip: { label: t("Tip"), icon: Lightbulb },
} as const;
const MAX_STILLS = 5;
const PANELS: Partial<Record<Fix, EditorStart["panel"]>> = { draw: "draw", footage: "footage" };

interface CheckSectionProps {
  studio: Studio;
  readiness: Readiness;
  onJudge: (key: string, accepted: boolean) => void;
  onOpenScene: (sceneId: string, panel: EditorStart["panel"]) => void;
  onOpenWriting: (part: string) => void;
}

/** The scenes a finding is about, each of them a way into the editor. */
const Where: React.FC<{
  studio: Studio;
  sceneIds: string[];
  onOpen: (sceneId: string) => void;
}> = ({ studio, sceneIds, onOpen }) => {
  const { document } = studio.history;
  const scenes = document.scenes.filter((s) => sceneIds.includes(s.scene_id));
  const upright = document.canvas.height > document.canvas.width;
  if (scenes.length === 0) return null;
  return (
    <ul className="mt-4 flex flex-wrap items-end gap-2">
      {scenes.slice(0, MAX_STILLS).map((scene) => (
        <li key={scene.scene_id}>
          <button
            type="button"
            className={`mb-where ${upright ? "w-14" : "w-28"}`}
            aria-label={t("Open the scene at {startms}", { startms: clockText(scene.start_ms) })}
            onClick={() => onOpen(scene.scene_id)}
          >
            <SceneThumb document={document} scene={scene} assetUrls={studio.assetUrls} />
            <span className="mb-mono text-[13px] text-ink-secondary">
              {clockText(scene.start_ms)}
            </span>
          </button>
        </li>
      ))}
      {scenes.length > MAX_STILLS ? (
        <li className="pb-6 pl-1 text-sm text-ink-secondary">
          {tx("and {v} more", { v: scenes.length - MAX_STILLS })}
        </li>
      ) : null}
    </ul>
  );
};

const FindingCard: React.FC<Omit<CheckSectionProps, "readiness"> & { finding: Finding }> = ({
  studio,
  finding,
  onJudge,
  onOpenScene,
  onOpenWriting,
}) => {
  const advice = adviceFor(finding);
  const { label, icon: Icon } = LEVELS[finding.level];
  if (finding.accepted) {
    return (
      <li className="flex flex-wrap items-center gap-x-4 text-[15px] text-ink-secondary">
        <span className="min-w-0">
          {tx("You said this is fine: {title}", { title: advice.title })}
        </span>
        <button
          type="button"
          className="mb-text-btn"
          disabled={studio.readOnly}
          onClick={() => onJudge(finding.key, false)}
        >
          {t("Undo")}
        </button>
      </li>
    );
  }
  const panel = (advice.fix && PANELS[advice.fix]) ?? "script";
  const scenes = studio.history.document.scenes;
  const go = () => {
    if (advice.fix === "script" || advice.fix === "research") {
      onOpenWriting(advice.fix === "script" ? "script" : "brief");
    } else {
      // Without a scene of its own the advice fits anywhere, so it starts in the middle.
      const target = finding.scene_ids[0] ?? scenes[Math.floor(scenes.length / 2)].scene_id;
      onOpenScene(target, panel);
    }
  };
  const other = finding.other;
  return (
    <li className="rounded-md bg-muted p-5">
      <p
        className={`mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold ${
          finding.level === "fix" ? "text-warn" : "text-ink-secondary"
        }`}
      >
        <Icon size={16} weight="bold" aria-hidden="true" />
        {label}
      </p>
      <h4 className="text-[17px] leading-snug font-bold [overflow-wrap:anywhere]">
        {advice.title}
      </h4>
      <p className="mt-1 max-w-[62ch] text-[15px] text-ink-secondary">{advice.why}</p>
      <Where
        studio={studio}
        sceneIds={finding.scene_ids}
        onOpen={(sceneId) => onOpenScene(sceneId, panel)}
      />
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {advice.action ? (
          <button type="button" className="mb-btn !bg-surface" onClick={go}>
            {advice.action}
          </button>
        ) : null}
        {other ? (
          <button
            type="button"
            className="mb-btn !bg-surface"
            onClick={() => void studio.openVideo(other.id)}
          >
            {t("Open the other episode")}
          </button>
        ) : null}
        <button
          type="button"
          className="mb-btn !bg-transparent"
          disabled={studio.readOnly}
          onClick={() => onJudge(finding.key, true)}
        >
          {t("This is fine")}
        </button>
      </div>
    </li>
  );
};

/** What YouTube's rules for earning channels would stumble over, and the way to put it right. */
export const CheckSection: React.FC<CheckSectionProps> = ({ readiness, ...props }) => {
  const { disclosure } = readiness;
  return (
    <Step
      id="check"
      title={summaryOf(readiness)}
      hint={t(
        "Checked against what YouTube says about channels that earn from ads. YouTube decides who gets in, so this is no promise."
      )}
    >
      <div>
        {areasOf(readiness).map(({ name, clear, findings }) => {
          const fine = findings.every((f) => f.accepted);
          return (
            <section key={name} aria-label={name} className="border-t border-line py-5">
              <div className="flex items-start gap-3">
                <span
                  className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-full ${
                    fine ? "bg-ink text-canvas" : "border-2 border-line-strong"
                  }`}
                >
                  {fine ? <Check size={13} weight="bold" aria-label={t("Fine")} /> : null}
                </span>
                <div>
                  <h3 className="text-[17px] font-bold">{name}</h3>
                  {findings.length === 0 ? (
                    <p className="text-[15px] text-ink-secondary">{clear}</p>
                  ) : null}
                </div>
              </div>
              {findings.length > 0 ? (
                <ul className="mt-3 grid gap-3 sm:pl-9">
                  {findings.map((finding) => (
                    <FindingCard key={finding.key} finding={finding} {...props} />
                  ))}
                </ul>
              ) : null}
            </section>
          );
        })}
        {readiness.has_scenes ? (
          <section aria-label={t("AI question")} className="border-t border-line pt-5">
            <h3 className="text-[17px] font-bold">
              {tx("When YouTube asks about AI, answer {v}", {
                v: disclosure.needed ? t("yes") : t("no"),
              })}
            </h3>
            <p className="max-w-[62ch] text-[15px] text-ink-secondary">
              {disclosure.needed
                ? t(
                    "AI made moving pictures here that could pass for real. Saying so costs you nothing, leaving it out can cost the channel."
                  )
                : t(
                    "The question is about realistic pictures made with AI. Drawings, animation and real footage are not that. An AI voice alone is not either."
                  )}
            </p>
            {disclosure.needed ? (
              <Where
                studio={props.studio}
                sceneIds={disclosure.scene_ids}
                onOpen={(sceneId) => props.onOpenScene(sceneId, "script")}
              />
            ) : null}
          </section>
        ) : null}
      </div>
    </Step>
  );
};
