import React from "react";
import { PencilSimpleLine, Selection, VideoCamera } from "@phosphor-icons/react";
import type { SceneSpec } from "@motivebox/contracts";
import type { Price } from "../../lib/api.js";
import type { PicturePlan } from "../../lib/picturePlan.js";
import { Cost } from "../billing/Cost.js";
import { t } from "../../lib/i18n.js";

const Row: React.FC<{
  icon: React.ElementType;
  name: string;
  scenes: SceneSpec[];
  numberOf: (scene: SceneSpec) => number;
  onSelect: (scene: SceneSpec) => void;
}> = ({ icon: Icon, name, scenes, numberOf, onSelect }) =>
  scenes.length === 0 ? null : (
    <li>
      <Icon size={20} aria-hidden="true" />
      <div>
        <p>{name}</p>
        <div className="mb-plan-scenes">
          {scenes.map((scene) => (
            <button
              key={scene.scene_id}
              type="button"
              title={scene.visual_prompt}
              aria-label={t("Scene {number}", { number: numberOf(scene) })}
              onClick={() => onSelect(scene)}
            >
              {numberOf(scene)}
            </button>
          ))}
        </div>
      </div>
    </li>
  );

/** What the AI is going to make of each scene, and the cheap way without it. */
export const PicturePlanCard: React.FC<{
  plan: PicturePlan;
  footagePrice?: Price;
  /** How far it is, in percent, or null when it is not being made. */
  progress: number | null;
  problem: string | null;
  numberOf: (scene: SceneSpec) => number;
  onSelect: (scene: SceneSpec) => void;
  /** The cheap way: clips from the free libraries in the layouts, and nothing drawn. */
  onFootage: () => void;
}> = ({ plan, footagePrice, progress, problem, numberOf, onSelect, onFootage }) => {
  const rows = { numberOf, onSelect };
  return (
    <section className="mb-plan" aria-labelledby="picture-plan">
      <h3 id="picture-plan">{t("What AI will make")}</h3>
      <ul>
        <Row icon={VideoCamera} name={t("Real footage")} scenes={plan.camera} {...rows} />
        <Row
          icon={Selection}
          name={t("Footage with drawings on it")}
          scenes={plan.mixed}
          {...rows}
        />
        <Row
          icon={PencilSimpleLine}
          name={t("Drawn for the scene")}
          scenes={plan.drawing}
          {...rows}
        />
      </ul>
      {progress === null ? (
        <button type="button" className="mb-btn mb-btn-ghost w-full" onClick={onFootage}>
          {t("Only find camera footage")}
          <Cost price={footagePrice ?? null} />
        </button>
      ) : (
        <progress className="mb-progress" max={100} value={progress} aria-label={t("Progress")} />
      )}
      {problem && progress === null ? (
        <p role="alert" className="!text-err">
          {problem}
        </p>
      ) : null}
      <p>
        {progress === null
          ? t("The cheap way puts clips into these layouts and draws nothing.")
          : t("Scenes come in one by one, and each is checked and corrected first.")}
      </p>
    </section>
  );
};
