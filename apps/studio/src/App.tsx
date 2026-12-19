import React, { useCallback, useEffect, useState } from "react";
import {
  AudioWaveform,
  Layers,
  Moon,
  Receipt,
  SlidersHorizontal,
  Sun,
} from "lucide-react";
import type { SceneDocumentV1, StyleTokens } from "@motivebox/contracts";
import {
  studioApi,
  type HealthResponse,
  type JobProgressEvent,
  type ProjectResponse,
} from "./lib/api.js";
import { DEFAULT_BGM_ASSET_URLS } from "./lib/audioCatalog.js";
import { STARTER_SCENE_DOCUMENT } from "./lib/sampleProject.js";
import { useDocumentHistory } from "./lib/useDocumentHistory.js";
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
  const [theme, setTheme] = useState<"dark" | "light">("dark");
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
        ? "Motivebox Studio — Animated Storytelling Workstation"
        : "Motivebox — A home for creative possibilities.";
  }, [route]);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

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
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
        onOpenStudio={() => navigate("/studio")}
      />
    );
  }

  const handleIdentityDocumentChange = (next: SceneDocumentV1) => {
    history.push(next);
    setIdentityBaselineStyle(next.style_tokens);
  };

  const navItems: Array<{ id: StudioTab; label: string; icon: React.ReactNode }> = [
    { id: "timeline", label: "Timeline Studio", icon: <Layers size={15} strokeWidth={1.75} /> },
    { id: "story", label: "Story & Voice", icon: <AudioWaveform size={15} strokeWidth={1.75} /> },
    {
      id: "identity",
      label: "Identity & Cast",
      icon: <SlidersHorizontal size={15} strokeWidth={1.75} />,
    },
    { id: "costs", label: "Costs", icon: <Receipt size={15} strokeWidth={1.75} /> },
  ];

  const liveProjectId = selectedProjectId === "local-starter" ? null : selectedProjectId;

  return (
    <div className="mb-shell">
      <header className="mb-topbar">
        <div className="mb-brand-group">
          <a
            href="/"
            className="mb-brand-mark"
            style={{ textDecoration: "none" }}
            title="Back to Motivebox Homepage"
            onClick={(e) => {
              e.preventDefault();
              navigate("/");
            }}
          >
            <svg
              viewBox="0 0 64 64"
              width="22"
              height="22"
              fill="none"
              role="img"
              aria-label="Motivebox"
            >
              <path
                d="M18 8H42C44.2091 8 46 9.79086 46 12C46 14.2091 44.2091 16 42 16H20C17.7909 16 16 17.7909 16 20V42C16 44.2091 14.2091 46 12 46C9.79086 46 8 44.2091 8 42V18C8 12.4772 12.4772 8 18 8Z"
                fill="var(--mb-ink-primary)"
              />
              <path
                d="M56 22V46C56 51.5228 51.5228 56 46 56H22C19.7909 56 18 54.2091 18 52C18 49.7909 19.7909 48 22 48H44C46.2091 48 48 46.2091 48 44V22C48 19.7909 49.7909 18 52 18C54.2091 18 56 19.7909 56 22Z"
                fill="var(--mb-brand-primary)"
              />
              <rect x="24" y="24" width="16" height="16" rx="4.5" fill="var(--mb-brand-primary)" />
            </svg>
            <span className="mb-brand-wordmark">
              Motivebox <span className="mb-brand-sub">Studio</span>
            </span>
          </a>
          <div className="mb-divider-v" />
          <select
            aria-label="Active project"
            className="mb-project-select"
            value={selectedProjectId}
            onChange={(e) => setSelectedProjectId(e.target.value)}
          >
            {projects.length === 0 ? (
              <option value="local-starter">Sains Tubuh ID (Starter)</option>
            ) : (
              projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))
            )}
          </select>
        </div>

        <nav className="mb-nav-tabs" role="tablist" aria-label="Studio workspaces">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={activeTab === item.id}
              className="mb-nav-tab"
              onClick={() => setActiveTab(item.id)}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="mb-topbar-right">
          <div
            className="mb-status-chip"
            title={health ? `Connected to local server (${health.mode})` : "Preview Mode — local server offline"}
          >
            <span className="mb-status-dot" data-state={health ? "online" : "offline"} />
            <span className="mb-status-label">
              {health ? `Local · ${health.mode}` : "Preview Mode"}
            </span>
          </div>

          <button
            type="button"
            className="mb-btn mb-btn-icon"
            aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
          >
            {theme === "dark" ? (
              <Sun size={15} strokeWidth={1.75} />
            ) : (
              <Moon size={15} strokeWidth={1.75} />
            )}
          </button>
        </div>
      </header>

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
          projectId={liveProjectId}
          serverOnline={Boolean(health)}
          document={history.document}
          onChangeDocument={handleIdentityDocumentChange}
        />
      ) : (
        <CostsWorkspace serverOnline={Boolean(health)} />
      )}
    </div>
  );
};
