import { LanguageSwitch } from "./LanguageSwitch.js";
import React from "react";
import { t, tx } from "../lib/i18n.js";
import { Lockup, SecretInput } from "@motivebox/ui";
import { Raka, type RakaExpression } from "./Raka.js";

/** The pages before Studio: a form, and the host on a film color who reacts to it. */
export const AccountLayout: React.FC<{
  title: string;
  intro: React.ReactNode;
  color: string;
  expression: RakaExpression;
  children: React.ReactNode;
}> = ({ title, intro, color, expression, children }) => (
  <div className="grid min-h-dvh lg:grid-cols-2">
    <div className="flex flex-col px-5 py-5 md:px-10 lg:py-8">
      <a href="/" className="self-start">
        <Lockup product="Studio" />
      </a>
      <main className="mx-auto my-auto w-full max-w-[400px] py-10">
        <h1 className="font-display text-[clamp(40px,5vw,56px)] leading-[0.98] font-extrabold tracking-[-0.045em]">
          {title}
        </h1>
        <p className="mt-4 mb-8 text-[17px] leading-relaxed text-ink-secondary">{intro}</p>
        {children}
      </main>
      <p className="mb-2 text-sm text-ink-secondary">
        {tx("By continuing you accept the {terms} and the {privacy}.", {
          terms: (
            <a href="/terms" className="font-semibold text-ink underline">
              {t("terms of service")}
            </a>
          ),
          privacy: (
            <a href="/privacy" className="font-semibold text-ink underline">
              {t("privacy policy")}
            </a>
          ),
        })}
      </p>
      <LanguageSwitch className="-ml-1" />
    </div>
    <div
      className="m-4 ml-0 hidden items-end justify-center overflow-hidden rounded-xl lg:flex"
      style={{ background: color }}
      aria-hidden="true"
    >
      <div className="w-[min(560px,86%)] pt-16">
        <Raka expression={expression} />
      </div>
    </div>
  </div>
);

export const FormError: React.FC<{ error: string | null }> = ({ error }) =>
  error ? (
    <p role="alert" className="mb-4 text-[15px] text-err">
      {error}
    </p>
  ) : null;

export const PasswordField: React.FC<{
  id: string;
  label: string;
  value: string;
  autoComplete: "current-password" | "new-password";
  hint?: string;
  onChange: (value: string) => void;
  onFocus?: () => void;
  onBlur?: () => void;
}> = ({ id, label, value, autoComplete, hint, onChange, onFocus, onBlur }) => (
  <div className="mb-field">
    <label className="mb-label" htmlFor={id}>
      {label}
      {hint ? <span id={`${id}-hint`}>{hint}</span> : null}
    </label>
    <SecretInput
      id={id}
      showLabel={t("Show password")}
      hideLabel={t("Hide password")}
      autoComplete={autoComplete}
      aria-describedby={hint ? `${id}-hint` : undefined}
      required
      minLength={autoComplete === "new-password" ? 10 : undefined}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onFocus={onFocus}
      onBlur={onBlur}
    />
  </div>
);
