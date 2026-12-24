import React, { useEffect, useRef, useState } from "react";
import {
  ArrowClockwise,
  ArrowCounterClockwise,
  FilmStrip,
  List,
  Palette,
  Plus,
  Receipt,
  Waveform,
} from "@phosphor-icons/react";
import { BrandMark } from "./components/BrandMark.js";
import { Modal } from "./components/Modal.js";
import { NewEpisodeDialog, NewProjectDialog } from "./components/StudioDialogs.js";
import { ThemeSwitch } from "./components/ThemeSwitch.js";
import { STAGE_LABELS } from "./lib/stages.js";
import type { useThemePreference } from "./lib/useTheme.js";
import { useStudio, type Studio } from "./lib/useStudio.js";
import { CostsWorkspace } from "./workspaces/CostsWorkspace.js";
import { IdentityWorkspace } from "./workspaces/IdentityWorkspace.js";
import { StoryVoiceWorkspace } from "./workspaces/StoryVoiceWorkspace.js";
import { TimelineStudio } from "./workspaces/TimelineStudio.js";

type StudioTab = "story" | "canvas" | "identity" | "costs";

const NAV: Array<{ id: StudioTab; label: string; icon: typeof FilmStrip }> = [
  { id: "story", label: "Story", icon: Waveform },
  { id: "canvas", label: "Canvas", icon: FilmStrip },
  { id: "identity", label: "Identity", icon: Palette },
  { id: "costs", label: "Costs", icon: Receipt },
];

interface LibraryProps {
  studio: Studio;
  onNewProject: () => void;
  onNewEpisode: () => void;
  onOpenEpisode: (videoId: string) => void;
}

/** Project picker and its episodes, in the rail on wide screens and in a dialog on small ones. */
const Library: React.FC<LibraryProps> = ({ studio, onNewProject, onNewEpisode, onOpenEpisode }) => {
  if (studio.demo) {
    return (
      <p className="text-xs leading-relaxed text-ink-secondary">
        This is the demo episode. Projects and episodes appear here once Studio is connected to a
        server.
      </p>
    );
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-1.5">
        <select
          aria-label="Project"
          className="mb-select min-w-0 flex-1 font-medium"
          value={studio.project?.id ?? ""}
          disabled={studio.projects.length === 0}
          onChange={(e) => void studio.openProject(e.target.value)}
        >
          {studio.projects.length === 0 ? <option value="">No projects yet</option> : null}
          {studio.projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="mb-btn mb-btn-icon shrink-0"
          aria-label="New project"
          title="New project"
          onClick={onNewProject}
        >
          <Plus size={14} aria-hidden="true" />
        </button>
      </div>

      {studio.project ? (
        <>
          <div className="mt-5 flex items-center justify-between">
            <h2 className="text-xs font-semibold text-ink-secondary">Episodes</h2>
            <button type="button" className="mb-text-btn" onClick={onNewEpisode}>
              New episode
            </button>
          </div>
          {studio.videos.length === 0 ? (
            <p className="mt-2 text-xs text-ink-muted">Nothing here yet.</p>
          ) : (
            <ul className="mt-1.5 min-h-0 flex-1 overflow-y-auto">
              {studio.videos.map((video) => (
                <li key={video.id}>
                  <button
                    type="button"
                    aria-current={video.id === studio.videoId ? "true" : undefined}
                    className="mb-nav-item"
                    onClick={() => onOpenEpisode(video.id)}
                  >
                    <span className="truncate">{video.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : null}
    </div>
  );
};

/** One quiet line about background work: a running stage wins over the save state. */
const ActivityStatus: React.FC<{ studio: Studio }> = ({ studio }) => {
  const job = studio.activeJobs[0];
  let content: React.ReactNode = null;
  if (job) {
    const more = studio.activeJobs.length - 1;
    content = (
      <>
        <span className="truncate">
          {STAGE_LABELS[job.stage]?.running ?? "Working"}
          {more > 0 ? ` and ${more} more` : ""}
        </span>
        <span className="mb-mono shrink-0 text-ink">{job.progressPct}%</span>
      </>
    );
  } else if (studio.saveState === "error") {
    content = (
      <button type="button" className="mb-text-btn" onClick={studio.retrySave}>
        Not saved, try again
      </button>
    );
  } else if (studio.videoId) {
    content = <span>{studio.saveState === "saving" ? "Saving..." : "Saved"}</span>;
  } else if (studio.demo) {
    content = <span>Demo, not saved</span>;
  }
  return (
    <div role="status" className="flex min-w-0 items-center gap-2 text-xs text-ink-secondary">
      {content}
    </div>
  );
};

const EpisodeTitle: React.FC<{ studio: Studio }> = ({ studio }) => {
  const [draft, setDraft] = useState(studio.video?.title ?? "");
  useEffect(() => setDraft(studio.video?.title ?? ""), [studio.video?.id, studio.video?.title]);
  if (!studio.video) {
    return (
      <span className="truncate text-sm font-semibold text-ink">
        {studio.demo ? "Why are you sore two days later?" : (studio.project?.name ?? "Studio")}
      </span>
    );
  }
  return (
    <input
      aria-label="Episode title"
      className="mb-title-input"
      value={draft}
      maxLength={160}
      onChange={(e) => setDraft(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
      onBlur={() => {
        const title = draft.trim();
        if (!title) setDraft(studio.video?.title ?? "");
        else if (title !== studio.video?.title) void studio.updateEpisode({ title });
      }}
    />
  );
};

const EmptyState: React.FC<{ title: string; body: string; action?: React.ReactNode }> = ({
  title,
  body,
  action,
}) => (
  <div className="flex flex-1 items-start justify-center px-5 py-20 md:py-32">
    <div className="w-full max-w-[420px]">
      <h1 className="font-display text-2xl leading-tight font-semibold tracking-[-0.025em] text-ink">
        {title}
      </h1>
      <p className="mt-2.5 text-sm leading-relaxed text-ink-secondary">{body}</p>
      {action ? <div className="mt-6">{action}</div> : null}
    </div>
  </div>
);

export const StudioApp: React.FC<{
  theme: ReturnType<typeof useThemePreference>;
  onOpenHome: () => void;
}> = ({ theme, onOpenHome }) => {
  const studio = useStudio(true);
  const [tab, setTab] = useState<StudioTab | null>(null);
  const [dialog, setDialog] = useState<"project" | "episode" | "library" | null>(null);
  const { history } = studio;

  // Open where the next piece of work is, once per episode.
  const landedOn = useRef<string | null>(null);
  const landing = studio.demo ? "demo" : (studio.production?.video.id ?? null);
  useEffect(() => {
    if (!landing || landedOn.current === landing) return;
    landedOn.current = landing;
    setTab(studio.hasScenes ? "canvas" : "story");
  }, [landing, studio.hasScenes]);
  const activeTab: StudioTab = tab ?? "story";

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || activeTab === "identity") return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable]")) return;
      const key = e.key.toLowerCase();
      if (key === "z" && !e.shiftKey) history.undo();
      else if (key === "y" || key === "z") history.redo();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeTab, history]);

  const openEpisode = (videoId: string) => {
    setDialog(null);
    void studio.openVideo(videoId);
  };

  const library = (
    <Library
      studio={studio}
      onNewProject={() => setDialog("project")}
      onNewEpisode={() => setDialog("episode")}
      onOpenEpisode={openEpisode}
    />
  );

  const brand = (
    <a
      href="/"
      onClick={(e) => {
        e.preventDefault();
        onOpenHome();
      }}
      className="inline-flex items-center gap-2 text-ink no-underline"
    >
      <BrandMark size={18} />
      <span className="font-display text-xs font-semibold tracking-[0.06em]">MOTIVEBOX</span>
    </a>
  );

  let content: React.ReactNode;
  if (studio.connection === "connecting") {
    content = (
      <div role="status" className="px-5 py-20 text-sm text-ink-secondary">
        Opening Studio...
      </div>
    );
  } else if (activeTab === "costs") {
    content = <CostsWorkspace studio={studio} />;
  } else if (studio.online && !studio.project) {
    content = (
      <EmptyState
        title="Start with a channel"
        body="A project holds your channel's look, host and voice. Every episode you make inside it stays consistent."
        action={
          <button
            type="button"
            className="mb-btn mb-btn-primary mb-btn-lg"
            onClick={() => setDialog("project")}
          >
            Create project
          </button>
        }
      />
    );
  } else if (activeTab === "identity") {
    content = <IdentityWorkspace studio={studio} />;
  } else if (studio.online && !studio.videoId) {
    content = (
      <EmptyState
        title="What is the first episode about?"
        body="Give Motivebox a question worth explaining. You approve the script before anything is recorded."
        action={
          <button
            type="button"
            className="mb-btn mb-btn-primary mb-btn-lg"
            onClick={() => setDialog("episode")}
          >
            New episode
          </button>
        }
      />
    );
  } else if (studio.online && !studio.production) {
    content = studio.error ? (
      <EmptyState
        title="This episode did not open"
        body={studio.error}
        action={
          <button
            type="button"
            className="mb-btn"
            onClick={() => void studio.openVideo(studio.videoId)}
          >
            Try again
          </button>
        }
      />
    ) : (
      <div role="status" className="px-5 py-20 text-sm text-ink-secondary">
        Opening episode...
      </div>
    );
  } else if (activeTab === "canvas") {
    content = studio.hasScenes ? (
      <TimelineStudio key={studio.videoId ?? "demo"} studio={studio} />
    ) : (
      <EmptyState
        title="No scenes yet"
        body="Scenes are planned from the recorded narration, so the script and the voice come first."
        action={
          <button type="button" className="mb-btn" onClick={() => setTab("story")}>
            Go to Story
          </button>
        }
      />
    );
  } else {
    content = (
      <StoryVoiceWorkspace
        key={studio.videoId ?? "demo"}
        studio={studio}
        onOpenCanvas={() => setTab("canvas")}
      />
    );
  }

  const showHistory = activeTab === "canvas" && studio.hasScenes;

  return (
    <div className="flex min-h-screen bg-canvas text-ink">
      <aside
        aria-label="Studio navigation"
        className="sticky top-0 hidden h-screen w-[216px] shrink-0 flex-col border-r border-line bg-surface lg:flex"
      >
        <div className="flex h-12 shrink-0 items-center border-b border-line px-4">{brand}</div>
        <nav aria-label="Workspaces" className="shrink-0 px-2 pt-3">
          {NAV.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              aria-current={activeTab === id ? "page" : undefined}
              className="mb-nav-item"
              onClick={() => setTab(id)}
            >
              <Icon size={16} aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="mt-4 flex min-h-0 flex-1 flex-col border-t border-line px-3 pt-4">
          {library}
        </div>
        <div className="shrink-0 p-3">
          <ThemeSwitch value={theme.preference} onChange={theme.setPreference} />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-40 border-b border-line bg-surface">
          <div className="flex h-12 items-center gap-3 px-3 md:px-4">
            <div className="shrink-0 lg:hidden">
              <button
                type="button"
                className="mb-btn mb-btn-icon"
                aria-label="Projects and episodes"
                onClick={() => setDialog("library")}
              >
                <List size={16} aria-hidden="true" />
              </button>
            </div>
            <div className="flex min-w-0 flex-1 items-center">
              <EpisodeTitle studio={studio} />
            </div>
            <ActivityStatus studio={studio} />
            {showHistory ? (
              <div role="group" aria-label="Edit history" className="flex shrink-0 gap-1">
                <button
                  type="button"
                  className="mb-btn mb-btn-icon"
                  aria-label="Undo"
                  title="Undo (Ctrl or Cmd + Z)"
                  disabled={!history.canUndo}
                  onClick={history.undo}
                >
                  <ArrowCounterClockwise size={14} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="mb-btn mb-btn-icon"
                  aria-label="Redo"
                  title="Redo (Ctrl or Cmd + Shift + Z)"
                  disabled={!history.canRedo}
                  onClick={history.redo}
                >
                  <ArrowClockwise size={14} aria-hidden="true" />
                </button>
              </div>
            ) : null}
          </div>
          <nav
            aria-label="Workspaces"
            className="grid grid-cols-4 border-t border-line lg:hidden"
          >
            {NAV.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                aria-current={activeTab === id ? "page" : undefined}
                className="mb-inspector-tab min-h-[44px]"
                aria-selected={activeTab === id}
                onClick={() => setTab(id)}
              >
                {label}
              </button>
            ))}
          </nav>
        </header>

        {studio.demo ? (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-line bg-elevated px-4 py-2 text-xs text-ink-secondary">
            <p>
              You are looking at a demo. Edit anything you like, but creating and exporting need a
              Motivebox server.
            </p>
            <button type="button" className="mb-text-btn" onClick={() => void studio.connect()}>
              Connect again
            </button>
          </div>
        ) : null}
        {studio.error && studio.production ? (
          <div
            role="alert"
            className="flex items-center justify-between gap-4 border-b border-line bg-elevated px-4 py-2 text-xs text-err"
          >
            <p>{studio.error}</p>
            <button type="button" className="mb-text-btn" onClick={studio.dismissError}>
              Dismiss
            </button>
          </div>
        ) : null}

        <main className="flex min-h-0 flex-1 flex-col">{content}</main>
      </div>

      <Modal
        open={dialog === "library"}
        onOpenChange={(open) => setDialog(open ? "library" : null)}
        title="Projects and episodes"
      >
        {library}
        <div className="mt-6 flex items-center justify-between gap-4 border-t border-line pt-4">
          {brand}
          <div className="w-[132px]">
            <ThemeSwitch value={theme.preference} onChange={theme.setPreference} />
          </div>
        </div>
      </Modal>
      <NewProjectDialog
        open={dialog === "project"}
        onOpenChange={(open) => setDialog(open ? "project" : null)}
        onCreate={studio.createProject}
      />
      <NewEpisodeDialog
        open={dialog === "episode"}
        onOpenChange={(open) => setDialog(open ? "episode" : null)}
        defaultAspect={studio.project?.default_aspect_ratio === "16:9" ? "16:9" : "9:16"}
        onCreate={studio.createEpisode}
      />
    </div>
  );
};
