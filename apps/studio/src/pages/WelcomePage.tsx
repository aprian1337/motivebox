import React, { useEffect, useState } from "react";
import { AccountLayout, FormError, PasswordField } from "../components/AccountLayout.js";
import { PLANS } from "../components/billing/Gifts.js";
import { GoogleSignIn, takeGoogleProblem } from "../components/GoogleSignIn.js";
import { ApiError, studioApi, type AccountLinkResponse } from "../lib/api.js";
import { useSubmit } from "../lib/useSubmit.js";
import { t, tx } from "../lib/i18n.js";

/** Where a one-time link leads: a new account, or a new password. */
export const WelcomePage: React.FC<{ token: string; onDone: () => void }> = ({ token, onDone }) => {
  const [link, setLink] = useState<AccountLinkResponse | null>(null);
  const [problem, setProblem] = useState<Error | null>(null);
  const [googleProblem] = useState(takeGoogleProblem);
  const [name, setName] = useState("");
  const [workspace, setWorkspace] = useState("");
  const [password, setPassword] = useState("");
  const joining = link?.kind === "member";
  /** Makes a workspace of their own. */
  const founding = link?.kind === "invite" || link?.kind === "signup";
  const named = founding || (joining && !link.has_account);
  const form = useSubmit(
    () =>
      studioApi.acceptLink(token, {
        password,
        ...(named ? { name } : {}),
        ...(founding ? { workspace_name: workspace } : {}),
      }),
    onDone
  );

  useEffect(() => {
    studioApi.accountLink(token).then(setLink).catch(setProblem);
  }, [token]);

  if (problem) {
    // Too many visits say nothing about the link.
    const waiting = problem instanceof ApiError && problem.status === 429;
    return (
      <AccountLayout
        title={waiting ? t("A short break") : t("This link is over")}
        intro={
          waiting
            ? `${problem.message}. Your link still works.`
            : `${problem.message}. Ask for a new one, or sign in if you already have an account.`
        }
        color="var(--color-film-violet)"
        expression="surprised"
      >
        <a href="/studio" className="mb-btn mb-btn-primary mb-btn-lg">
          {t("Sign in")}
        </a>
      </AccountLayout>
    );
  }
  if (!link) {
    return (
      <p role="status" className="grid min-h-dvh place-items-center text-ink-secondary">
        {t("Opening your link...")}
      </p>
    );
  }

  return (
    <AccountLayout
      title={
        joining
          ? t("Join {workspacename}", { workspacename: link.workspace_name })
          : founding
            ? t("Come on in")
            : t("New password")
      }
      intro={
        joining ? (
          <>
            {tx("You were invited as {bold}. {next}", {
              bold: <strong className="text-ink">{link.email}</strong>,
              next: !link.has_account
                ? ""
                : link.google
                  ? t("Use the account you have.")
                  : t("Enter your password to join."),
            })}
          </>
        ) : link.kind === "signup" ? (
          <>
            {tx("{bold} is confirmed. Name your studio and your free credits are ready.", {
              bold: <strong className="text-ink">{link.email}</strong>,
            })}
          </>
        ) : founding ? (
          <>
            {tx("This invitation is for {bold}. You sign in with that address.", {
              bold: <strong className="text-ink">{link.email}</strong>,
            })}
            {link.plan && link.plan_days
              ? ` ${t("It comes with the {plan} for {days} days.", {
                  plan: PLANS[link.plan],
                  days: link.plan_days,
                })}`
              : null}
          </>
        ) : (
          <>
            {tx("For {bold}. Other devices are signed out.", {
              bold: <strong className="text-ink">{link.email}</strong>,
            })}
          </>
        )
      }
      color={founding || joining ? "var(--color-film-green)" : "var(--color-film-violet)"}
      expression={form.error ? "surprised" : founding || joining ? "explaining" : "neutral"}
    >
      {link.google ? (
        <GoogleSignIn
          link={token}
          problem={googleProblem}
          or={link.has_account ? t("or with your password") : t("or choose a password")}
        />
      ) : null}
      <form onSubmit={form.onSubmit}>
        <input type="email" autoComplete="username" value={link.email} readOnly hidden />
        {named ? (
          <div className="mb-field">
            <label className="mb-label" htmlFor="name">
              {t("Your name")}
            </label>
            <input
              id="name"
              className="mb-input"
              autoComplete="name"
              required
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
        ) : null}
        {founding ? (
          <div className="mb-field">
            <label className="mb-label" htmlFor="workspace">
              {t("Workspace")}
              <span>{t("Your studio or brand")}</span>
            </label>
            <input
              id="workspace"
              className="mb-input"
              autoComplete="organization"
              required
              maxLength={80}
              value={workspace}
              onChange={(e) => setWorkspace(e.target.value)}
            />
          </div>
        ) : null}
        <PasswordField
          id="new-password"
          label={t("Password")}
          hint={link.has_account && joining ? undefined : t("At least 10 characters")}
          autoComplete={link.has_account && joining ? "current-password" : "new-password"}
          value={password}
          onChange={setPassword}
        />
        <FormError error={form.error} />
        <button
          type="submit"
          className="mb-btn mb-btn-primary mb-btn-lg mt-2 w-full"
          disabled={form.busy}
        >
          {form.busy
            ? t("One moment...")
            : joining
              ? t("Join")
              : founding
                ? t("Create my studio")
                : t("Save and sign in")}
        </button>
      </form>
    </AccountLayout>
  );
};
