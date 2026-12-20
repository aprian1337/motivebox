import React, { useCallback, useEffect, useState } from "react";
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

const THEME_OPTIONS: Array<{
  id: ThemePreference;
  label: string;
  icon: React.ReactNode;
}> = [
  { id: "light", label: "Light", icon: <Sun size={14} aria-hidden="true" /> },
  { id: "dark", label: "Dark", icon: <Moon size={14} aria-hidden="true" /> },
  { id: "system", label: "System", icon: <Desktop size={14} aria-hidden="true" /> },
];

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
        ? "Motivebox Studio — Explainer production workspace"
        : "Motivebox — Explainer production, end to end.";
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

  const navItems: Array<{
    id: StudioTab;
    label: string;
    shortLabel: string;
    icon: React.ReactNode;
  }> = [
    {
      id: "timeline",
      label: "Studio Canvas",
      shortLabel: "Canvas",
      icon: <FilmStrip size={18} weight="regular" aria-hidden="true" />,
    },
    {
      id: "story",
      label: "Story & Voice",
      shortLabel: "Story",
      icon: <Waveform size={18} weight="regular" aria-hidden="true" />,
    },
    {
      id: "identity",
      label: "Identity & Cast",
      shortLabel: "Identity",
      icon: <Palette size={18} weight="regular" aria-hidden="true" />,
    },
    {
      id: "costs",
      label: "Activity & Costs",
      shortLabel: "Costs",
      icon: <Receipt size={18} weight="regular" aria-hidden="true" />,
    },
  ];

  const activeWorkspace = navItems.find((item) => item.id === activeTab) ?? navItems[0];
  const liveProjectId = selectedProjectId === "local-starter" ? null : selectedProjectId;
  const jobBadgeLabel = latestJobEvent
    ? `${latestJobEvent.stage}: ${latestJobEvent.status} (${latestJobEvent.progress_pct}%)`
    : health
      ? `Local · ${health.mode}`
      : "Preview Mode";

  return (
    <div className="mb-app-shell flex min-h-screen bg-canvas text-ink">
      <a
        href="#studio-workspace"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[70] focus:bg-surface focus:px-4 focus:py-3 focus:text-ink"
      >
        Skip to workspace
      </a>

      <aside aria-label="Studio navigation" className="mb-app-sidebar hidden lg:flex">
        <div className="mb-sidebar-main">
          <a
            href="/"
            title="Back to Motivebox homepage"
            onClick={(e) => {
              e.preventDefault();
              navigate("/");
            }}
            className="mb-sidebar-brand"
          >
            <BrandMark size={22} />
            <span>MOTIVEBOX</span>
          </a>

          <div className="mb-sidebar-product">
            <span className="mb-sidebar-kicker">CREATIVE WORKSPACE</span>
            <span className="mb-sidebar-product-name">Studio</span>
          </div>

          <nav aria-label="Studio workspaces" className="mb-sidebar-nav">
            <span className="mb-sidebar-section-label">WORKSPACES</span>
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? "page" : undefined}
                  onClick={() => setActiveTab(item.id)}
                  className="mb-sidebar-nav-item"
                  data-active={active}
                >
                  <span className="mb-sidebar-nav-icon">{item.icon}</span>
                  <span className="mb-sidebar-nav-label">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="mb-sidebar-footer">
          <div className="mb-sidebar-session" data-connected={Boolean(health)}>
            <span className="mb-sidebar-session-dot" aria-hidden="true" />
            <div className="mb-sidebar-session-copy">
              <span className="mb-sidebar-session-label">
                {health ? "LOCAL SERVER" : "PREVIEW MODE"}
              </span>
              <span className="mb-sidebar-session-detail">
                {health ? `Connected · ${health.mode}` : "Connect a server to run jobs"}
              </span>
            </div>
          </div>

          <div role="radiogroup" aria-label="Color theme" className="mb-sidebar-theme">
            {THEME_OPTIONS.map((option) => {
              const active = theme.preference === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-label={option.label}
                  aria-checked={active}
                  title={`Theme: ${option.label}`}
                  onClick={() => theme.setPreference(option.id)}
                  data-active={active}
                >
                  {option.icon}
                  <span>{option.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </aside>

      <div className="mb-app-main flex min-w-0 flex-1 flex-col">
        <header className="mb-app-topbar sticky top-0 z-40">
          <div className="mb-app-topbar-inner">
            <div className="mb-topbar-location">
              <a
                href="/"
                title="Back to Motivebox homepage"
                onClick={(e) => {
                  e.preventDefault();
                  navigate("/");
                }}
                className="mb-topbar-mobile-brand lg:hidden"
              >
                <BrandMark size={19} />
              </a>
              <span className="mb-topbar-kicker">STUDIO</span>
              <span className="mb-topbar-divider" aria-hidden="true">/</span>
              <strong>{activeWorkspace.label}</strong>
            </div>

            <label className="mb-topbar-project">
              <span className="sr-only">Active project</span>
              <select
                aria-label="Active project"
                value={selectedProjectId}
                onChange={(e) => setSelectedProjectId(e.target.value)}
              >
                {projects.length === 0 ? (
                  <option value="local-starter">Project Aurora (Starter)</option>
                ) : (
                  projects.map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.name}
                    </option>
                  ))
                )}
              </select>
            </label>

            <div className="mb-topbar-actions">
              <div className="mb-topbar-history" role="group" aria-label="Edit history">
                <button
                  type="button"
                  onClick={history.undo}
                  disabled={!history.canUndo}
                  aria-label="Undo"
                  title="Undo (Cmd+Z)"
                >
                  <ArrowCounterClockwise size={15} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={history.redo}
                  disabled={!history.canRedo}
                  aria-label="Redo"
                  title="Redo (Cmd+Shift+Z)"
                >
                  <ArrowClockwise size={15} aria-hidden="true" />
                </button>
              </div>

              <div className="mb-topbar-status" title={jobBadgeLabel}>
                <span
                  className="mb-topbar-status-dot"
                  data-state={
                    latestJobEvent?.status === "failed"
                      ? "error"
                      : latestJobEvent?.status === "running"
                        ? "running"
                        : health
                          ? "connected"
                          : "preview"
                  }
                  aria-hidden="true"
                />
                <span>{jobBadgeLabel}</span>
              </div>

              <button
                type="button"
                aria-label={`Cycle theme (${theme.preference})`}
                onClick={theme.cyclePreference}
                className="mb-topbar-mobile-theme lg:hidden"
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

          <nav aria-label="Studio workspaces" className="mb-mobile-workspace-nav lg:hidden">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? "page" : undefined}
                  onClick={() => setActiveTab(item.id)}
                  data-active={active}
                >
                  {item.icon}
                  <span>{item.shortLabel}</span>
                </button>
              );
            })}
          </nav>
        </header>

        <main id="studio-workspace" className="flex min-h-0 flex-1 flex-col">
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
