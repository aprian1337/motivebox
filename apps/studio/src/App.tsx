import React, { useEffect, useState } from "react";
import {
  AudioWaveform,
  Film,
  Layers,
  Moon,
  Receipt,
  SlidersHorizontal,
  Sun,
} from "lucide-react";
import { studioApi, type HealthResponse, type ProjectResponse } from "./lib/api.js";

export type StudioTab = "timeline" | "story" | "identity" | "costs";

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<StudioTab>("timeline");
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [projects, setProjects] = useState<ProjectResponse[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>("local-starter");

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  useEffect(() => {
    let active = true;
    studioApi
      .health()
      .then((h) => {
        if (active) setHealth(h);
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
        // Standalone preview mode when motivebox-server is not running
      });

    return () => {
      active = false;
    };
  }, []);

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

  return (
    <div className="mb-shell">
      <header className="mb-topbar">
        <div className="mb-brand-group">
          <div className="mb-brand-mark">
            <img src="/motivebox-symbol-color.svg" alt="Motivebox" />
            <span>
              Motivebox <span className="mb-brand-sub">Studio</span>
            </span>
          </div>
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
          <div className="mb-status-chip" title="Local server connection status">
            <span className="mb-status-dot" data-state={health ? "online" : "offline"} />
            <span className="mb-mono">{health ? `Local · ${health.mode}` : "Preview Mode"}</span>
          </div>

          <button
            type="button"
            className="mb-btn mb-btn-icon"
            aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
          >
            {theme === "dark" ? <Sun size={16} strokeWidth={1.75} /> : <Moon size={16} strokeWidth={1.75} />}
          </button>
        </div>
      </header>

      <main className="mb-workspace">
        <div className="mb-empty">
          <Film size={28} strokeWidth={1.5} />
          <div>Motivebox Studio shell initialized. Loading workspaces...</div>
        </div>
      </main>
    </div>
  );
};
