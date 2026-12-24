import React, { useCallback, useRef, useState } from "react";
import { DownloadSimple, Export } from "@phosphor-icons/react";
import { useDismiss } from "@motivebox/ui";
import { exportBlocker } from "../lib/sceneEdits.js";
import type { Studio } from "../lib/useStudio.js";
import { PublishForm } from "./PublishForm.js";

const when = (iso: string) =>
  new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

/** Export button with everything about exports behind it: what stops one, progress, downloads. */
export const ExportMenu: React.FC<{ studio: Studio }> = ({ studio }) => {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const { demo, production, history } = studio;
  const job = studio.activeJobs.find((j) => j.stage === "render");
  const exports = production?.exports ?? [];
  const failure = studio.failureOf("render");

  const close = useCallback(() => setOpen(false), []);
  useDismiss(root, open, close);

  const blocker = !open
    ? null
    : demo
      ? "This is a demo. To export, run Motivebox on your own machine and open Studio there."
      : exportBlocker(history.document, production?.narration?.duration_ms);
  const { width, height } = history.document.canvas;

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        className="mb-btn mb-btn-primary max-[379px]:!px-3"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((o) => !o)}
      >
        <Export size={16} weight="bold" aria-hidden="true" />
        {job ? `${job.progressPct}%` : <span className="max-[379px]:sr-only">Export</span>}
      </button>
      {open ? (
        <div role="dialog" aria-label="Export" className="mb-pop">
          {job ? (
            <>
              <p className="flex justify-between text-[15px] font-bold">
                Making the MP4 <span className="mb-mono">{job.progressPct}%</span>
              </p>
              <div
                className="mb-meter my-3"
                role="progressbar"
                aria-label="Export"
                aria-valuenow={job.progressPct}
              >
                <i style={{ width: `${job.progressPct}%` }} />
              </div>
              <div className="flex items-center justify-between gap-3 text-sm text-ink-secondary">
                You can keep working.
                <button
                  type="button"
                  className="mb-text-btn"
                  onClick={() => void studio.cancel(job.id)}
                >
                  Cancel
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="text-[15px] font-bold">MP4 video</p>
              <p className="mt-1 text-sm text-ink-secondary">
                {width} by {height}, 30 frames per second, sound leveled for YouTube, TikTok and
                Reels.
              </p>
              {blocker || failure ? (
                <p role="alert" className="mt-3 text-sm text-warn">
                  {blocker ?? `The last export failed: ${failure}`}
                </p>
              ) : null}
              <button
                type="button"
                className="mb-btn mb-btn-primary mt-4 w-full"
                disabled={blocker !== null}
                onClick={() => void studio.run("render")}
              >
                {failure ? "Try again" : "Export MP4"}
              </button>
            </>
          )}
          {exports.length > 0 ? (
            <ul className="mt-5 border-t border-line pt-2">
              {exports.slice(0, 3).map((item) => (
                <li key={item.asset_id}>
                  <a
                    href={item.download_url}
                    aria-label={`Download MP4 from ${when(item.created_at)}`}
                    className="flex min-h-12 items-center justify-between gap-3 text-sm font-semibold hover:text-accent-text"
                  >
                    <span>
                      {when(item.created_at)}
                      <span className="ml-2 font-normal text-ink-secondary">
                        {(item.bytes / 1_000_000).toFixed(1)} MB
                      </span>
                    </span>
                    <DownloadSimple size={18} aria-hidden="true" />
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
          {production && exports.length > 0 && !job ? (
            <div className="mt-2 border-t border-line pt-4">
              <PublishForm studio={studio} video={production.video} />
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};
