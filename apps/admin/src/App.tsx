import React, { useCallback, useEffect, useState } from "react";
import {
  Buildings,
  EnvelopeSimple,
  Gift,
  HandCoins,
  IdentificationBadge,
  ListChecks,
  MapTrifold,
  Moon,
  PlugsConnected,
  Pulse,
  QrCode,
  Scroll,
  ShieldWarning,
  SignOut,
  Sun,
  Wallet,
} from "@phosphor-icons/react";
import { Lockup, useTheme } from "@motivebox/ui";
import { adminApi, onSignedOut, type AdminSession } from "./api.js";
import { MoneyPage } from "./pages/MoneyPage.js";
import { PaymentsPage } from "./pages/PaymentsPage.js";
import { PayoutsPage } from "./pages/PayoutsPage.js";
import { PromotionsPage } from "./pages/PromotionsPage.js";
import { RefusedPage } from "./pages/RefusedPage.js";
import { RoadmapPage } from "./pages/RoadmapPage.js";
import { ServicesPage } from "./pages/ServicesPage.js";
import { AuditPage } from "./pages/AuditPage.js";
import { GooglePage } from "./pages/GooglePage.js";
import { InvitesPage } from "./pages/InvitesPage.js";
import { JobsPage } from "./pages/JobsPage.js";
import { OperatorsPage } from "./pages/OperatorsPage.js";
import { OverviewPage } from "./pages/OverviewPage.js";
import { NewPassword, SignIn } from "./pages/SignIn.js";
import { ModelsPage } from "./pages/ModelsPage.js";
import { SettingsPage, isService } from "./pages/SettingsPage.js";
import { TelegramPage } from "./pages/TelegramPage.js";
import { WorkspacesPage } from "./pages/WorkspacesPage.js";

const PAGES = [
  { id: "overview", label: "Overview", icon: Pulse },
  { id: "workspaces", label: "Workspaces", icon: Buildings },
  { id: "invitations", label: "Invitations", icon: EnvelopeSimple },
  { id: "jobs", label: "Jobs", icon: ListChecks },
  { id: "refused", label: "Refused texts", icon: ShieldWarning },
  { id: "payments", label: "Payments", icon: QrCode },
  { id: "payouts", label: "Payouts", icon: HandCoins },
  { id: "promotions", label: "Promotions", icon: Gift },
  { id: "money", label: "Money", icon: Wallet },
  { id: "services", label: "Services", icon: PlugsConnected },
  { id: "audit", label: "Audit log", icon: Scroll },
  { id: "operators", label: "Operators", icon: IdentificationBadge },
  { id: "roadmap", label: "Roadmap", icon: MapTrifold },
];
const SIGNED_OUT: AdminSession = { step: "signed_out", email: null, role: null };

/** The address is `/page` or `/page/detail`, so every screen can be linked and reloaded. */
function usePath() {
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => {
    const onPop = () => setPath(window.location.pathname);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const go = useCallback((next: string) => {
    window.history.pushState(null, "", next);
    setPath(window.location.pathname);
    window.scrollTo({ top: 0 });
  }, []);
  const [, page = "", detail = null] = path.split("/");
  return { page: page || "overview", detail: detail as string | null, go };
}

export const App: React.FC = () => {
  const theme = useTheme();
  const { page, detail, go } = usePath();
  const [session, setSession] = useState<AdminSession | null>(null);
  const [offline, setOffline] = useState(false);

  const load = useCallback(() => {
    setOffline(false);
    adminApi.session().then(setSession, () => setOffline(true));
  }, []);
  useEffect(() => {
    load();
    onSignedOut(() => setSession(SIGNED_OUT));
  }, [load]);

  if ((page === "setup" || page === "reset") && detail) {
    return (
      <NewPassword
        token={detail}
        first={page === "setup"}
        onNext={(next) => {
          window.history.replaceState(null, "", "/");
          go("/overview");
          setSession(next);
        }}
      />
    );
  }
  if (!session) {
    return (
      <div className="grid min-h-dvh place-content-center gap-4 px-5 text-center">
        <p role={offline ? "alert" : "status"} className="text-ink-secondary">
          {offline ? "The Motivebox server does not answer." : "Opening..."}
        </p>
        {offline ? (
          <button type="button" className="mb-btn mb-btn-primary" onClick={load}>
            Try again
          </button>
        ) : null}
      </div>
    );
  }
  if (session.step !== "ready") return <SignIn step={session.step} onNext={setSession} />;

  const role = session.role ?? "";
  const operates = role === "super_admin" || role === "ops";
  const paysOut = role === "super_admin" || role === "finance";
  const seesMoney = operates || paysOut;
  const pages = PAGES.filter(
    ({ id }) =>
      (id !== "operators" || role === "super_admin") &&
      (id !== "money" || seesMoney) &&
      (id !== "payouts" || paysOut)
  );

  const actions = (
    <div className="flex">
      <button
        type="button"
        className="mb-icon-btn"
        aria-label={theme.resolved === "dark" ? "Use light theme" : "Use dark theme"}
        onClick={theme.toggle}
      >
        {theme.resolved === "dark" ? <Sun size={18} /> : <Moon size={18} />}
      </button>
      <button
        type="button"
        className="mb-icon-btn"
        aria-label={`Sign out ${session.email ?? ""}`}
        title="Sign out"
        onClick={() => void adminApi.logout().then(() => setSession(SIGNED_OUT))}
      >
        <SignOut size={18} />
      </button>
    </div>
  );

  return (
    <div className="flex min-h-dvh flex-col lg:flex-row">
      <aside className="flex shrink-0 flex-col gap-3 border-line px-4 pt-4 max-lg:border-b lg:sticky lg:top-0 lg:h-dvh lg:w-[264px] lg:gap-6 lg:border-r lg:p-5">
        <div className="flex items-center justify-between">
          <Lockup product="Admin" />
          <div className="lg:hidden">{actions}</div>
        </div>
        <nav
          aria-label="Admin"
          className="flex gap-1 max-lg:-mx-4 max-lg:overflow-x-auto max-lg:px-4 max-lg:pb-2 lg:flex-col"
        >
          {pages.map(({ id, label, icon: Icon }) => (
            <a
              key={id}
              href={`/${id}`}
              aria-current={page === id ? "page" : undefined}
              className="mb-nav-item whitespace-nowrap max-lg:w-auto"
              ref={(el) => {
                if (page === id) el?.scrollIntoView({ block: "nearest", inline: "nearest" });
              }}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey) return;
                e.preventDefault();
                go(`/${id}`);
              }}
            >
              <Icon
                size={20}
                weight={page === id ? "fill" : "regular"}
                className="max-lg:hidden"
                aria-hidden="true"
              />
              {label}
            </a>
          ))}
        </nav>
        <div className="mt-auto flex items-center justify-between gap-2 max-lg:hidden">
          <p className="truncate text-sm text-ink-secondary" title={session.email ?? ""}>
            {session.email}
          </p>
          {actions}
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-8 md:px-10 lg:py-10">
        <div className="mx-auto max-w-[1120px]">
          {page === "workspaces" ? (
            <WorkspacesPage
              role={role}
              openId={detail}
              onOpen={(id) => go(id ? `/workspaces/${id}` : "/workspaces")}
              onOpenPromotion={(path) => go(`/promotions/${path}`)}
            />
          ) : page === "invitations" ? (
            <InvitesPage
              canChange={operates || role === "support"}
              onSetUpEmail={role === "super_admin" ? () => go("/services/resend") : undefined}
            />
          ) : page === "jobs" ? (
            <JobsPage key={detail ?? ""} initialStatus={detail ?? ""} canChange={operates} />
          ) : page === "refused" ? (
            <RefusedPage
              canDecide={operates || role === "support"}
              onOpenWorkspace={(id) => go(`/workspaces/${id}`)}
            />
          ) : page === "payments" ? (
            <PaymentsPage
              key={detail ?? ""}
              role={role}
              initialStatus={detail ?? ""}
              onOpenWorkspace={(id) => go(`/workspaces/${id}`)}
            />
          ) : page === "payouts" && paysOut ? (
            <PayoutsPage onOpenWorkspace={(id) => go(`/workspaces/${id}`)} />
          ) : page === "promotions" ? (
            <PromotionsPage
              // The address of a copy differs only in what stands after the question mark.
              key={(detail ?? "") + window.location.search}
              openId={detail}
              canChange={paysOut}
              onOpen={(path) => go(path ? `/promotions/${path}` : "/promotions")}
              onOpenWorkspace={(id) => go(`/workspaces/${id}`)}
            />
          ) : page === "money" && seesMoney ? (
            <MoneyPage onOpenWorkspace={(id) => go(`/workspaces/${id}`)} />
          ) : page === "services" ? (
            detail === "google" && role === "super_admin" ? (
              <GooglePage onBack={() => go("/services")} />
            ) : detail === "telegram" && role === "super_admin" ? (
              <TelegramPage onBack={() => go("/services")} />
            ) : detail === "models" && role === "super_admin" ? (
              <ModelsPage onBack={() => go("/services")} />
            ) : isService(detail) && role === "super_admin" ? (
              <SettingsPage
                key={detail}
                service={detail}
                onBack={() => go("/services")}
                onOpenModels={() => go("/services/models")}
              />
            ) : (
              <ServicesPage
                onSetUp={role === "super_admin" ? (part) => go(`/services/${part}`) : undefined}
              />
            )
          ) : page === "roadmap" ? (
            <RoadmapPage />
          ) : page === "audit" ? (
            <AuditPage canExport={role === "super_admin"} />
          ) : page === "operators" && role === "super_admin" ? (
            <OperatorsPage email={session.email ?? ""} />
          ) : (
            <OverviewPage onOpen={go} />
          )}
        </div>
      </main>
    </div>
  );
};
