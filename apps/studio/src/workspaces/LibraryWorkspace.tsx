import React, { useEffect, useState } from "react";
import { Plus } from "@phosphor-icons/react";
import type { SceneDocumentV1 } from "@motivebox/contracts";
import { ConfirmDialog, Menu, Modal } from "@motivebox/ui";
import { PublishForm, shortDate } from "../components/PublishForm.js";
import { Raka, type RakaExpression } from "../components/Raka.js";
import { SceneStill } from "../components/SceneStill.js";
import { STARTER_ASSET_URLS, STARTER_SCENE_DOCUMENT } from "../lib/sampleProject.js";
import type { EpisodeSummary } from "../lib/api.js";
import type { Studio } from "../lib/useStudio.js";

/** Covers for episodes without scenes, in the film colors. */
const BLANK_COLORS = ["#FCC24C", "#B593FF", "#4CC38A", "#FF6DA6"];
const RESTING_MS = 2000;

/** The opening scene. It plays while the pointer is on it. */
const MovingCover: React.FC<{
  document: SceneDocumentV1;
  assetUrls: Record<string, string>;
  playing: boolean;
}> = ({ document, assetUrls, playing }) => {
  const [ms, setMs] = useState(RESTING_MS);
  const length = document.scenes[0].duration_ms;

  useEffect(() => {
    if (!playing || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = requestAnimationFrame(function tick(now) {
      setMs((now - start) % length);
      frame = requestAnimationFrame(tick);
    });
    const start = performance.now();
    return () => {
      cancelAnimationFrame(frame);
      setMs(RESTING_MS);
    };
  }, [length, playing]);

  return (
    <div className="w-full">
      <SceneStill
        document={document}
        assetUrls={assetUrls}
        atMs={Math.max(0, Math.min(ms, length - 1))}
      />
    </div>
  );
};

const EpisodeCard: React.FC<{
  title: string;
  note: string;
  cover: SceneDocumentV1 | null;
  color: string;
  assetUrls: Record<string, string>;
  menu?: React.ReactNode;
  onOpen: () => void;
}> = ({ title, note, cover, color, assetUrls, menu, onOpen }) => {
  const [playing, setPlaying] = useState(false);
  return (
    <li className="relative">
      <button
        type="button"
        className="mb-cover"
        onClick={onOpen}
        onPointerEnter={(e) => setPlaying(e.pointerType === "mouse")}
        onPointerLeave={() => setPlaying(false)}
      >
        <span
          className="mb-cover-art"
          style={{ background: cover?.style_tokens.surface_color ?? color }}
        >
          {cover ? (
            <MovingCover document={cover} assetUrls={assetUrls} playing={playing} />
          ) : (
            <span
              aria-hidden="true"
              className="self-start p-5 font-display text-[clamp(20px,2vw,28px)] leading-[1.05] font-extrabold tracking-[-0.03em] text-night"
            >
              {title}
            </span>
          )}
        </span>
        <span className="mt-3 line-clamp-2 pr-9 text-[15px] leading-snug font-bold">{title}</span>
        <span className="mt-0.5 block text-sm text-ink-secondary">{note}</span>
      </button>
      {menu ? <div className="mb-cover-menu">{menu}</div> : null}
    </li>
  );
};

export const Welcome: React.FC<{
  title: string;
  body: string;
  action: string;
  color: string;
  expression: RakaExpression;
  onAction: () => void;
}> = ({ title, body, action, color, expression, onAction }) => (
  <div
    className="relative grid min-h-[480px] overflow-hidden rounded-xl text-night md:grid-cols-2"
    style={{ background: color }}
  >
    <div className="z-10 p-7 md:p-12">
      <h1 className="font-display text-[clamp(2.25rem,4.4vw,3.75rem)] leading-none font-extrabold tracking-[-0.04em]">
        {title}
      </h1>
      <p className="mt-5 max-w-[36ch] text-lg leading-snug">{body}</p>
      <button
        type="button"
        className="mb-btn mb-btn-lg mt-8 !bg-night !text-white"
        onClick={onAction}
      >
        {action}
      </button>
    </div>
    <div className="relative min-h-[280px]">
      <div className="absolute inset-0">
        <Raka expression={expression} />
      </div>
    </div>
  </div>
);

type Filter = "all" | "making" | "exported" | "published";

const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: "all", label: "All" },
  { id: "making", label: "In progress" },
  { id: "exported", label: "Exported" },
  { id: "published", label: "Published" },
];

function statusOf(video: EpisodeSummary): Exclude<Filter, "all"> {
  if (video.published_at) return "published";
  return video.current_stage === "exported" ? "exported" : "making";
}

function noteOf(video: EpisodeSummary): string {
  if (video.published_at) return `Published ${shortDate(video.published_at)}`;
  if (video.current_stage === "exported") return "Exported";
  return video.cover_document ? "Editing" : "Writing";
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

const Episodes: React.FC<{
  studio: Studio;
  onOpenEpisode: (videoId: string) => void;
}> = ({ studio, onOpenEpisode }) => {
  const [filter, setFilter] = useState<Filter>("all");
  const [publishing, setPublishing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<EpisodeSummary | null>(null);
  const { videos } = studio;
  const count = (id: Filter) =>
    id === "all" ? videos.length : videos.filter((video) => statusOf(video) === id).length;
  const shown = videos.filter((video) => filter === "all" || statusOf(video) === filter);
  const publishingVideo = videos.find((video) => video.id === publishing);

  return (
    <>
      <div role="group" aria-label="Show" className="mb-filters">
        {FILTERS.map(({ id, label }) => (
          <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}>
            {label} <span className="mb-mono">{count(id)}</span>
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p className="py-16 text-[15px] text-ink-secondary">
          {filter === "published"
            ? "Nothing published yet. After you post an export, mark it here to keep count."
            : filter === "exported"
              ? "No finished exports are waiting to be posted."
              : "Nothing in progress."}
        </p>
      ) : (
        <ul className="mb-covers">
          {shown.map((video) => (
            <EpisodeCard
              key={video.id}
              title={video.title}
              note={noteOf(video)}
              cover={video.cover_document ?? null}
              color={BLANK_COLORS[videos.indexOf(video) % BLANK_COLORS.length]}
              assetUrls={studio.assetUrls}
              onOpen={() => onOpenEpisode(video.id)}
              menu={
                <Menu
                  label={`More for ${video.title}`}
                  items={[
                    ...(statusOf(video) === "making"
                      ? []
                      : [
                          {
                            label: video.published_at ? "Edit published link" : "Mark as published",
                            onSelect: () => setPublishing(video.id),
                          },
                        ]),
                    {
                      label: "Delete",
                      danger: true,
                      onSelect: () => setDeleting(video),
                    },
                  ]}
                />
              }
            />
          ))}
        </ul>
      )}
      <Modal
        open={Boolean(publishingVideo)}
        onOpenChange={() => setPublishing(null)}
        title={publishingVideo?.title ?? ""}
      >
        {publishingVideo ? <PublishForm studio={studio} video={publishingVideo} /> : null}
      </Modal>
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={() => setDeleting(null)}
        title={`Delete "${deleting?.title ?? ""}"?`}
        body="Its script, narration, scenes and exports are deleted for good. Anything you already posted stays online."
        action="Delete episode"
        onConfirm={async () => {
          if (deleting) await studio.deleteEpisode(deleting.id);
        }}
      />
    </>
  );
};

export const LibraryWorkspace: React.FC<{
  studio: Studio;
  onNewProject: () => void;
  onNewEpisode: () => void;
  onOpenEpisode: (videoId: string | null) => void;
}> = ({ studio, onNewProject, onNewEpisode, onOpenEpisode }) => {
  if (studio.online && !studio.project) {
    return (
      <Welcome
        title="Start with a channel"
        body="A project keeps your look, host and voice the same in every episode."
        action="Create project"
        color="#FCC24C"
        expression="explaining"
        onAction={onNewProject}
      />
    );
  }
  if (studio.online && studio.videos.length === 0) {
    return (
      <Welcome
        title="What is the first episode about?"
        body="Bring a question worth explaining. You approve the words before anything is recorded."
        action="New episode"
        color="#4CC38A"
        expression="curious"
        onAction={onNewEpisode}
      />
    );
  }
  const thisWeek = studio.videos.filter(
    (video) => video.published_at && Date.now() - Date.parse(video.published_at) < WEEK_MS
  ).length;
  return (
    <>
      <div className="mb-8 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="truncate font-display text-[clamp(2rem,4vw,3rem)] leading-tight font-extrabold tracking-[-0.04em]">
            {studio.demo ? "Demo" : studio.project?.name}
          </h1>
          {thisWeek > 0 ? (
            <p className="mt-1 text-[15px] text-ink-secondary">
              {thisWeek} published in the last 7 days
            </p>
          ) : null}
        </div>
        {studio.demo ? null : (
          <button
            type="button"
            className="mb-btn mb-btn-primary"
            disabled={studio.readOnly}
            onClick={onNewEpisode}
          >
            <Plus size={16} weight="bold" aria-hidden="true" />
            New episode
          </button>
        )}
      </div>
      {studio.demo ? (
        <ul className="mb-covers">
          <EpisodeCard
            title="Why are you sore two days later?"
            note="15 seconds"
            cover={STARTER_SCENE_DOCUMENT}
            color={BLANK_COLORS[0]}
            assetUrls={STARTER_ASSET_URLS}
            onOpen={() => onOpenEpisode(null)}
          />
        </ul>
      ) : (
        <Episodes key={studio.project?.id} studio={studio} onOpenEpisode={onOpenEpisode} />
      )}
    </>
  );
};
