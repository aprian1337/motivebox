import React, { useEffect, useState } from "react";
import { AccountLayout, FormError, PasswordField } from "../components/AccountLayout.js";
import { ApiError, studioApi, type AccountLinkResponse } from "../lib/api.js";
import { useSubmit } from "../lib/useSubmit.js";

/** Where a one-time link leads: a new account, or a new password. */
export const WelcomePage: React.FC<{ token: string; onDone: () => void }> = ({ token, onDone }) => {
  const [link, setLink] = useState<AccountLinkResponse | null>(null);
  const [problem, setProblem] = useState<Error | null>(null);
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
        title={waiting ? "A short break" : "This link is over"}
        intro={
          waiting
            ? `${problem.message}. Your link still works.`
            : `${problem.message}. Ask for a new one, or sign in if you already have an account.`
        }
        color="var(--color-film-violet)"
        expression="surprised"
      >
        <a href="/studio" className="mb-btn mb-btn-primary mb-btn-lg">
          Sign in
        </a>
      </AccountLayout>
    );
  }
  if (!link) {
    return (
      <p role="status" className="grid min-h-dvh place-items-center text-ink-secondary">
        Opening your link...
      </p>
    );
  }

  return (
    <AccountLayout
      title={joining ? `Join ${link.workspace_name}` : founding ? "Come on in" : "New password"}
      intro={
        joining ? (
          <>
            You were invited as <strong className="text-ink">{link.email}</strong>.
            {link.has_account ? " Enter your password to join." : ""}
          </>
        ) : link.kind === "signup" ? (
          <>
            <strong className="text-ink">{link.email}</strong> is confirmed. Name your studio and
            your 75 free credits are ready.
          </>
        ) : founding ? (
          <>
            This invitation is for <strong className="text-ink">{link.email}</strong>. You sign in
            with that address.
          </>
        ) : (
          <>
            For <strong className="text-ink">{link.email}</strong>. Other devices are signed out.
          </>
        )
      }
      color={founding || joining ? "var(--color-film-green)" : "var(--color-film-violet)"}
      expression={form.error ? "surprised" : founding || joining ? "explaining" : "neutral"}
    >
      <form onSubmit={form.onSubmit}>
        <input type="email" autoComplete="username" value={link.email} readOnly hidden />
        {named ? (
          <div className="mb-field">
            <label className="mb-label" htmlFor="name">
              Your name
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
              Workspace
              <span>Your studio or brand</span>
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
          label="Password"
          hint={link.has_account && joining ? undefined : "At least 10 characters"}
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
            ? "One moment..."
            : joining
              ? "Join"
              : founding
                ? "Create my studio"
                : "Save and sign in"}
        </button>
      </form>
    </AccountLayout>
  );
};
