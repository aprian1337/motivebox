import { LanguageSwitch } from "./components/LanguageSwitch.js";
import React, { useEffect, useState } from "react";
import {
  ArrowLeft,
  CoinVertical,
  FilmStrip,
  PlayCircle,
  Lightbulb,
  Moon,
  Palette,
  Plugs,
  Plus,
  Receipt,
  SlidersHorizontal,
  Sun,
} from "@phosphor-icons/react";
import { BrandMark, Lockup, type ResolvedTheme, type ToggleTheme } from "@motivebox/ui";
import { AccountMenu } from "./components/AccountMenu.js";
import { PromoBanner, PromoMark } from "./components/billing/Gifts.js";
import { Paywall } from "./components/billing/Paywall.js";
import { ErrorBoundary } from "./components/ErrorBoundary.js";
import { ExportMenu } from "./components/ExportMenu.js";
import { NewEpisodeDialog, NewProjectDialog } from "./components/StudioDialogs.js";
import { STAGE_LABELS } from "./lib/stages.js";
import { UndoButtons } from "./components/editor/UndoButtons.js";
import { SignInPage } from "./pages/SignInPage.js";
import { shortDate } from "./components/PublishForm.js";
import { formatCredits, studioApi } from "./lib/api.js";
import { useStudio, type Studio } from "./lib/useStudio.js";
import { arrivesAtConnections } from "./lib/connect.js";
import { AccountSettings } from "./workspaces/AccountSettings.js";
import { ConnectionsWorkspace } from "./workspaces/ConnectionsWorkspace.js";
import { CreditsWorkspace } from "./workspaces/CreditsWorkspace.js";
import { CostsWorkspace } from "./workspaces/CostsWorkspace.js";
import { ExamplesWorkspace } from "./workspaces/ExamplesWorkspace.js";
import { EditorWorkspace, type EditorStart } from "./workspaces/EditorWorkspace.js";
import { IdeasWorkspace } from "./workspaces/IdeasWorkspace.js";
import { IdentityWorkspace } from "./workspaces/IdentityWorkspace.js";
import { LibraryWorkspace } from "./workspaces/LibraryWorkspace.js";
import { PromptWorkspace } from "./workspaces/PromptWorkspace.js";
import { PublishWorkspace } from "./workspaces/PublishWorkspace.js";
import { WorkspaceSettings } from "./workspaces/WorkspaceSettings.js";
import { WriteWorkspace } from "./workspaces/WriteWorkspace.js";
import { isPublicSite, STUDIO_URL } from "./lib/site.js";
import { numberLocale, t } from "./lib/i18n.js";

type Page =
  | "episodes"
  | "ideas"
  | "examples"
  | "identity"
  | "costs"
  | "credits"
  | "connections"
  | "workspace"
  | "account";

const PAGES: Array<{ id: Page; label: string; icon: typeof FilmStrip }> = [
  { id: "episodes", label: t("Episodes"), icon: FilmStrip },
  { id: "ideas", label: t("Ideas"), icon: Lightbulb },
  { id: "examples", label: t("Examples"), icon: PlayCircle },
  { id: "identity", label: t("Identity"), icon: Palette },
];
const COSTS_PAGE = { id: "costs", label: t("Costs"), icon: Receipt } as const;
const CREDITS_PAGE = {
  id: "credits",
  label: t("Credits"),
  icon: CoinVertical,
} as const;
const CONNECTIONS_PAGE = {
  id: "connections",
  label: t("Connections"),
  icon: Plugs,
} as const;
const WORKSPACE_PAGE = {
  id: "workspace",
  label: t("Workspace"),
  icon: SlidersHorizontal,
} as const;

/** The one thing about the plan that is worth interrupting for. */
const PlanNotice: React.FC<{ studio: Studio; onOpenBilling: () => void }> = ({
  studio,
  onOpenBilling,
}) => {
  const { billing, project } = studio;
  const [error, setError] = useState<string | null>(null);
  if (!billing?.pays_with_credits) return null;
  const { pass, wallet, trial } = billing;
  const ending = wallet.promo.find(
    (lot) => Date.parse(lot.expires_at) - Date.now() < 5 * 86_400_000
  );
  const daysLeft = pass ? (Date.parse(pass.ends_at) - Date.now()) / 86_400_000 : 0;
  let text: string | null = null;
  let action = t("See plans");
  let onAction = onOpenBilling;
  if (project?.archived_at) {
    text = t("{name} is archived. You can look and download, but not change it.", {
      name: project.name,
    });
    action = t("Make it active");
    onAction = () => {
      setError(null);
      studio.archiveProject(project.id, false).catch((err: Error) => setError(err.message));
    };
  } else if (pass?.state === "grace") {
    text = pass.own_keys_active
      ? t("Your {name} has ended. Everything keeps working for a few days.", {
          name: pass.name,
        })
      : t("Your {name} has ended and your own AI keys are paused. New work uses credits.", {
          name: pass.name,
        });
  } else if (pass?.state === "active" && daysLeft < 5) {
    text = t("Your {name} ends {v}.", {
      name: pass.name,
      v: daysLeft < 1 ? t("today") : t("in {daysLeft} days", { daysLeft: Math.ceil(daysLeft) }),
    });
    action = t("Add time");
  } else if (wallet.balance < 8 && !pass?.own_keys_active) {
    text = t("You have {balance} left.", {
      balance: formatCredits(wallet.balance),
    });
    action = t("Buy credits");
  } else if (ending) {
    text = t('{credits} from "{name}" end on {day}. They are used first.', {
      credits: formatCredits(ending.credits),
      name: ending.name,
      day: shortDate(ending.expires_at),
    });
    action = t("See your credits");
  } else if (!billing.offers.length && trial && wallet.expires_at) {
    text = t("{balance} to try Motivebox with, until {expiresat}.", {
      balance: formatCredits(wallet.balance),
      expiresat: shortDate(wallet.expires_at),
    });
    action = t("See prices");
  }
  return text ? (
    <div className="mb-8 rounded-md bg-accent-soft px-5 py-3 text-[15px]">
      <p className="flex flex-wrap items-center gap-x-4">
        {text}
        <button type="button" className="mb-text-btn" onClick={onAction}>
          {action}
        </button>
      </p>
      {error ? (
        <p role="alert" className="text-err">
          {error}
        </p>
      ) : null}
    </div>
  ) : null;
};

/** One quiet line about background work: a running stage wins over the save state. */
const Activity: React.FC<{ studio: Studio }> = ({ studio }) => {
  // The export button shows the progress of exports and uploads.
  const jobs = studio.activeJobs.filter(
    (job) => job.stage !== "render" && job.stage !== "youtube_upload"
  );
  let content: React.ReactNode = null;
  if (jobs[0]) {
    content = `${STAGE_LABELS[jobs[0].stage]?.running ?? "Working"}${
      jobs.length > 1 ? t(" and {v} more", { v: jobs.length - 1 }) : ""
    }`;
  } else if (studio.saveState === "error") {
    content = (
      <button type="button" className="mb-text-btn" onClick={studio.retrySave}>
        {t("Not saved, try again")}
      </button>
    );
  } else if (studio.readOnly) {
    content = t("Archived, view only");
  } else if (studio.videoId) {
    content = studio.saveState === "saving" ? t("Saving...") : t("Saved");
  } else if (studio.demo) {
    content = isPublicSite ? (
      <a href={STUDIO_URL} className="mb-text-btn">
        {t("Demo, open the real Studio")}
      </a>
    ) : (
      "Demo"
    );
  }
  return (
    <span role="status" className="truncate text-sm text-ink-secondary">
      {content}
    </span>
  );
};

const EpisodeTitle: React.FC<{ studio: Studio }> = ({ studio }) => {
  const stored = studio.video?.title ?? "";
  const [draft, setDraft] = useState(stored);
  useEffect(() => setDraft(stored), [stored]);
  if (!studio.video) {
    return (
      <h1 className="truncate text-[15px] font-bold">
        {studio.demo ? t("Why are you sore two days later?") : ""}
      </h1>
    );
  }
  return (
    <input
      aria-label={t("Episode title")}
      className="h-9 w-full min-w-0 truncate rounded-sm px-2 text-[15px] font-bold hover:bg-muted focus:bg-muted lg:w-[300px]"
      value={draft}
      maxLength={160}
      onChange={(e) => setDraft(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
      onBlur={() => {
        const title = draft.trim();
        if (!title) setDraft(stored);
        else if (title !== stored) void studio.updateEpisode({ title });
      }}
    />
  );
};

type Mode = "prompt" | "write" | "edit" | "publish";

const MODES: Array<{ id: Mode; label: string }> = [
  { id: "prompt", label: t("Prompt") },
  { id: "write", label: t("Write") },
  { id: "edit", label: t("Edit") },
  { id: "publish", label: t("Publish") },
];

/**
 * One episode, full screen: made and changed with a prompt, or written and edited by hand, then made
 * ready to publish.
 */
const EpisodeScreen: React.FC<{
  studio: Studio;
  onClose: () => void;
  /** Leaves the episode for the look and the voice of its project. */
  onOpenIdentity: () => void;
}> = ({ studio, onClose, onOpenIdentity }) => {
  const { demo, history, hasScenes, production } = studio;
  // Open where the next piece of work is.
  const [mode, setMode] = useState<Mode>(
    production?.by_prompt ? "prompt" : hasScenes ? "edit" : "write"
  );
  const shown = hasScenes || mode === "prompt" ? mode : "write";
  const editing = shown === "edit";
  const [start, setStart] = useState<EditorStart | null>(null);

  const open = (next: Mode, from: EditorStart | null = null) => {
    setStart(from);
    setMode(next);
    if (next !== shown) window.scrollTo({ top: 0 });
  };
  /** Opens the page to write on, at one of its parts. */
  const openWriting = (part: string) => {
    open("write");
    window.requestAnimationFrame(() => document.getElementById(part)?.scrollIntoView());
  };

  useEffect(() => {
    if (!editing) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      if ((e.target as HTMLElement | null)?.closest("input, textarea, select")) return;
      const key = e.key.toLowerCase();
      if (key === "z" && !e.shiftKey) history.undo();
      else if (key === "y" || key === "z") history.redo();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editing, history]);

  return (
    <div
      className={`flex min-h-dvh flex-col ${shown === "prompt" ? "h-dvh" : editing ? "min-[960px]:h-dvh" : ""}`}
    >
      <header className="sticky top-0 z-40 border-b border-line bg-canvas">
        <div
          className={`grid items-center gap-x-3 px-2 py-2 md:px-3 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] ${
            editing ? "grid-cols-[auto_1fr_auto]" : "grid-cols-[minmax(0,1fr)_auto]"
          }`}
        >
          <div className="flex min-w-0 items-center gap-1.5">
            <button
              type="button"
              className="mb-icon-btn"
              aria-label={t("Back to episodes")}
              onClick={onClose}
            >
              <ArrowLeft size={20} aria-hidden="true" />
            </button>
            <div className={`min-w-0 flex-1 lg:flex-initial ${editing ? "max-md:hidden" : "flex"}`}>
              <EpisodeTitle studio={studio} />
            </div>
            <span className="hidden min-w-0 xl:inline-flex">
              <Activity studio={studio} />
            </span>
          </div>

          <div
            role="group"
            aria-label={t("Mode")}
            className={`mb-segmented ${
              editing
                ? "max-md:w-fit max-md:[&_button]:!px-2.5"
                : "max-md:order-last max-md:col-span-2 max-md:mt-2"
            }`}
          >
            {MODES.filter(({ id }) => id !== "prompt" || !demo).map(({ id, label }) => (
              <button
                key={id}
                type="button"
                aria-pressed={shown === id}
                disabled={(id === "edit" || id === "publish") && !hasScenes}
                title={
                  id === "prompt" || id === "write" || hasScenes
                    ? undefined
                    : t("Plan the scenes first")
                }
                className="disabled:opacity-45"
                onClick={() => open(id)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-end gap-1">
            {editing ? (
              // On phones they stand above the preview.
              <span className="mr-2 flex max-md:hidden">
                <UndoButtons history={history} />
              </span>
            ) : null}
            {hasScenes ? (
              <ExportMenu
                studio={studio}
                compact={editing}
                onOpenPublish={shown === "publish" ? undefined : () => open("publish")}
              />
            ) : null}
          </div>
        </div>
        {studio.error ? (
          <div
            role="alert"
            className="flex items-center justify-between gap-4 border-t border-line px-4 py-2 text-sm text-err"
          >
            <p>{studio.error}</p>
            <button type="button" className="mb-text-btn" onClick={studio.dismissError}>
              {t("Dismiss")}
            </button>
          </div>
        ) : null}
      </header>
      <main className="flex min-h-0 flex-1 flex-col">
        <ErrorBoundary resetKey={shown}>
          {shown === "prompt" ? (
            <PromptWorkspace studio={studio} onOpenEditor={() => open("edit")} />
          ) : editing ? (
            <EditorWorkspace studio={studio} start={start} onOpenPrompt={() => open("prompt")} />
          ) : shown === "publish" ? (
            <PublishWorkspace
              studio={studio}
              onOpenScene={(sceneId, panel) => open("edit", { sceneId, panel })}
              onOpenWriting={openWriting}
            />
          ) : (
            <WriteWorkspace
              studio={studio}
              onOpenEditor={() => open("edit")}
              onOpenVoice={onOpenIdentity}
              onOpenPrompt={() => open("prompt")}
            />
          )}
        </ErrorBoundary>
      </main>
    </div>
  );
};

interface StudioAppProps {
  theme: { resolved: ResolvedTheme; toggle: ToggleTheme };
  /** Absent on a server, where Studio is the home page. */
  onOpenHome?: () => void;
}

export const StudioApp: React.FC<StudioAppProps> = (props) => {
  const studio = useStudio(true);
  const [page, setPage] = useState<Page>(
    window.location.pathname === "/billing"
      ? "credits"
      : arrivesAtConnections()
        ? "connections"
        : "episodes"
  );
  const openBilling = () => {
    setPage("credits");
    if (studio.videoId) void studio.closeVideo();
  };
  return (
    <>
      <Screens {...props} studio={studio} page={page} setPage={setPage} openBilling={openBilling} />
      <Paywall studio={studio} onOpenBilling={openBilling} />
    </>
  );
};

const Screens: React.FC<
  StudioAppProps & {
    studio: Studio;
    page: Page;
    setPage: (page: Page) => void;
    openBilling: () => void;
  }
> = ({ theme, onOpenHome, studio, page, setPage, openBilling }) => {
  const [dialog, setDialog] = useState<"project" | "episode" | null>(null);
  // The demo has a single episode, so visitors land inside it.
  const [demoOpen, setDemoOpen] = useState(true);
  const [exampleId, setExampleId] = useState<string | null>(null);

  if (studio.connection === "connecting") {
    return (
      <div role="status" className="grid min-h-dvh place-items-center text-ink-secondary">
        <span>
          <BrandMark size={48} motion="loop" />
          <span className="sr-only">{t("Opening Studio...")}</span>
        </span>
      </div>
    );
  }

  if (studio.connection === "signed_out") {
    return (
      <SignInPage
        openSignup={studio.account?.open_signup ?? false}
        google={studio.account?.google ?? false}
        googleConfirm={studio.account?.google_confirm ?? null}
        onSignedIn={() => void studio.connect()}
      />
    );
  }

  const workspace = studio.account?.workspace;
  const { billing } = studio;
  const pays = billing?.pays_with_credits ?? false;
  const pages: Array<{ id: Page; label: string; icon: typeof FilmStrip }> = [
    ...PAGES,
    ...(pays ? [CREDITS_PAGE] : []),
    // With their own keys the provider sends a bill as well.
    ...(!pays || billing?.pass?.own_keys_active ? [COSTS_PAGE] : []),
    ...(workspace ? [CONNECTIONS_PAGE, WORKSPACE_PAGE] : []),
  ];
  const needsKey =
    workspace?.ai_access === "byok" &&
    !studio.providerKeys.some((k) => k.provider === "openrouter");

  if (studio.demo ? demoOpen : studio.videoId) {
    const close = () => (studio.demo ? setDemoOpen(false) : void studio.closeVideo());
    if (studio.demo || studio.production) {
      return (
        <EpisodeScreen
          key={studio.production?.video.id ?? "demo"}
          studio={studio}
          onClose={close}
          onOpenIdentity={() => {
            setPage("identity");
            close();
          }}
        />
      );
    }
    return (
      <div className="grid min-h-dvh place-content-center gap-4 px-5 text-center">
        <p role={studio.error ? "alert" : "status"} className="max-w-[44ch] text-ink-secondary">
          {studio.error ?? t("Opening episode...")}
        </p>
        {studio.error ? (
          <div className="flex justify-center gap-2">
            <button type="button" className="mb-btn" onClick={close}>
              {t("Back to episodes")}
            </button>
            <button
              type="button"
              className="mb-btn mb-btn-primary"
              onClick={() => void studio.openVideo(studio.videoId)}
            >
              {t("Try again")}
            </button>
          </div>
        ) : null}
      </div>
    );
  }

  const openAccount = () => {
    setExampleId(null);
    setPage("account");
    window.scrollTo({ top: 0 });
  };

  const themeButton = (
    <button
      type="button"
      className="mb-icon-btn"
      aria-label={theme.resolved === "dark" ? t("Use light theme") : t("Use dark theme")}
      onClick={theme.toggle}
    >
      {theme.resolved === "dark" ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  );

  return (
    <div className="flex min-h-dvh flex-col lg:flex-row">
      <aside className="flex shrink-0 flex-col gap-3 border-line px-4 pt-4 max-lg:border-b lg:sticky lg:top-0 lg:h-dvh lg:w-[264px] lg:gap-6 lg:border-r lg:p-5">
        <div className="flex items-center justify-between">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              if (onOpenHome) onOpenHome();
              else setPage("episodes");
            }}
          >
            <Lockup product="Studio" />
          </a>
          <div className="flex items-center">
            {themeButton}
            <div className="lg:hidden">
              <AccountMenu studio={studio} compact onOpenAccount={openAccount} />
            </div>
          </div>
        </div>

        {(studio.account?.workspaces.length ?? 0) > 1 ? (
          <div>
            <label className="mb-label max-lg:sr-only" htmlFor="workspace-switch">
              {t("Workspace")}
            </label>
            <select
              id="workspace-switch"
              className="mb-select"
              value={workspace?.id}
              onChange={(e) => {
                // A full load leaves nothing of the other workspace in memory.
                void studioApi
                  .switchWorkspace(e.target.value)
                  .then(() => window.location.assign("/studio"));
              }}
            >
              {studio.account?.workspaces.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.id !== workspace?.id && studio.account?.gifts_in.includes(w.id)
                    ? t("{name}, a gift waits", { name: w.name })
                    : w.name}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        {studio.projects.length > 0 ? (
          <div className="flex items-center gap-1.5">
            <select
              aria-label={t("Project")}
              className="mb-select min-w-0 flex-1 font-semibold"
              value={studio.project?.id ?? ""}
              onChange={(e) => void studio.openProject(e.target.value)}
            >
              {studio.projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                  {project.archived_at ? " (archived)" : ""}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="mb-icon-btn"
              aria-label={t("New project")}
              title={t("New project")}
              onClick={() => setDialog("project")}
            >
              <Plus size={18} aria-hidden="true" />
            </button>
          </div>
        ) : null}

        <nav
          aria-label={t("Studio")}
          className="flex gap-1 [scrollbar-width:none] max-lg:-mx-2 max-lg:overflow-x-auto max-lg:pb-2 lg:min-h-0 lg:flex-1 lg:flex-col lg:overflow-y-auto"
        >
          {pages.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              aria-current={page === id ? "page" : undefined}
              className="mb-nav-item max-lg:w-auto max-lg:flex-1 max-lg:justify-center max-sm:!px-2.5"
              ref={(el) => {
                if (page === id) el?.scrollIntoView({ block: "nearest", inline: "nearest" });
              }}
              onClick={() => {
                setExampleId(null);
                setPage(id);
              }}
            >
              <Icon
                size={20}
                weight={page === id ? "fill" : "regular"}
                className="max-sm:hidden"
                aria-hidden="true"
              />
              {label}
              {id === "credits" ? <PromoMark offers={billing?.offers ?? []} /> : null}
              {id === "credits" ? (
                <span className="mb-mono ml-auto text-sm font-medium max-lg:hidden">
                  {billing?.wallet.balance.toLocaleString(numberLocale())}
                </span>
              ) : null}
              {id === "identity" && studio.inbox?.open.length ? (
                <span className="ml-auto grid h-6 min-w-6 place-items-center rounded-full bg-accent-soft px-2 text-[13px] font-semibold text-accent-text max-lg:ml-1">
                  {studio.inbox.open.length}
                  <span className="sr-only">{t(" suggestions")}</span>
                </span>
              ) : null}
            </button>
          ))}
        </nav>

        <div className="max-lg:hidden">
          <AccountMenu studio={studio} onOpenAccount={openAccount} />
        </div>
      </aside>

      <main className="min-w-0 flex-1 px-4 py-8 md:px-10 lg:py-10">
        <div className="mx-auto max-w-[1280px]">
          {studio.demo && isPublicSite ? (
            <p className="mb-8 flex flex-wrap items-center gap-x-4 rounded-md bg-accent-soft px-5 py-3 text-[15px]">
              {t("This is a demo, nothing is saved.")}
              <a href={STUDIO_URL} className="mb-text-btn">
                {t("Open the real Studio")}
              </a>
            </p>
          ) : studio.demo ? (
            <p className="mb-8 flex flex-wrap items-center gap-x-4 rounded-md bg-accent-soft px-5 py-3 text-[15px]">
              {t("Studio cannot reach its server, so this is a demo and nothing is saved.")}
              <button type="button" className="mb-text-btn" onClick={() => void studio.connect()}>
                {t("Connect again")}
              </button>
            </p>
          ) : null}
          {needsKey && page !== "connections" ? (
            <p className="mb-8 flex flex-wrap items-center gap-x-4 rounded-md bg-accent-soft px-5 py-3 text-[15px]">
              {t("Connect OpenRouter to start making episodes.")}
              <button type="button" className="mb-text-btn" onClick={() => setPage("connections")}>
                {t("Connect")}
              </button>
            </p>
          ) : null}
          {page === "credits" ? null : <PromoBanner studio={studio} onOpenBilling={openBilling} />}
          {page === "episodes" || page === "ideas" || page === "identity" ? (
            <PlanNotice studio={studio} onOpenBilling={openBilling} />
          ) : null}
          {studio.error ? (
            <p role="alert" className="mb-8 text-[15px] text-err">
              {studio.error}
            </p>
          ) : null}
          <ErrorBoundary resetKey={page}>
            <div key={page} className="mb-page">
              {page === "account" && studio.account?.user ? (
                <AccountSettings studio={studio} />
              ) : page === "workspace" && workspace ? (
                <WorkspaceSettings studio={studio} />
              ) : page === "connections" && workspace ? (
                <ConnectionsWorkspace studio={studio} onOpenBilling={openBilling} />
              ) : page === "credits" && billing && pays ? (
                <CreditsWorkspace studio={studio} billing={billing} />
              ) : page === "costs" ? (
                <CostsWorkspace studio={studio} />
              ) : page === "ideas" && (studio.demo || studio.project) ? (
                <IdeasWorkspace studio={studio} />
              ) : page === "examples" ? (
                <ExamplesWorkspace studio={studio} openId={exampleId} onOpen={setExampleId} />
              ) : page === "identity" && (studio.demo || studio.project) ? (
                <IdentityWorkspace studio={studio} />
              ) : (
                <LibraryWorkspace
                  studio={studio}
                  onNewProject={() => setDialog("project")}
                  onNewEpisode={() => setDialog("episode")}
                  onFindTopic={() => setPage("ideas")}
                  onOpenExample={(id) => {
                    setExampleId(id);
                    setPage("examples");
                  }}
                  onOpenEpisode={(id) => (id ? void studio.openVideo(id) : setDemoOpen(true))}
                />
              )}
            </div>
          </ErrorBoundary>
          <LanguageSwitch className="mt-16 border-t border-line pt-4" />
        </div>
      </main>

      <NewProjectDialog
        open={dialog === "project"}
        onOpenChange={(open) => setDialog(open ? "project" : null)}
        onCreate={studio.createProject}
      />
      <NewEpisodeDialog
        open={dialog === "episode"}
        onOpenChange={(open) => setDialog(open ? "episode" : null)}
        defaultAspect={studio.project?.default_aspect_ratio === "16:9" ? "16:9" : "9:16"}
        onCreate={studio.createEpisode}
        onFindTopic={() => {
          setDialog(null);
          setPage("ideas");
        }}
      />
    </div>
  );
};
