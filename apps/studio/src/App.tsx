import React, { Suspense, lazy, useCallback, useEffect, useState } from "react";
import { nowOnPage, revealFrom, useTheme } from "@motivebox/ui";
import { HomePage } from "./pages/HomePage.js";
import { t } from "./lib/i18n.js";
import { isPublicSite } from "./lib/site.js";

const loadStudio = () => import("./StudioApp.js").then((m) => ({ default: m.StudioApp }));
const StudioApp = lazy(loadStudio);

const WelcomePage = lazy(() =>
  import("./pages/WelcomePage.js").then((m) => ({ default: m.WelcomePage }))
);

const ReviewPage = lazy(() =>
  import("./pages/ReviewPage.js").then((m) => ({ default: m.ReviewPage }))
);

const UnsubscribePage = lazy(() =>
  import("./pages/UnsubscribePage.js").then((m) => ({ default: m.UnsubscribePage }))
);

const DevelopersPage = lazy(() =>
  import("./pages/DevelopersPage.js").then((m) => ({ default: m.DevelopersPage }))
);

const LegalPage = lazy(() =>
  import("./pages/LegalPage.js").then((m) => ({ default: m.LegalPage }))
);

type AppRoute =
  "home" | "privacy" | "terms" | "developers" | "studio" | "welcome" | "review" | "unsubscribe";

function resolveRoute(pathname: string): AppRoute {
  if (pathname.startsWith("/welcome/")) return "welcome";
  if (pathname.startsWith("/review/")) return "review";
  if (pathname.startsWith("/unsubscribe/")) return "unsubscribe";
  if (pathname === "/developers") return "developers";
  if (pathname === "/privacy") return "privacy";
  if (pathname === "/terms") return "terms";
  // Emails lead to /billing.
  if (pathname === "/billing") return "studio";
  // The home page is for the public site. A server opens Studio at every other address.
  if (!isPublicSite) return "studio";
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

  /** Studio opens inside a box that grows out of the button, once it is loaded. */
  const openStudio = useCallback(
    async ({ currentTarget }: { currentTarget: Element }) => {
      // A failed load is shown by the page that needs it.
      await loadStudio().catch(() => undefined);
      revealFrom(
        currentTarget,
        nowOnPage(() => navigate("/studio"))
      );
    },
    [navigate]
  );

  useEffect(() => {
    const onPopState = () => setRoute(resolveRoute(window.location.pathname));
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    document.title = {
      studio: t("Studio | MOTIVEBOX"),
      welcome: t("Welcome | MOTIVEBOX"),
      review: t("Review | MOTIVEBOX"),
      unsubscribe: t("Emails | MOTIVEBOX"),
      developers: "API guide | MOTIVEBOX",
      privacy: `${t("Privacy")} | MOTIVEBOX`,
      terms: `${t("Terms")} | MOTIVEBOX`,
      home: t("MOTIVEBOX: Make ideas move."),
    }[route];
  }, [route]);

  return route === "home" ? (
    <HomePage
      resolvedTheme={theme.resolved}
      onToggleTheme={theme.toggle}
      onOpenStudio={(press) => void openStudio(press)}
    />
  ) : route === "welcome" ? (
    <Suspense fallback={null}>
      <WelcomePage
        token={window.location.pathname.split("/")[2] ?? ""}
        // Replaces the page, so the used link is not in the history.
        onDone={() => window.location.replace("/studio")}
      />
    </Suspense>
  ) : route === "review" ? (
    <Suspense fallback={null}>
      <ReviewPage token={window.location.pathname.split("/")[2] ?? ""} />
    </Suspense>
  ) : route === "unsubscribe" ? (
    <Suspense fallback={null}>
      <UnsubscribePage token={window.location.pathname.split("/")[2] ?? ""} />
    </Suspense>
  ) : route === "privacy" || route === "terms" ? (
    <Suspense fallback={null}>
      <LegalPage page={route} resolvedTheme={theme.resolved} onToggleTheme={theme.toggle} />
    </Suspense>
  ) : route === "developers" ? (
    <Suspense fallback={null}>
      <DevelopersPage resolvedTheme={theme.resolved} onToggleTheme={theme.toggle} />
    </Suspense>
  ) : (
    <Suspense fallback={null}>
      <StudioApp theme={theme} onOpenHome={isPublicSite ? () => navigate("/") : undefined} />
    </Suspense>
  );
};
