import React, { useCallback, useEffect, useState } from "react";
import { useThemePreference } from "./lib/useTheme.js";
import { HomePage } from "./pages/HomePage.js";
import { StudioApp } from "./StudioApp.js";

type AppRoute = "home" | "studio";

function resolveRoute(pathname: string): AppRoute {
  return pathname === "/studio" || pathname.startsWith("/studio/") ? "studio" : "home";
}

export const App: React.FC = () => {
  const [route, setRoute] = useState<AppRoute>(() => resolveRoute(window.location.pathname));
  const theme = useThemePreference();

  const navigate = useCallback((nextPath: "/" | "/studio") => {
    if (window.location.pathname !== nextPath) window.history.pushState(null, "", nextPath);
    setRoute(resolveRoute(nextPath));
    window.scrollTo({ top: 0, behavior: "instant" });
  }, []);

  useEffect(() => {
    const onPopState = () => setRoute(resolveRoute(window.location.pathname));
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    document.title = route === "studio" ? "Studio | MOTIVEBOX" : "MOTIVEBOX: Make ideas move.";
  }, [route]);

  return route === "home" ? (
    <HomePage
      themePreference={theme.preference}
      resolvedTheme={theme.resolvedTheme}
      onCycleTheme={theme.cyclePreference}
      onOpenStudio={() => navigate("/studio")}
    />
  ) : (
    <StudioApp theme={theme} onOpenHome={() => navigate("/")} />
  );
};
