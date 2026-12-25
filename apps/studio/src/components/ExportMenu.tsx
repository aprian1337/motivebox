import React, { useCallback, useEffect, useRef, useState } from "react";
import { DownloadSimple, Export, YoutubeLogo } from "@phosphor-icons/react";
import { Modal, useDismiss } from "@motivebox/ui";
import { studioApi, type PublishingResponse, type YoutubeStatus } from "../lib/api.js";
import { exportBlocker } from "../lib/sceneEdits.js";
import type { Studio } from "../lib/useStudio.js";
import { Cost } from "./billing/Cost.js";
import { PublishForm } from "./PublishForm.js";
import { LastUpload, YoutubeUpload } from "./YoutubeUpload.js";

/** What Google's page answered, in the address it sends the creator back to. */
const CONNECT_PROBLEMS: Record<string, string> = {
  declined: "The channel was not connected, because the permission was not given.",
  no_channel: "That Google account has no YouTube channel. Create one on YouTube, then try again.",
  failed: "Google did not confirm the channel. Try again.",
};

function takeConnectResult(): string | null {
  const url = new URL(window.location.href);
  const result = url.searchParams.get("youtube");
  if (result) {
    url.searchParams.delete("youtube");
    window.history.replaceState(null, "", url);
  }
  return result;
}

const when = (iso: string) =>
  new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

/** Export button with everything about exports behind it: what stops one, progress, downloads. */
export const ExportMenu: React.FC<{ studio: Studio; onOpenPublish?: () => void }> = ({
  studio,
  onOpenPublish,
}) => {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const { demo, production, history } = studio;
  const job = studio.activeJobs.find((j) => j.stage === "render");
  const exports = production?.exports ?? [];
  const failure = studio.failureOf("render");
  const upload = studio.activeJobs.find((j) => j.stage === "youtube_upload");
  const uploadFailure = studio.failureOf("youtube_upload");

  const projectId = production?.video.project_id;
  const [connected, setConnected] = useState<string | null>(null);
  const [youtube, setYoutube] = useState<YoutubeStatus | null>(null);
  const [uploading, setUploading] = useState(false);
  useEffect(() => {
    const result = takeConnectResult();
    if (!result) return;
    setConnected(result);
    setUploading(true);
  }, []);
  useEffect(() => {
    if (!projectId || !(open || uploading)) return;
    let active = true;
    studioApi
      .getYoutube(projectId)
      .then((next) => active && setYoutube(next))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [open, projectId, uploading]);

  // What the form starts with has to be there before it opens.
  const videoId = production?.video.id;
  const [publishing, setPublishing] = useState<PublishingResponse | null>(null);
  useEffect(() => {
    if (!uploading || !videoId) return;
    let active = true;
    studioApi
      .getPublishing(videoId)
      .then((next) => active && setPublishing(next))
      .catch(() => undefined);
    return () => {
      active = false;
      setPublishing(null);
    };
  }, [uploading, videoId]);

  const close = useCallback(() => setOpen(false), []);
  useDismiss(root, open, close);

  const running = job ?? upload;
  const blocker = !open
    ? null
    : demo
      ? "This is a demo. To export, run Motivebox on your own machine and open Studio there."
      : production && !production.narration
        ? "Record the narration first. Until then you hear the original."
        : exportBlocker(history.document, production?.narration?.duration_ms);
  const scale = studio.prices?.trial_export ? 2 / 3 : 1;
  const width = history.document.canvas.width * scale;
  const height = history.document.canvas.height * scale;
  const passSeconds = studio.prices?.export?.pass_seconds ?? 0;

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
        {running ? `${running.progressPct}%` : <span className="max-[379px]:sr-only">Export</span>}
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
                {scale < 1
                  ? " The free trial includes one export with a small Motivebox mark. Any credit pack gives you 1080p without it."
                  : ""}
                {passSeconds > 0
                  ? ` Uses ${passSeconds} seconds of this month's pass, which has ${Math.floor(
                      (studio.billing?.allowance?.render_seconds_left ?? 0) / 60
                    )} minutes left.`
                  : ""}
              </p>
              {blocker || failure ? (
                <p role="alert" className="mt-3 text-sm text-warn">
                  {blocker ?? `The last export failed: ${failure}`}
                </p>
              ) : null}
              <button
                type="button"
                className="mb-btn mb-btn-primary mt-4 w-full"
                disabled={blocker !== null || studio.readOnly}
                onClick={() => void studio.run("render")}
              >
                {failure ? "Try again" : "Export MP4"}
                <Cost price={studio.prices?.export} />
              </button>
            </>
          )}
          {onOpenPublish ? (
            <button
              type="button"
              className="mb-text-btn mt-2 block"
              onClick={() => {
                setOpen(false);
                onOpenPublish();
              }}
            >
              Check it before it goes out
            </button>
          ) : null}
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
          {youtube?.available && exports.length > 0 && !job ? (
            <div className="mt-2 grid gap-3 border-t border-line pt-4">
              {upload ? (
                <div className="flex items-center justify-between gap-3 text-sm text-ink-secondary">
                  <span role="status">
                    Uploading to YouTube{" "}
                    <span className="mb-mono text-ink">{upload.progressPct}%</span>
                  </span>
                  <button
                    type="button"
                    className="mb-text-btn"
                    onClick={() => void studio.cancel(upload.id)}
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <>
                  {uploadFailure ? (
                    <p role="alert" className="text-sm text-warn">
                      The upload failed: {uploadFailure}
                    </p>
                  ) : production?.youtube ? (
                    <LastUpload upload={production.youtube} />
                  ) : null}
                  <button
                    type="button"
                    className="mb-btn w-full"
                    disabled={studio.readOnly}
                    onClick={() => {
                      setOpen(false);
                      setUploading(true);
                    }}
                  >
                    <YoutubeLogo size={18} weight="fill" aria-hidden="true" />
                    {production?.youtube ? "Upload the newest export" : "Upload to YouTube"}
                  </button>
                </>
              )}
            </div>
          ) : null}
          {production && exports.length > 0 && !job && !upload ? (
            <div className="mt-4 border-t border-line pt-4">
              <PublishForm studio={studio} video={production.video} />
            </div>
          ) : null}
        </div>
      ) : null}
      <Modal
        open={uploading && Boolean(youtube?.available && production && publishing)}
        onOpenChange={() => {
          setUploading(false);
          setConnected(null);
        }}
        title="Upload to YouTube"
      >
        {production && youtube && publishing ? (
          <YoutubeUpload
            studio={studio}
            production={production}
            publishing={publishing}
            status={youtube}
            problem={connected ? (CONNECT_PROBLEMS[connected] ?? null) : null}
            onStatus={setYoutube}
            onDone={() => {
              setUploading(false);
              setConnected(null);
              setOpen(true);
            }}
          />
        ) : null}
      </Modal>
    </div>
  );
};
