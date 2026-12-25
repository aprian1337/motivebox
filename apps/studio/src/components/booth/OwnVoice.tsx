import React, { Suspense, lazy, useEffect, useMemo, useState } from "react";
import { Microphone } from "@phosphor-icons/react";
import { boothColors } from "../../lib/booth/colors.js";
import { partsOf } from "../../lib/booth/parts.js";
import { takesOf } from "../../lib/booth/takes.js";
import { identityStyle } from "../../lib/episodeDefaults.js";
import type { Studio } from "../../lib/useStudio.js";
import { t } from "../../lib/i18n.js";
import { RecordingUpload } from "../RecordingUpload.js";
import { BoothHost, hostOf } from "./BoothHost.js";
import { Meter } from "../../lib/booth/meter.js";

const VoiceBooth = lazy(() => import("./VoiceBooth.js").then((m) => ({ default: m.VoiceBooth })));

/** The creator's own voice for the narration: read here, or from a file. */
export const OwnVoice: React.FC<{
  studio: Studio;
  script: string;
  targetSec: number;
  busy: boolean;
}> = ({ studio, script, targetSec, busy }) => {
  const { videoId } = studio;
  const [open, setOpen] = useState(false);
  const [silent] = useState(() => new Meter());
  const [kept, setKept] = useState(0);
  const parts = useMemo(() => partsOf(script), [script]);
  const look = studio.hasScenes
    ? studio.history.document.style_tokens
    : identityStyle(studio.identity);
  const host = hostOf(studio);
  const listening = studio.activeJobs.some((job) => job.stage === "transcribe");

  useEffect(() => {
    if (open || !videoId) return;
    let active = true;
    void takesOf(videoId).then(
      (takes) => active && setKept(parts.filter((part) => takes[part.id]).length)
    );
    return () => {
      active = false;
    };
  }, [open, parts, videoId]);

  return (
    <div className="own-voice" style={boothColors(look)}>
      <div className="own-voice-words">
        <h3>{t("Or say it in your own voice")}</h3>
        <p>
          {kept === 0
            ? t("Read the script from the screen, one part at a time. {host} speaks along.", {
                host: host.name,
              })
            : kept < parts.length
              ? t("{kept} of {count} parts are recorded and wait for you.", {
                  kept,
                  count: parts.length,
                })
              : t("All {count} parts are recorded. Read any of them again when you like.", {
                  count: parts.length,
                })}
        </p>
        <div className="own-voice-ways">
          <button
            type="button"
            className="booth-main"
            disabled={studio.readOnly || busy || listening || parts.length === 0}
            onClick={() => setOpen(true)}
          >
            <Microphone size={18} weight="fill" aria-hidden="true" />
            {listening
              ? t("Listening to it...")
              : kept > 0
                ? t("Open your recording")
                : t("Record in the browser")}
          </button>
          <RecordingUpload studio={studio} busy={busy} />
        </div>
        {parts.length === 0 ? <p>{t("Write the script first.")}</p> : null}
      </div>
      <div className="own-voice-host">
        <BoothHost host={host} meter={silent} on={false} />
      </div>
      {open && videoId ? (
        <Suspense fallback={null}>
          <VoiceBooth
            videoId={videoId}
            parts={parts}
            look={look}
            host={host}
            targetSec={targetSec}
            minutePrice={studio.prices?.recording_minute}
            onUse={studio.uploadNarration}
            onClose={() => setOpen(false)}
          />
        </Suspense>
      ) : null}
    </div>
  );
};
