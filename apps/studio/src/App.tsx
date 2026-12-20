import React, { useCallback, useEffect, useState } from "react";
import * as Tabs from "@radix-ui/react-tabs";
import {
  AudioWaveform,
  Layers,
  Moon,
  Receipt,
  SlidersHorizontal,
  Sun,
} from "lucide-react";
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
        ? "Motivebox Studio: Animated Storytelling Workstation"
        : "Motivebox: A home for creative possibilities.";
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

  const navItems: Array<{ id: StudioTab; label: string; shortLabel: string; icon: React.ReactNode }> = [
    {
      id: "timeline",
      label: "Timeline Studio",
      shortLabel: "Timeline",
      icon: <Layers size={15} strokeWidth={1.75} />,
    },
    {
      id: "story",
      label: "Story & Voice",
      shortLabel: "Story",
      icon: <AudioWaveform size={15} strokeWidth={1.75} />,
    },
    {
      id: "identity",
      label: "Identity & Cast",
      shortLabel: "Identity",
      icon: <SlidersHorizontal size={15} strokeWidth={1.75} />,
    },
    {
      id: "costs",
      label: "Costs",
      shortLabel: "Costs",
      icon: <Receipt size={15} strokeWidth={1.75} />,
    },
  ];

  const liveProjectId = selectedProjectId === "local-starter" ? null : selectedProjectId;

  return (
    <Tabs.Root
      value={activeTab}
      onValueChange={(val) => setActiveTab(val as StudioTab)}
      className="flex min-h-screen flex-col bg-canvas text-ink"
    >
      <header className="sticky top-0 z-40 border-b border-line bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 md:h-[52px] md:flex-nowrap md:px-4 md:py-0">
          {/* Left: Brand + Project Switcher */}
          <div className="flex min-w-0 flex-1 items-center gap-2.5 md:flex-initial">
            <a
              href="/"
              title="Back to Motivebox Homepage"
              onClick={(e) => {
                e.preventDefault();
                navigate("/");
              }}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-2 text-ink no-underline md:min-h-[32px]"
            >
              <BrandMark size={20} />
              <span className="font-display text-sm font-semibold tracking-[-0.02em]">
                Motivebox{" "}
                <span className="hidden font-normal text-ink-muted sm:inline">Studio</span>
              </span>
            </a>

            <span aria-hidden="true" className="hidden h-4 w-px bg-line-strong sm:block" />

            <select
              aria-label="Active project"
              className="h-9 min-w-0 flex-1 rounded-md border border-line bg-inset px-2.5 text-xs font-medium text-ink focus:border-accent md:h-8 md:w-48 md:flex-initial"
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

          {/* Center: Radix UI Accessible Workspace Tabs */}
          <Tabs.List
            aria-label="Studio workspaces"
            className="order-3 grid w-full grid-cols-4 gap-1 border-t border-line pt-2 md:order-2 md:flex md:w-auto md:items-center md:border-none md:pt-0"
          >
            {navItems.map((item) => (
              <Tabs.Trigger
                key={item.id}
                value={item.id}
                className="inline-flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-md px-2 text-[11px] font-medium text-ink-secondary transition-colors duration-150 hover:bg-elevated hover:text-ink data-[state=active]:bg-accent-soft data-[state=active]:text-accent md:min-h-[32px] md:flex-row md:gap-1.5 md:px-3 md:text-xs"
              >
                {item.icon}
                <span className="hidden sm:inline">{item.label}</span>
                <span className="sm:hidden">{item.shortLabel}</span>
              </Tabs.Trigger>
            ))}
          </Tabs.List>

          {/* Right: Runtime Status + Theme Toggle */}
          <div className="order-2 flex shrink-0 items-center gap-2 md:order-3">
            <div
              className="hidden items-center gap-2 rounded-md border border-line bg-inset px-2.5 py-1 font-mono text-[11px] text-ink-secondary sm:inline-flex"
              title={
                health
                  ? `Connected to local server (${health.mode})`
                  : "Preview Mode: local server offline"
              }
            >
              <span
                aria-hidden="true"
                className={`h-2 w-2 rounded-full ${health ? "bg-ok" : "bg-ink-muted"}`}
              />
              <span>{health ? `Local · ${health.mode}` : "Preview Mode"}</span>
            </div>

            <button
              type="button"
              aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
              onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
              className="inline-flex h-11 w-11 items-center justify-center rounded-md border border-line bg-inset text-ink-secondary transition-colors duration-150 hover:border-line-strong hover:text-ink md:h-8 md:w-8"
            >
              {theme === "dark" ? (
                <Sun size={15} strokeWidth={1.75} />
              ) : (
                <Moon size={15} strokeWidth={1.75} />
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="flex min-h-0 flex-1 flex-col">
        <Tabs.Content value="timeline" className="flex min-h-0 flex-1 flex-col outline-none">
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
        </Tabs.Content>

        <Tabs.Content value="story" className="flex min-h-0 flex-1 flex-col outline-none">
          <StoryVoiceWorkspace
            serverOnline={Boolean(health)}
            activeVideoId={null}
            document={history.document}
            onJumpToTimeline={() => setActiveTab("timeline")}
          />
        </Tabs.Content>

        <Tabs.Content value="identity" className="flex min-h-0 flex-1 flex-col outline-none">
          <IdentityWorkspace
            document={history.document}
            onChangeDocument={handleIdentityDocumentChange}
            serverOnline={Boolean(health)}
            projectId={liveProjectId}
          />
        </Tabs.Content>

        <Tabs.Content value="costs" className="flex min-h-0 flex-1 flex-col outline-none">
          <CostsWorkspace serverOnline={Boolean(health)} />
        </Tabs.Content>
      </main>
    </Tabs.Root>
  );
};
