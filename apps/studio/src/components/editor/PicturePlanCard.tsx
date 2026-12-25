import React from "react";
import { MagicWand, PencilSimpleLine, SquaresFour, VideoCamera } from "@phosphor-icons/react";
import type { SceneSpec } from "@motivebox/contracts";
import { formatCredits, type Price } from "../../lib/api.js";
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

/** The planned mix of footage and drawings, made with one button. */
export const PicturePlanCard: React.FC<{
  plan: PicturePlan;
  prices: { footage?: Price; custom_scene?: Price; scene_visual?: Price } | null;
  /** Something of it is being made, with how many jobs are left. */
  running: number;
  numberOf: (scene: SceneSpec) => number;
  onSelect: (scene: SceneSpec) => void;
  onMake: () => void;
}> = ({ plan, prices, running, numberOf, onSelect, onMake }) => {
  const { camera, drawing, layout } = plan;
  const total =
    (camera.length > 0 ? (prices?.footage?.credits ?? 0) : 0) +
    drawing.length * (prices?.custom_scene?.credits ?? 0) +
    layout.length * (prices?.scene_visual?.credits ?? 0);
  const rows = { numberOf, onSelect };
  return (
    <section className="mb-plan" aria-labelledby="picture-plan">
      <h3 id="picture-plan">{t("The pictures for this episode")}</h3>
      <ul>
        <Row icon={VideoCamera} name={t("Real footage")} scenes={camera} {...rows} />
        <Row icon={PencilSimpleLine} name={t("Drawn for the scene")} scenes={drawing} {...rows} />
        <Row icon={SquaresFour} name={t("Illustration in the layout")} scenes={layout} {...rows} />
      </ul>
      <button
        type="button"
        className="mb-btn mb-btn-primary w-full"
        disabled={running > 0}
        onClick={onMake}
      >
        <MagicWand size={16} aria-hidden="true" />
        {running > 0 ? t("Making them, {running} left", { running }) : t("Make all pictures")}
        {running > 0 ? null : (
          <Cost price={prices?.footage ? { ...prices.footage, credits: total } : null} />
        )}
      </button>
      <p>
        {running > 0
          ? t("They appear in the scenes one by one. You can keep working.")
          : total > 0
            ? t("Where no clip fits, the scene keeps its layout. {credits} at most.", {
                credits: formatCredits(total),
              })
            : t("Where no clip fits, the scene keeps its layout.")}
      </p>
    </section>
  );
};
