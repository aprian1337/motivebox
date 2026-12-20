import React, { useCallback, useEffect, useState } from "react";
import * as Tabs from "@radix-ui/react-tabs";
import {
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

  const handleOpenStudioFromHome = useCallback(
    (initialPrompt?: string) => {
      if (initialPrompt && initialPrompt.trim().length > 0) {
        const nextDoc: SceneDocumentV1 = {
          ...history.document,
          scenes: history.document.scenes.map((scene, idx) =>
            idx === 0
              ? {
                  ...scene,
                  overlay: {
                    ...scene.overlay,
                    headline: initialPrompt.trim(),
                  },
                }
              : scene
          ) as SceneDocumentV1["scenes"],
        };
        history.push(nextDoc);
      }
      setActiveTab("timeline");
      navigate("/studio");
    },
    [history, navigate]
  );

  useEffect(() => {
    const onPopState = () => setRoute(resolveRoute(window.location.pathname));
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    document.title =
      route === "studio"
        ? "Motivebox Studio: Editor Video Animasi"
        : "Motivebox: Studio Produksi Cerita Animasi";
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
        onOpenStudio={handleOpenStudioFromHome}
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
      label: "Timeline",
      shortLabel: "Timeline",
      icon: <FilmStrip size={18} weight="regular" />,
    },
    {
      id: "story",
      label: "Naskah & Suara",
      shortLabel: "Naskah",
      icon: <Waveform size={18} weight="regular" />,
    },
    {
      id: "identity",
      label: "Identitas & Cast",
      shortLabel: "Identitas",
      icon: <Palette size={18} weight="regular" />,
    },
    {
      id: "costs",
      label: "Biaya & Kredit",
      shortLabel: "Biaya",
      icon: <Receipt size={18} weight="regular" />,
    },
  ];

  const liveProjectId = selectedProjectId === "local-starter" ? null : selectedProjectId;

  return (
    <Tabs.Root
      value={activeTab}
      onValueChange={(val) => setActiveTab(val as StudioTab)}
      className="flex min-h-screen flex-col bg-canvas text-ink"
    >
      {/* Pro NLE Top Bar (52px desktop, flat #181818 surface) */}
      <header className="sticky top-0 z-40 border-b border-line bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 md:h-[52px] md:flex-nowrap md:px-4 md:py-0">
          {/* Left: Brand + Project Switcher */}
          <div className="flex min-w-0 flex-1 items-center gap-3 md:flex-initial">
            <a
              href="/"
              title="Kembali ke beranda Motivebox"
              onClick={(e) => {
                e.preventDefault();
                navigate("/");
              }}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-2 text-ink no-underline md:min-h-[32px]"
            >
              <BrandMark size={20} />
              <span className="title-4 font-semibold text-ink">
                Motivebox <span className="hidden font-normal text-ink-muted sm:inline">Studio</span>
              </span>
            </a>

            <span aria-hidden="true" className="hidden h-4 w-px bg-line-strong sm:block" />

            <select
              aria-label="Proyek aktif"
              className="caption-4 h-9 min-w-0 flex-1 rounded-lg border border-line bg-elevated px-2.5 text-ink focus:border-accent md:h-8 md:w-48 md:flex-initial"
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

          {/* Center: Workspace Switcher (Mobile grid / Desktop segmented bar) */}
          <Tabs.List
            aria-label="Ruang kerja Studio"
            className="order-3 grid w-full grid-cols-4 gap-1 border-t border-line pt-2 md:order-2 md:flex md:w-auto md:items-center md:rounded-lg md:border md:border-line md:bg-canvas md:p-1"
          >
            {navItems.map((item) => (
              <Tabs.Trigger
                key={item.id}
                value={item.id}
                className="caption-4 inline-flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-md px-2 text-ink-secondary transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:text-ink data-[state=active]:bg-elevated data-[state=active]:text-ink md:min-h-[30px] md:flex-row md:gap-1.5 md:px-3"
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
              className="caption-4 hidden items-center gap-2 rounded-lg border border-line bg-elevated px-2.5 py-1.5 font-mono text-ink-secondary sm:inline-flex"
              title={
                health
                  ? `Terhubung ke server lokal (${health.mode})`
                  : "Mode Pratinjau: server lokal offline"
              }
            >
              <span
                aria-hidden="true"
                className={`h-2 w-2 rounded-full ${health ? "bg-ok" : "bg-ink-muted"}`}
              />
              <span>{health ? `Lokal · ${health.mode}` : "Pratinjau"}</span>
            </div>

            <button
              type="button"
              aria-label={theme === "dark" ? "Ganti ke mode terang" : "Ganti ke mode gelap"}
              onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
              className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-line bg-elevated text-ink-secondary transition-colors duration-300 hover:border-line-strong hover:text-ink active:scale-[0.98] md:h-8 md:w-8"
            >
              {theme === "dark" ? <Sun size={16} weight="regular" /> : <Moon size={16} weight="regular" />}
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
