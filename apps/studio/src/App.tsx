import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowClockwise,
  ArrowCounterClockwise,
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
  formatTimecode,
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
        ? "MOTIVEBOX Studio: Creative Production Workstation"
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

  const totalDurationMs = useMemo(
    () => history.document.scenes.reduce((sum, s) => sum + s.duration_ms, 0),
    [history.document.scenes]
  );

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

  const isHorizontal = history.document.canvas.width > history.document.canvas.height;

  const productionNav: Array<{
    id: StudioTab;
    code: string;
    label: string;
    shortLabel: string;
    meta: string;
    icon: React.ReactNode;
  }> = [
    {
      id: "timeline",
      code: "01",
      label: "Studio Canvas",
      shortLabel: "Canvas",
      meta: `${history.document.scenes.length} sc`,
      icon: <FilmStrip size={16} aria-hidden="true" />,
    },
    {
      id: "story",
      code: "02",
      label: "Story & Voice",
      shortLabel: "Story",
      meta: `${history.document.captions.words.length} w`,
      icon: <Waveform size={16} aria-hidden="true" />,
    },
    {
      id: "identity",
      code: "03",
      label: "Identity & Cast",
      shortLabel: "Identity",
      meta: "v1",
      icon: <Palette size={16} aria-hidden="true" />,
    },
  ];

  const operationsNav = {
    id: "costs" as StudioTab,
    code: "04",
    label: "Cost Ledger",
    shortLabel: "Costs",
    meta: health ? "live" : "local",
    icon: <Receipt size={16} aria-hidden="true" />,
  };

  const allNavItems = [...productionNav, operationsNav];
  const liveProjectId = selectedProjectId === "local-starter" ? null : selectedProjectId;

  const jobBadgeLabel = latestJobEvent
    ? `${latestJobEvent.stage}: ${latestJobEvent.status} (${latestJobEvent.progress_pct}%)`
    : health
      ? `Server · ${health.mode}`
      : "Preview Mode";

  return (
    <div className="flex min-h-screen bg-canvas text-ink">
      {/* Left Workstation Navigation Rail (Desktop >= lg, 204px per DESIGN.md §7) */}
      <aside
        aria-label="Studio navigation rail"
        className="hidden w-[204px] shrink-0 flex-col justify-between border-r border-line bg-surface lg:flex"
      >
        <div>
          <div className="flex h-12 items-center justify-between border-b border-line px-3.5">
            <a
              href="/"
              title="Return to MOTIVEBOX Homepage"
              onClick={(e) => {
                e.preventDefault();
                navigate("/");
              }}
              className="inline-flex items-center gap-2 text-ink no-underline"
            >
              <BrandMark size={18} />
              <span className="font-display text-xs font-semibold tracking-[0.06em] text-ink">
                MOTIVEBOX
              </span>
            </a>
            <span className="font-mono text-[10px] text-ink-muted">BAY</span>
          </div>

          <div className="px-2.5 pt-4">
            <p className="px-2 font-mono text-[10px] tracking-wider text-ink-muted">
              PRODUCTION
            </p>
            <nav aria-label="Production workspaces" className="mt-1.5 flex flex-col gap-0.5">
              {productionNav.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? "page" : undefined}
                    onClick={() => setActiveTab(item.id)}
                    className={`flex min-h-[38px] w-full items-center justify-between gap-2 rounded-sm px-2.5 text-left text-xs font-medium transition-colors ${
                      active
                        ? "bg-elevated text-ink shadow-[inset_2px_0_0_var(--mb-brand-primary)]"
                        : "text-ink-secondary hover:bg-elevated/60 hover:text-ink"
                    }`}
                  >
                    <span className="flex items-center gap-2 truncate">
                      {item.icon}
                      <span className="truncate">{item.label}</span>
                    </span>
                    <span className="mb-tabular font-mono text-[10px] text-ink-muted">
                      {item.meta}
                    </span>
                  </button>
                );
              })}
            </nav>

            <p className="mt-5 px-2 font-mono text-[10px] tracking-wider text-ink-muted">
              OPERATIONS
            </p>
            <div className="mt-1.5">
              <button
                type="button"
                aria-current={activeTab === operationsNav.id ? "page" : undefined}
                onClick={() => setActiveTab(operationsNav.id)}
                className={`flex min-h-[38px] w-full items-center justify-between gap-2 rounded-sm px-2.5 text-left text-xs font-medium transition-colors ${
                  activeTab === operationsNav.id
                    ? "bg-elevated text-ink shadow-[inset_2px_0_0_var(--mb-brand-primary)]"
                    : "text-ink-secondary hover:bg-elevated/60 hover:text-ink"
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  {operationsNav.icon}
                  <span className="truncate">{operationsNav.label}</span>
                </span>
                <span className="font-mono text-[10px] text-ink-muted">
                  {operationsNav.meta}
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* Bottom Rail Footer: Plan Context & 3-Way Theme Switch */}
        <div className="border-t border-line p-3 space-y-3">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-ink">Studio Pass</span>
              <span className="font-mono text-[10px] text-accent-text">BYOK</span>
            </div>
            <p className="mt-1 text-[11px] leading-snug text-ink-secondary">
              Permanent storage &amp; direct provider cost tracking.
            </p>
            <button
              type="button"
              onClick={() => setActiveTab("costs")}
              className="mt-2 text-[11px] font-semibold text-accent-text underline decoration-line-strong underline-offset-4 hover:decoration-accent"
            >
              Inspect cost ledger
            </button>
          </div>

          <div
            role="radiogroup"
            aria-label="Color theme"
            className="grid grid-cols-3 gap-1 rounded border border-line bg-inset p-1"
          >
            {(
              [
                { id: "light", label: "Light", icon: <Sun size={14} aria-hidden="true" /> },
                { id: "dark", label: "Dark", icon: <Moon size={14} aria-hidden="true" /> },
                { id: "system", label: "System", icon: <Desktop size={14} aria-hidden="true" /> },
              ] as Array<{ id: ThemePreference; label: string; icon: React.ReactNode }>
            ).map((opt) => {
              const active = theme.preference === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  aria-label={`Theme: ${opt.label}`}
                  title={`Theme: ${opt.label}`}
                  onClick={() => theme.setPreference(opt.id)}
                  className={`flex h-7 items-center justify-center rounded-sm text-xs transition-colors ${
                    active
                      ? "bg-surface text-accent-text font-semibold"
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

      {/* Main Workstation Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Workstation Bar (48px desktop datum) */}
        <header className="sticky top-0 z-40 border-b border-line bg-surface">
          <div className="flex min-h-[48px] flex-wrap items-center justify-between gap-2 px-3 py-1.5 md:flex-nowrap md:px-4 md:py-0">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <a
                href="/"
                title="Return to MOTIVEBOX Homepage"
                onClick={(e) => {
                  e.preventDefault();
                  navigate("/");
                }}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border border-line bg-inset text-ink no-underline lg:hidden"
              >
                <BrandMark size={17} />
              </a>

              <span className="hidden font-mono text-[11px] text-ink-muted sm:inline">
                PROJECT /
              </span>

              <select
                aria-label="Active project"
                className="h-10 min-w-0 flex-1 rounded border border-line bg-inset px-2.5 text-xs font-semibold text-ink focus:border-accent md:h-8 md:max-w-[230px]"
                value={selectedProjectId}
                onChange={(e) => setSelectedProjectId(e.target.value)}
              >
                {projects.length === 0 ? (
                  <option value="local-starter">Body Science · DOMS Episode 01</option>
                ) : (
                  projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))
                )}
              </select>

              <span aria-hidden="true" className="hidden h-4 w-px bg-line xl:block" />

              <span className="mb-tabular hidden font-mono text-[11px] text-ink-muted xl:inline">
                {history.document.scenes.length} scenes · {formatTimecode(totalDurationMs)} ·{" "}
                {isHorizontal ? "16:9" : "9:16"} · {history.document.canvas.fps} FPS
              </span>
            </div>

            {/* Right Controls: Undo/Redo, Live Pipeline Telemetry, Mobile Theme */}
            <div className="flex shrink-0 items-center gap-2">
              <div
                role="group"
                aria-label="Document history"
                className="hidden items-center gap-0.5 rounded border border-line bg-inset p-0.5 sm:inline-flex"
              >
                <button
                  type="button"
                  onClick={history.undo}
                  disabled={!history.canUndo}
                  aria-label="Undo"
                  title="Undo (Cmd+Z)"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-sm text-ink-secondary hover:bg-surface hover:text-ink disabled:opacity-35"
                >
                  <ArrowCounterClockwise size={14} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={history.redo}
                  disabled={!history.canRedo}
                  aria-label="Redo"
                  title="Redo (Cmd+Shift+Z)"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-sm text-ink-secondary hover:bg-surface hover:text-ink disabled:opacity-35"
                >
                  <ArrowClockwise size={14} aria-hidden="true" />
                </button>
              </div>

              <div
                className="hidden h-8 items-center gap-2 rounded-sm border border-line bg-inset px-2.5 font-mono text-[11px] text-ink-secondary sm:inline-flex"
                title={jobBadgeLabel}
              >
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 rounded-none ${
                    latestJobEvent?.status === "failed"
                      ? "bg-err"
                      : latestJobEvent?.status === "running"
                        ? "bg-accent"
                        : health
                          ? "bg-ok"
                          : "bg-ink-muted"
                  }`}
                />
                <span className="max-w-[168px] truncate">{jobBadgeLabel}</span>
              </div>

              <button
                type="button"
                aria-label={`Cycle theme (${theme.preference})`}
                onClick={theme.cyclePreference}
                className="inline-flex h-10 w-10 items-center justify-center rounded-sm border border-line bg-inset text-ink-secondary hover:border-line-strong hover:text-ink lg:hidden"
              >
                {theme.preference === "system" ? (
                  <Desktop size={16} aria-hidden="true" />
                ) : theme.resolvedTheme === "dark" ? (
                  <Sun size={16} aria-hidden="true" />
                ) : (
                  <Moon size={16} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {/* Tablet / Mobile Horizontal Workspace Switcher (< lg, 44px touch targets) */}
          <nav
            aria-label="Studio workspaces"
            className="grid grid-cols-4 divide-x divide-line border-t border-line bg-surface lg:hidden"
          >
            {allNavItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? "page" : undefined}
                  onClick={() => setActiveTab(item.id)}
                  className={`flex min-h-[44px] items-center justify-center gap-1.5 px-2 text-xs font-medium transition-colors ${
                    active
                      ? "bg-elevated text-ink shadow-[inset_0_-2px_0_var(--mb-brand-primary)]"
                      : "text-ink-secondary hover:bg-elevated/60 hover:text-ink"
                  }`}
                >
                  {item.icon}
                  <span className="truncate">{item.shortLabel}</span>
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
