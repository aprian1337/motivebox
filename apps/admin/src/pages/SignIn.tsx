import React, { useEffect, useState } from "react";
import { Lockup, SecretInput } from "@motivebox/ui";
import { adminApi, type AdminSession } from "../api.js";
import { FormError, messageOf, useSubmit } from "../shared.js";

const Frame: React.FC<{ title: string; intro: React.ReactNode; children: React.ReactNode }> = ({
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

const SIGNED_OUT: AdminSession = { step: "signed_out", email: null, role: null };

const EmailField: React.FC<{ value: string; onChange: (value: string) => void }> = ({
  value,
  onChange,
}) => (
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
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  </div>
);

/** Asks for a link by email. The answer never says whether the address is an operator's. */
const Forgot: React.FC<{
  email: string;
  onEmail: (email: string) => void;
  onBack: () => void;
}> = ({ email, onEmail, onBack }) => {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const form = useSubmit(async () => {
    await adminApi.forgotPassword(email);
    setSentTo(email);
  });
  const back = (
    <button type="button" className="mb-text-btn min-h-11" onClick={onBack}>
      Back to sign in
    </button>
  );
  if (sentTo) {
    return (
      <Frame
        title="Check your email"
        intro={
          <>
            If <strong className="break-words text-ink">{sentTo}</strong> belongs to an operator, the
            link is on its way. It can take a minute, and sometimes it lands in spam.
          </>
        }
      >
        <div className="flex flex-wrap justify-between gap-x-6 text-[15px]">
          <button type="button" className="mb-text-btn min-h-11" onClick={() => setSentTo(null)}>
            Use another address
          </button>
          {back}
        </div>
      </Frame>
    );
  }
  return (
    <Frame
      title="New password"
      intro="We send a link to your email. You still need your authenticator app to sign in. If you lost that too, get a new setup link from a super admin or from the server."
    >
      <form onSubmit={form.onSubmit}>
        <EmailField value={email} onChange={onEmail} />
        <FormError error={form.error} />
        <Submit busy={form.busy} label="Send the link" />
      </form>
      <div className="mt-6 text-[15px]">{back}</div>
    </Frame>
  );
};

const Password: React.FC<{ onNext: Next }> = ({ onNext }) => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [forgot, setForgot] = useState(false);
  const form = useSubmit(async () => onNext(await adminApi.login(email, password)));
  if (forgot) {
    return <Forgot email={email} onEmail={setEmail} onBack={() => setForgot(false)} />;
  }
  return (
    <Frame title="Sign in" intro="For Motivebox operators. Creators sign in to Studio.">
      <form onSubmit={form.onSubmit}>
        <EmailField value={email} onChange={setEmail} />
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
      <button
        type="button"
        className="mb-text-btn mt-6 min-h-11 text-[15px]"
        onClick={() => {
          setPassword("");
          setForgot(true);
        }}
      >
        Forgot your password?
      </button>
    </Frame>
  );
};

/** Opened from a link: the first password from a setup link, a later one from an emailed link. */
export const NewPassword: React.FC<{ token: string; first: boolean; onNext: Next }> = ({
  token,
  first,
  onNext,
}) => {
  const [password, setPassword] = useState("");
  const form = useSubmit(async () => onNext(await adminApi.setup(token, password)));
  return (
    <Frame
      title={first ? "Choose a password" : "New password"}
      intro={
        first
          ? "After this you connect an authenticator app."
          : "After this you enter the code from your authenticator app, as always."
      }
    >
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
      {first ? null : (
        <button
          type="button"
          className="mb-text-btn mt-6 min-h-11 text-[15px]"
          onClick={() => onNext(SIGNED_OUT)}
        >
          Back to sign in
        </button>
      )}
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
              .then(() => onNext(SIGNED_OUT))
          }
        >
          Use another account
        </button>
      </Frame>
    );
  }
  return <Password onNext={onNext} />;
};
