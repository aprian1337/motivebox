import React, { useCallback, useEffect, useRef, useState } from "react";
import { DownloadSimple, Export, YoutubeLogo } from "@phosphor-icons/react";
import { Modal, useDismiss } from "@motivebox/ui";
import { studioApi, type PublishingResponse, type YoutubeStatus } from "../lib/api.js";
import { videoState } from "../lib/picturePlan.js";
import { YOUTUBE_PROBLEMS } from "../lib/connect.js";
import { exportBlocker } from "../lib/sceneEdits.js";
import type { Studio } from "../lib/useStudio.js";
import { Cost } from "./billing/Cost.js";
import { PublishForm } from "./PublishForm.js";
import { LastUpload, YoutubeUpload } from "./YoutubeUpload.js";
import { isPublicSite, STUDIO_URL } from "../lib/site.js";
import { dateLocale, t, tx } from "../lib/i18n.js";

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
  new Date(iso).toLocaleString(dateLocale(), {
    dateStyle: "medium",
    timeStyle: "short",
  });

/** Export button with everything about exports behind it: what stops one, progress, downloads. */
export const ExportMenu: React.FC<{
  studio: Studio;
  /** Only its icon on phones, where the header is full. */
  compact?: boolean;
  onOpenPublish?: () => void;
}> = ({ studio, compact = false, onOpenPublish }) => {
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
  const made = videoState(studio) === "made";
  const blocker = !open
    ? null
    : demo
      ? isPublicSite
        ? tx("This is a demo. To export, make the episode in {studio}.", {
            studio: (
              <a href={STUDIO_URL} className="font-semibold text-accent-text hover:underline">
                {t("the real Studio")}
              </a>
            ),
          })
        : t("This is a demo, because Studio cannot reach its server. Connect again to export.")
      : production && !production.narration
        ? t("Record the narration first. Until then you hear the original.")
        : exportBlocker(history.document, production?.narration?.duration_ms);
  const scale = studio.prices?.trial_export ? 2 / 3 : 1;
  const width = history.document.canvas.width * scale;
  const height = history.document.canvas.height * scale;
  const passSeconds = studio.prices?.export?.pass_seconds ?? 0;

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        className={`mb-btn ${compact ? "max-md:!px-3" : "max-[379px]:!px-3"} ${made ? "mb-btn-primary" : ""}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((o) => !o)}
      >
        <Export size={16} weight="bold" aria-hidden="true" />
        {running ? (
          `${running.progressPct}%`
        ) : (
          <span className={compact ? "max-md:sr-only" : "max-[379px]:sr-only"}>{t("Export")}</span>
        )}
      </button>
      {open ? (
        <div role="dialog" aria-label={t("Export")} className="mb-pop">
          {job ? (
            <>
              <p className="flex justify-between text-[15px] font-bold">
                {tx("Making the MP4 {part}", {
                  part: <span className="mb-mono">{job.progressPct}%</span>,
                })}
              </p>
              <div
                className="mb-meter my-3"
                role="progressbar"
                aria-label={t("Export")}
                aria-valuenow={job.progressPct}
              >
                <i style={{ width: `${job.progressPct}%` }} />
              </div>
              <div className="flex items-center justify-between gap-3 text-sm text-ink-secondary">
                {t("You can keep working.")}
                <button
                  type="button"
                  className="mb-text-btn"
                  onClick={() => void studio.cancel(job.id)}
                >
                  {t("Cancel")}
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="text-[15px] font-bold">{t("MP4 video")}</p>
              <p className="mt-1 text-sm text-ink-secondary">
                {tx(
                  "{width} by {height}, 30 frames per second, sound leveled for YouTube, TikTok and Reels.{v}{v2}",
                  {
                    width,
                    height,
                    v:
                      scale < 1
                        ? t(
                            " The free trial includes one export with a small Motivebox mark. Any credit pack gives you 1080p without it."
                          )
                        : "",
                    v2:
                      passSeconds > 0
                        ? t(
                            " Uses {passSeconds} seconds of this month's pass, which has {floor} minutes left.",
                            {
                              passSeconds,
                              floor: Math.floor(
                                (studio.billing?.allowance?.render_seconds_left ?? 0) / 60
                              ),
                            }
                          )
                        : "",
                  }
                )}
              </p>
              {made ? null : (
                <p className="mt-3 text-sm text-warn">
                  {t(
                    "The video is not made yet. An export now has only words on simple layouts where scenes are missing."
                  )}
                </p>
              )}
              {blocker || failure ? (
                <p role="alert" className="mt-3 text-sm text-warn">
                  {blocker ?? t("The last export failed: {failure}", { failure })}
                </p>
              ) : null}
              <button
                type="button"
                className={`mb-btn mt-4 w-full ${made ? "mb-btn-primary" : ""}`}
                disabled={blocker !== null || studio.readOnly}
                onClick={() => void studio.run("render")}
              >
                {failure ? t("Try again") : t("Export MP4")}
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
              {t("Check it before it goes out")}
            </button>
          ) : null}
          {exports.length > 0 ? (
            <ul className="mt-5 border-t border-line pt-2">
              {exports.slice(0, 3).map((item) => (
                <li key={item.asset_id}>
                  <a
                    href={item.download_url}
                    aria-label={t("Download MP4 from {createdat}", {
                      createdat: when(item.created_at),
                    })}
                    className="flex min-h-12 items-center justify-between gap-3 text-sm font-semibold hover:text-accent-text"
                  >
                    <span>
                      {when(item.created_at)}
                      <span className="ml-2 font-normal text-ink-secondary">
                        {tx("{toFixed} MB", {
                          toFixed: (item.bytes / 1_000_000).toFixed(1),
                        })}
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
                    {t("Uploading to YouTube ")}
                    <span className="mb-mono text-ink">{upload.progressPct}%</span>
                  </span>
                  <button
                    type="button"
                    className="mb-text-btn"
                    onClick={() => void studio.cancel(upload.id)}
                  >
                    {t("Cancel")}
                  </button>
                </div>
              ) : (
                <>
                  {uploadFailure ? (
                    <p role="alert" className="text-sm text-warn">
                      {tx("The upload failed: {uploadFailure}", {
                        uploadFailure,
                      })}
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
                    {production?.youtube ? t("Upload the newest export") : t("Upload to YouTube")}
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
        title={t("Upload to YouTube")}
      >
        {production && youtube && publishing ? (
          <YoutubeUpload
            studio={studio}
            production={production}
            publishing={publishing}
            status={youtube}
            problem={connected ? (YOUTUBE_PROBLEMS[connected] ?? null) : null}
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
