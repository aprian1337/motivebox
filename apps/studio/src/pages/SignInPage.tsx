import React, { useState } from "react";
import { AccountLayout, FormError, PasswordField } from "../components/AccountLayout.js";
import { GoogleSignIn, takeGoogleProblem } from "../components/GoogleSignIn.js";
import { studioApi } from "../lib/api.js";
import { useSubmit } from "../lib/useSubmit.js";
import { t, tx } from "../lib/i18n.js";

type Mode = "sign_in" | "sign_up" | "forgot" | "confirm";

const COPY: Record<Mode, { title: string; intro: string; color: string; action: string }> = {
  sign_in: {
    title: t("Sign in"),
    intro: t("Your channels, your host and every episode are where you left them."),
    color: "var(--color-film-yellow)",
    action: t("Sign in"),
  },
  sign_up: {
    title: t("Make your first episode"),
    intro: t(
      "You get 75 credits to try it with, enough to write, record and draw one short episode. No card needed."
    ),
    color: "var(--color-film-green)",
    action: t("Send me a link"),
  },
  forgot: {
    title: t("New password"),
    intro: t("We send a link to your email. It works once."),
    color: "var(--color-film-violet)",
    action: t("Send the link"),
  },
  confirm: {
    title: t("One quick check"),
    intro: "",
    color: "var(--color-film-violet)",
    action: t("Connect and sign in"),
  },
};

export const SignInPage: React.FC<{
  openSignup: boolean;
  google: boolean;
  /** The address of an account that Google was used for and that has a password. */
  googleConfirm: string | null;
  onSignedIn: () => void;
}> = ({ openSignup, google, googleConfirm, onSignedIn }) => {
  const [problem, setProblem] = useState(takeGoogleProblem);
  const [mode, setMode] = useState<Mode>(
    googleConfirm
      ? "confirm"
      : openSignup && window.location.search.includes("new")
        ? "sign_up"
        : "sign_in"
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [secret, setSecret] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const form = useSubmit(
    () =>
      mode === "sign_in"
        ? studioApi.login(email, password)
        : mode === "confirm"
          ? studioApi.confirmGoogle(password)
          : mode === "sign_up"
            ? studioApi.signUp(email)
            : studioApi.forgotPassword(email),
    () => (mode === "sign_in" || mode === "confirm" ? onSignedIn() : setSentTo(email))
  );
  const copy = COPY[mode];
  const go = (next: Mode) => {
    setMode(next);
    setPassword("");
    setProblem(null);
    setSentTo(null);
  };
  const switchTo = (next: Mode, label: string) => (
    <button type="button" className="mb-text-btn min-h-11" onClick={() => go(next)}>
      {label}
    </button>
  );

  if (sentTo) {
    return (
      <AccountLayout
        title={t("Check your email")}
        intro={
          <>
            {tx(
              "If {bold} can be used, the link is on its way. It can take a minute, and sometimes it lands in spam.",
              { bold: <strong className="text-ink">{sentTo}</strong> }
            )}
          </>
        }
        color={copy.color}
        expression="explaining"
      >
        <button type="button" className="mb-btn mb-btn-lg" onClick={() => setSentTo(null)}>
          {t("Use another address")}
        </button>
      </AccountLayout>
    );
  }

  return (
    <AccountLayout
      title={copy.title}
      intro={
        mode === "confirm" ? (
          <>
            {tx(
              "{bold} has an account with a password. Enter it once, and from then on Google signs you in.",
              { bold: <strong className="text-ink">{googleConfirm}</strong> }
            )}
          </>
        ) : (
          copy.intro
        )
      }
      color={copy.color}
      expression={form.error ? "surprised" : secret ? "neutral" : "curious"}
    >
      {google && (mode === "sign_in" || mode === "sign_up") ? (
        <GoogleSignIn problem={problem} or={t("or with your email")} />
      ) : null}
      <form onSubmit={form.onSubmit}>
        <div className="mb-field" hidden={mode === "confirm"}>
          <label className="mb-label" htmlFor="email">
            {t("Email")}
          </label>
          <input
            id="email"
            type="email"
            className="mb-input"
            autoComplete="email"
            required={mode !== "confirm"}
            value={mode === "confirm" ? (googleConfirm ?? "") : email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        {mode === "sign_in" || mode === "confirm" ? (
          <PasswordField
            id="password"
            label={t("Password")}
            autoComplete="current-password"
            value={password}
            onChange={setPassword}
            onFocus={() => setSecret(true)}
            onBlur={() => setSecret(false)}
          />
        ) : null}
        <FormError error={form.error} />
        <button
          type="submit"
          className="mb-btn mb-btn-primary mb-btn-lg mt-2 w-full"
          disabled={form.busy}
        >
          {form.busy ? t("One moment...") : copy.action}
        </button>
      </form>
      <div className="mt-6 flex flex-wrap justify-between gap-x-6 text-[15px]">
        {mode === "sign_in" ? (
          <>
            {openSignup ? switchTo("sign_up", t("Create an account")) : null}
            {switchTo("forgot", t("Forgot your password?"))}
          </>
        ) : mode === "confirm" ? (
          <>
            {switchTo("sign_in", t("Use another account"))}
            {switchTo("forgot", t("Forgot your password?"))}
          </>
        ) : (
          switchTo("sign_in", t("Back to sign in"))
        )}
      </div>
      {mode === "sign_in" && !openSignup ? (
        <p className="mt-4 text-[15px] leading-relaxed text-ink-secondary">
          {t("Motivebox is in private beta, so new accounts start with an invitation.")}
        </p>
      ) : null}
    </AccountLayout>
  );
};
