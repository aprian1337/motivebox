import React, { Suspense, lazy, useCallback, useEffect, useState } from "react";
import { useTheme } from "./lib/useTheme.js";
import { HomePage } from "./pages/HomePage.js";

const StudioApp = lazy(() => import("./StudioApp.js").then((m) => ({ default: m.StudioApp })));

type AppRoute = "home" | "studio";

function resolveRoute(pathname: string): AppRoute {
  return pathname === "/studio" || pathname.startsWith("/studio/") ? "studio" : "home";
}

export const App: React.FC = () => {
  const [route, setRoute] = useState<AppRoute>(() => resolveRoute(window.location.pathname));
  const theme = useTheme();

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
      resolvedTheme={theme.resolved}
      onToggleTheme={theme.toggle}
      onOpenStudio={() => navigate("/studio")}
    />
  ) : (
    <Suspense fallback={null}>
      <StudioApp theme={theme} onOpenHome={() => navigate("/")} />
    </Suspense>
  );
};
