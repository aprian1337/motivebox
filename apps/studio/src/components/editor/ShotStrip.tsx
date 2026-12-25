import React from "react";
import { Plus } from "@phosphor-icons/react";
import { shotsOf } from "@motivebox/compositions";
import type { BackgroundClip, SceneSpec } from "@motivebox/contracts";
import { MAX_SHOTS } from "../../lib/sceneEdits.js";
import { t } from "../../lib/i18n.js";

/** A still of a clip, or the photo. */
export const ShotStill: React.FC<{ url: string | undefined; still: boolean; startMs?: number }> = ({
  url,
  still,
  startMs = 0,
}) =>
  !url ? null : still ? (
    <img src={url} alt="" loading="lazy" />
  ) : (
    // Phones draw no frame until they are asked for a moment after the start.
    <video
      src={`${url}#t=${(startMs / 1000 + 0.1).toFixed(1)}`}
      preload="metadata"
      muted
      playsInline
    />
  );

const nameOf = (shot: BackgroundClip, i: number) =>
  t("Shot {v}, {v2}", { v: i + 1, v2: shot.still ? t("photo") : t("clip") });

/** The shots of a scene in the order they play. The marked one is the one that changes. */
export const ShotStrip: React.FC<{
  scene: SceneSpec;
  assetUrls: Record<string, string>;
  selected: number;
  readOnly: boolean;
  onSelect: (shot: number) => void;
}> = ({ scene, assetUrls, selected, readOnly, onSelect }) => {
  const shots = shotsOf(scene);
  if (shots.length === 0) return null;
  return (
    <div role="group" aria-label={t("Shots of this scene")} className="mb-shots">
      {shots.map((shot, i) => (
        <button
          key={`${shot.asset_id}-${i}`}
          type="button"
          className="mb-shot"
          aria-pressed={selected === i}
          aria-label={nameOf(shot, i)}
          onClick={() => onSelect(i)}
        >
          <ShotStill
            url={assetUrls[shot.asset_id]}
            still={Boolean(shot.still)}
            startMs={shot.start_ms}
          />
          <span>{i + 1}</span>
        </button>
      ))}
      {shots.length < MAX_SHOTS && !readOnly ? (
        <button
          type="button"
          className="mb-shot"
          data-new
          aria-pressed={selected === shots.length}
          aria-label={t("Add a shot")}
          title={t("Add a shot")}
          onClick={() => onSelect(shots.length)}
        >
          <Plus size={16} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
};
