import React, { useEffect, useState } from "react";
import { Lockup, SecretInput } from "@motivebox/ui";
import { adminApi, type AdminSession } from "../api.js";
import { FormError, messageOf, useSubmit } from "../shared.js";

const Frame: React.FC<{ title: string; intro: string; children: React.ReactNode }> = ({
  title,
  intro,
  children,
}) => (
  <main className="grid min-h-dvh place-items-center px-5 py-10">
    <div className="w-full max-w-[380px]">
      <div className="mb-8">
        <Lockup product="Admin" />
      </div>
      <h1 className="font-display text-[40px] leading-none font-extrabold tracking-[-0.04em]">
        {title}
      </h1>
      <p className="mt-3 mb-8 text-[15px] leading-relaxed text-ink-secondary">{intro}</p>
      {children}
    </div>
  </main>
);

const Submit: React.FC<{ busy: boolean; label: string }> = ({ busy, label }) => (
  <button type="submit" className="mb-btn mb-btn-primary mb-btn-lg mt-2 w-full" disabled={busy}>
    {busy ? "One moment..." : label}
  </button>
);

type Next = (session: AdminSession) => void;

const Password: React.FC<{ onNext: Next }> = ({ onNext }) => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const form = useSubmit(async () => onNext(await adminApi.login(email, password)));
  return (
    <Frame title="Sign in" intro="For Motivebox operators. Creators sign in to Studio.">
      <form onSubmit={form.onSubmit}>
        <div className="mb-field">
          <label className="mb-label" htmlFor="email">
            Email
          </label>
          <input
            id="email"
            type="email"
            className="mb-input"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="mb-field">
          <label className="mb-label" htmlFor="password">
            Password
          </label>
          <SecretInput
            id="password"
            showLabel="Show password"
            hideLabel="Hide password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <FormError error={form.error} />
        <Submit busy={form.busy} label="Next" />
      </form>
    </Frame>
  );
};

/** Opened from a setup link: choose a password. */
export const Setup: React.FC<{ token: string; onNext: Next }> = ({ token, onNext }) => {
  const [password, setPassword] = useState("");
  const form = useSubmit(async () => onNext(await adminApi.setup(token, password)));
  return (
    <Frame title="Choose a password" intro="After this you connect an authenticator app.">
      <form onSubmit={form.onSubmit}>
        <div className="mb-field">
          <label className="mb-label" htmlFor="new-password">
            Password
            <span>At least 10 characters</span>
          </label>
          <SecretInput
            id="new-password"
            showLabel="Show password"
            hideLabel="Hide password"
            autoComplete="new-password"
            required
            minLength={10}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <FormError error={form.error} />
        <Submit busy={form.busy} label="Next" />
      </form>
    </Frame>
  );
};

const CodeForm: React.FC<{ onNext: Next }> = ({ onNext }) => {
  const [code, setCode] = useState("");
  const form = useSubmit(async () => onNext(await adminApi.verify(code)));
  return (
    <form onSubmit={form.onSubmit}>
      <label className="mb-label" htmlFor="code">
        Six digit code
      </label>
      <input
        id="code"
        className="mb-input con-code mb-4 h-16"
        inputMode="numeric"
        autoComplete="one-time-code"
        autoFocus
        required
        pattern="[0-9]{6}"
        maxLength={6}
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
      />
      <FormError error={form.error} />
      <Submit busy={form.busy} label="Sign in" />
    </form>
  );
};

const Enroll: React.FC<{ onNext: Next }> = ({ onNext }) => {
  const [secret, setSecret] = useState<Awaited<ReturnType<typeof adminApi.enroll>> | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    adminApi
      .enroll()
      .then((next) => current && setSecret(next))
      .catch((err) => current && setError(messageOf(err)));
    return () => {
      current = false;
    };
  }, []);
  return (
    <Frame
      title="Add your authenticator"
      intro="Scan this with an authenticator app, then enter the code it shows. You need a code every time you sign in."
    >
      <FormError error={error} />
      {secret ? (
        <div className="mb-8">
          <div
            className="con-qr"
            role="img"
            aria-label="QR code for the authenticator app"
            // Made by our own server from the secret below.
            dangerouslySetInnerHTML={{ __html: secret.qr_svg.replace(/<\?xml[^>]*\?>/, "") }}
          />
          <p className="mt-4 text-sm text-ink-secondary">Cannot scan? Type this key instead:</p>
          <p className="mb-mono mt-1 text-sm break-all">
            {secret.secret.match(/.{1,4}/g)?.join(" ")}
          </p>
        </div>
      ) : null}
      <CodeForm onNext={onNext} />
    </Frame>
  );
};

export const SignIn: React.FC<{ step: string; onNext: Next }> = ({ step, onNext }) => {
  if (step === "enroll") return <Enroll onNext={onNext} />;
  if (step === "code") {
    return (
      <Frame
        title="Enter your code"
        intro="Open your authenticator app and look for Motivebox Admin."
      >
        <CodeForm onNext={onNext} />
        <button
          type="button"
          className="mb-text-btn mt-6"
          onClick={() =>
            void adminApi
              .logout()
              .then(() => onNext({ step: "signed_out", email: null, role: null }))
          }
        >
          Use another account
        </button>
      </Frame>
    );
  }
  return <Password onNext={onNext} />;
};
