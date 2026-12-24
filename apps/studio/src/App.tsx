import React, { Suspense, lazy, useCallback, useEffect, useState } from "react";
import { useTheme } from "@motivebox/ui";
import { HomePage } from "./pages/HomePage.js";

const StudioApp = lazy(() => import("./StudioApp.js").then((m) => ({ default: m.StudioApp })));

const WelcomePage = lazy(() =>
  import("./pages/WelcomePage.js").then((m) => ({ default: m.WelcomePage }))
);

type AppRoute = "home" | "studio" | "welcome";

function resolveRoute(pathname: string): AppRoute {
  if (pathname.startsWith("/welcome/")) return "welcome";
  // Emails lead to /billing.
  if (pathname === "/billing") return "studio";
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
    document.title = {
      studio: "Studio | MOTIVEBOX",
      welcome: "Welcome | MOTIVEBOX",
      home: "MOTIVEBOX: Make ideas move.",
    }[route];
  }, [route]);

  return route === "home" ? (
    <HomePage
      resolvedTheme={theme.resolved}
      onToggleTheme={theme.toggle}
      onOpenStudio={() => navigate("/studio")}
    />
  ) : route === "welcome" ? (
    <Suspense fallback={null}>
      <WelcomePage
        token={window.location.pathname.split("/")[2] ?? ""}
        // Replaces the page, so the used link is not in the history.
        onDone={() => window.location.replace("/studio")}
      />
    </Suspense>
  ) : (
    <Suspense fallback={null}>
      <StudioApp theme={theme} onOpenHome={() => navigate("/")} />
    </Suspense>
  );
};
