import React, { useEffect, useState } from "react";
import { AccountLayout, FormError, PasswordField } from "../components/AccountLayout.js";
import { studioApi, type AccountLinkResponse } from "../lib/api.js";
import { useSubmit } from "../lib/useSubmit.js";

/** Where a one-time link leads: a new account, or a new password. */
export const WelcomePage: React.FC<{ token: string; onDone: () => void }> = ({ token, onDone }) => {
  const [link, setLink] = useState<AccountLinkResponse | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [workspace, setWorkspace] = useState("");
  const [password, setPassword] = useState("");
  const invited = link?.kind === "invite";
  const form = useSubmit(
    () =>
      studioApi.acceptLink(token, {
        password,
        ...(invited ? { name, workspace_name: workspace } : {}),
      }),
    onDone
  );

  useEffect(() => {
    studioApi
      .accountLink(token)
      .then(setLink)
      .catch((err: Error) => setProblem(err.message));
  }, [token]);

  if (problem) {
    return (
      <AccountLayout
        title="This link is over"
        intro={`${problem}. Ask for a new one, or sign in if you already have an account.`}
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
      title={invited ? "Come on in" : "New password"}
      intro={
        invited ? (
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
      color={invited ? "var(--color-film-green)" : "var(--color-film-violet)"}
      expression={form.error ? "surprised" : invited ? "explaining" : "neutral"}
    >
      <form onSubmit={form.onSubmit}>
        <input type="email" autoComplete="username" value={link.email} readOnly hidden />
        {invited ? (
          <>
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
          </>
        ) : null}
        <PasswordField
          id="new-password"
          label="Password"
          hint="At least 10 characters"
          autoComplete="new-password"
          value={password}
          onChange={setPassword}
        />
        <FormError error={form.error} />
        <button
          type="submit"
          className="mb-btn mb-btn-primary mb-btn-lg mt-2 w-full"
          disabled={form.busy}
        >
          {form.busy ? "One moment..." : invited ? "Create my studio" : "Save and sign in"}
        </button>
      </form>
    </AccountLayout>
  );
};
