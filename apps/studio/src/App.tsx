import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowClockwise,
  ArrowCounterClockwise,
  CaretRight,
  Desktop,
  FilmStrip,
  Moon,
  Palette,
  Receipt,
  Sun,
  Waveform,
} from "@phosphor-icons/react";
import type { SceneDocumentV1, StyleTokens } from "@motivebox/contracts";
import { BrandMark } from "./components/BrandMark.js";
import {
  studioApi,
  type HealthResponse,
  type JobProgressEvent,
  type ProjectResponse,
} from "./lib/api.js";
import { DEFAULT_BGM_ASSET_URLS } from "./lib/audioCatalog.js";
import { STARTER_SCENE_DOCUMENT } from "./lib/sampleProject.js";
import { useDocumentHistory } from "./lib/useDocumentHistory.js";
import { useThemePreference, type ThemePreference } from "./lib/useTheme.js";
import { HomePage } from "./pages/HomePage.js";
import { CostsWorkspace } from "./workspaces/CostsWorkspace.js";
import { IdentityWorkspace } from "./workspaces/IdentityWorkspace.js";
import { StoryVoiceWorkspace } from "./workspaces/StoryVoiceWorkspace.js";
import { TimelineStudio } from "./workspaces/TimelineStudio.js";

export type StudioTab = "timeline" | "story" | "identity" | "costs";
export type AppRoute = "home" | "studio";

function resolveRoute(pathname: string): AppRoute {
  return pathname === "/studio" || pathname.startsWith("/studio/") ? "studio" : "home";
}

export const App: React.FC = () => {
  const [route, setRoute] = useState<AppRoute>(() => resolveRoute(window.location.pathname));
  const [activeTab, setActiveTab] = useState<StudioTab>("timeline");
  const theme = useThemePreference();
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [projects, setProjects] = useState<ProjectResponse[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>("local-starter");
  const history = useDocumentHistory(STARTER_SCENE_DOCUMENT);
  const [identityBaselineStyle, setIdentityBaselineStyle] = useState<StyleTokens>(
    STARTER_SCENE_DOCUMENT.style_tokens
  );
  const [latestJobEvent, setLatestJobEvent] = useState<JobProgressEvent | null>(null);

  const navigate = useCallback((nextPath: "/" | "/studio") => {
    if (window.location.pathname !== nextPath) {
      window.history.pushState(null, "", nextPath);
    }
    setRoute(resolveRoute(nextPath));
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }, []);

  useEffect(() => {
    const onPopState = () => setRoute(resolveRoute(window.location.pathname));
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    document.title =
      route === "studio"
        ? "MOTIVEBOX Studio: Creative Production Workspace"
        : "MOTIVEBOX: Make ideas move.";
  }, [route]);

  useEffect(() => {
    if (route !== "studio") return;
    let active = true;
    let unsubscribe: (() => void) | undefined;

    studioApi
      .health()
      .then((h) => {
        if (!active) return;
        setHealth(h);
        unsubscribe = studioApi.subscribeJobEvents((ev) => setLatestJobEvent(ev));
      })
      .catch(() => {
        if (active) setHealth(null);
      });

    studioApi
      .listProjects()
      .then((list) => {
        if (!active) return;
        setProjects(list);
        if (list.length > 0) setSelectedProjectId(list[0].id);
      })
      .catch(() => {
        // Standalone preview mode when motivebox-server is offline
      });

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [route]);

  if (route === "home") {
    return (
      <HomePage
        themePreference={theme.preference}
        resolvedTheme={theme.resolvedTheme}
        onCycleTheme={theme.cyclePreference}
        onOpenStudio={() => navigate("/studio")}
      />
    );
  }

  const handleIdentityDocumentChange = (next: SceneDocumentV1) => {
    history.push(next);
    setIdentityBaselineStyle(next.style_tokens);
  };

  const navItems: Array<{ id: StudioTab; label: string; shortLabel: string; icon: React.ReactNode }> = [
    {
      id: "timeline",
      label: "Studio Canvas",
      shortLabel: "Canvas",
      icon: <FilmStrip size={18} weight="regular" />,
    },
    {
      id: "story",
      label: "Story & Voice",
      shortLabel: "Story",
      icon: <Waveform size={18} weight="regular" />,
    },
    {
      id: "identity",
      label: "Identity & Cast",
      shortLabel: "Identity",
      icon: <Palette size={18} weight="regular" />,
    },
    {
      id: "costs",
      label: "Activity & Costs",
      shortLabel: "Costs",
      icon: <Receipt size={18} weight="regular" />,
    },
  ];

  const liveProjectId = selectedProjectId === "local-starter" ? null : selectedProjectId;

  const jobBadgeLabel = latestJobEvent
    ? `${latestJobEvent.stage}: ${latestJobEvent.status} (${latestJobEvent.progress_pct}%)`
    : health
      ? `Local · ${health.mode}`
      : "Preview Mode";

  return (
    <div className="mb-app-shell flex min-h-screen bg-canvas text-ink">
      {/* Left Dedicated Studio Navigation Sidebar (Desktop >= lg) */}
      <aside
        aria-label="Studio sidebar"
        className="mb-app-sidebar hidden w-[204px] shrink-0 flex-col justify-between border-r border-line bg-surface p-3 lg:flex"
      >
        <div>
          <a
            href="/"
            title="Back to MOTIVEBOX Homepage"
            onClick={(e) => {
              e.preventDefault();
              navigate("/");
            }}
            className="flex h-11 items-center gap-2.5 rounded-xl px-2 text-ink no-underline transition-colors hover:bg-elevated"
          >
            <BrandMark size={20} />
            <span className="text-[13px] font-bold tracking-[0.06em] text-ink">MOTIVEBOX</span>
          </a>

          <nav aria-label="Studio workspaces" className="mt-4 flex flex-col gap-1">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? "page" : undefined}
                  onClick={() => setActiveTab(item.id)}
                  className={`flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-xs font-medium transition-colors duration-200 ${
                    active
                      ? "bg-accent-soft text-accent"
                      : "text-ink-secondary hover:bg-elevated hover:text-ink"
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Plan Card & 3-Way Theme Switcher (Light / Dark / System) */}
        <div className="space-y-3">
          <div className="mb-featured-panel rounded-xl border border-line-strong p-3">
            <p className="text-xs font-semibold text-ink">Studio Pass</p>
            <p className="mt-1 text-[11px] leading-relaxed text-ink-secondary">
              BYOK keys, permanent storage, and multi-channel workspaces.
            </p>
            <button
              type="button"
              onClick={() => setActiveTab("costs")}
              className="mt-2.5 text-[11px] font-semibold text-accent hover:underline"
            >
              View plan & usage
            </button>
          </div>

          <div
            role="radiogroup"
            aria-label="Color theme"
            className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-inset p-1"
          >
            {(
              [
                { id: "light", label: "Light", icon: <Sun size={14} /> },
                { id: "dark", label: "Dark", icon: <Moon size={14} /> },
                { id: "system", label: "System", icon: <Desktop size={14} /> },
              ] as Array<{ id: ThemePreference; label: string; icon: React.ReactNode }>
            ).map((opt) => {
              const active = theme.preference === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  title={`Theme: ${opt.label}`}
                  onClick={() => theme.setPreference(opt.id)}
                  className={`flex h-8 items-center justify-center rounded-lg text-xs transition-colors ${
                    active
                      ? "bg-surface text-accent shadow-xs"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  {opt.icon}
                </button>
              );
            })}
          </div>
        </div>
      </aside>

      {/* Main Workspace Column */}
      <div className="mb-app-main flex min-w-0 flex-1 flex-col">
        {/* Top Workspace Breadcrumb Header */}
        <header className="mb-app-topbar sticky top-0 z-40 border-b border-line bg-surface">
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 md:h-[54px] md:flex-nowrap md:px-5 md:py-0">
            {/* Breadcrumb: My Workspace > Project Selector */}
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <a
                href="/"
                title="Back to MOTIVEBOX Homepage"
                onClick={(e) => {
                  e.preventDefault();
                  navigate("/");
                }}
                className="inline-flex min-h-[40px] shrink-0 items-center gap-2 text-ink no-underline lg:hidden"
              >
                <BrandMark size={18} />
              </a>

              <span className="hidden text-xs font-medium text-ink-muted sm:inline">
                My Workspace
              </span>
              <CaretRight size={12} className="hidden text-ink-muted sm:inline" />

              <select
                aria-label="Active project"
                className="h-9 min-w-0 flex-1 rounded-lg border border-line bg-inset px-2.5 text-xs font-semibold text-ink focus:border-accent md:h-8 md:w-52 md:flex-initial"
                value={selectedProjectId}
                onChange={(e) => setSelectedProjectId(e.target.value)}
              >
                {projects.length === 0 ? (
                  <option value="local-starter">Project Aurora (Starter)</option>
                ) : (
                  projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))
                )}
              </select>
            </div>

            {/* Right Workspace Controls: Undo/Redo, Generation Status, Mobile Theme */}
            <div className="flex shrink-0 items-center gap-2">
              <div className="hidden items-center gap-1 rounded-lg border border-line bg-inset p-0.5 sm:inline-flex">
                <button
                  type="button"
                  onClick={history.undo}
                  disabled={!history.canUndo}
                  aria-label="Undo"
                  title="Undo (Cmd+Z)"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md text-ink-secondary hover:bg-surface hover:text-ink disabled:opacity-35"
                >
                  <ArrowCounterClockwise size={14} />
                </button>
                <button
                  type="button"
                  onClick={history.redo}
                  disabled={!history.canRedo}
                  aria-label="Redo"
                  title="Redo (Cmd+Shift+Z)"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md text-ink-secondary hover:bg-surface hover:text-ink disabled:opacity-35"
                >
                  <ArrowClockwise size={14} />
                </button>
              </div>

              <div
                className="hidden items-center gap-2 rounded-full border border-line bg-inset px-3 py-1 font-mono text-[11px] text-ink-secondary sm:inline-flex"
                title={jobBadgeLabel}
              >
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 rounded-full ${
                    latestJobEvent?.status === "failed"
                      ? "bg-err"
                      : latestJobEvent?.status === "running"
                        ? "bg-accent"
                        : health
                          ? "bg-ok"
                          : "bg-ink-muted"
                  }`}
                />
                <span className="max-w-[160px] truncate">{jobBadgeLabel}</span>
              </div>

              <button
                type="button"
                aria-label={`Cycle theme (${theme.preference})`}
                onClick={theme.cyclePreference}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-line bg-inset text-ink-secondary hover:border-line-strong hover:text-ink lg:hidden"
              >
                {theme.preference === "system" ? (
                  <Desktop size={16} />
                ) : theme.resolvedTheme === "dark" ? (
                  <Sun size={16} />
                ) : (
                  <Moon size={16} />
                )}
              </button>
            </div>
          </div>

          {/* Mobile/Tablet Horizontal Workspace Tabs (< lg) */}
          <nav
            aria-label="Studio workspaces"
            className="grid grid-cols-4 gap-1 border-t border-line px-2 py-1.5 lg:hidden"
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? "page" : undefined}
                  onClick={() => setActiveTab(item.id)}
                  className={`flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-lg text-[11px] font-medium transition-colors ${
                    active
                      ? "bg-accent-soft text-accent"
                      : "text-ink-secondary hover:bg-elevated hover:text-ink"
                  }`}
                >
                  {item.icon}
                  <span>{item.shortLabel}</span>
                </button>
              );
            })}
          </nav>
        </header>

        {/* Active Creative Workspace */}
        <main className="flex min-h-0 flex-1 flex-col">
          {activeTab === "timeline" ? (
            <TimelineStudio
              document={history.document}
              onChangeDocument={history.push}
              canUndo={history.canUndo}
              canRedo={history.canRedo}
              onUndo={history.undo}
              onRedo={history.redo}
              identityBaselineStyle={identityBaselineStyle}
              onPromoteStyleToIdentity={setIdentityBaselineStyle}
              assetUrls={DEFAULT_BGM_ASSET_URLS}
              serverOnline={Boolean(health)}
              activeVideoId={null}
              latestJobEvent={latestJobEvent}
            />
          ) : activeTab === "story" ? (
            <StoryVoiceWorkspace
              serverOnline={Boolean(health)}
              activeVideoId={null}
              document={history.document}
              onJumpToTimeline={() => setActiveTab("timeline")}
            />
          ) : activeTab === "identity" ? (
            <IdentityWorkspace
              document={history.document}
              onChangeDocument={handleIdentityDocumentChange}
              serverOnline={Boolean(health)}
              projectId={liveProjectId}
            />
          ) : (
            <CostsWorkspace serverOnline={Boolean(health)} />
          )}
        </main>
      </div>
    </div>
  );
};
