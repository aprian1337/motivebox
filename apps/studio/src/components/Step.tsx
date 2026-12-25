import React from "react";
import { Check } from "@phosphor-icons/react";
import { t } from "../lib/i18n.js";

/** One part of a page that is worked through from top to bottom. */
export const Step: React.FC<{
  id: string;
  title: string;
  hint: string;
  action?: React.ReactNode;
  progress?: number;
  error?: string | null;
  children: React.ReactNode;
}> = ({ id, title, hint, action, progress, error, children }) => (
  <section id={id} aria-label={title} className="mb-step">
    <h2>{title}</h2>
    <p className="mt-2 mb-6 max-w-[60ch] text-[15px] text-ink-secondary">{hint}</p>
    {children}
    {progress !== undefined ? (
      <div role="progressbar" aria-label={title} aria-valuenow={progress} className="mb-meter mt-6">
        <i style={{ width: `${Math.max(4, progress)}%` }} />
      </div>
    ) : null}
    {error ? (
      <p role="alert" className="mt-4 text-[15px] text-err">
        {error}
      </p>
    ) : null}
    {action ? <div className="mt-6 flex flex-wrap items-center gap-3">{action}</div> : null}
  </section>
);

export interface StepLink {
  id: string;
  label: string;
  done: boolean;
  /** Nothing waits for it, so it does not look like open work. */
  optional?: boolean;
}

/** The parts beside each other on wide screens: the way through them, then the parts. */
export const StepPage: React.FC<{ steps: StepLink[]; children: React.ReactNode }> = ({
  steps,
  children,
}) => (
  <div className="mx-auto grid w-full max-w-[1080px] flex-1 px-4 md:px-8 lg:grid-cols-[200px_minmax(0,1fr)] lg:gap-16">
    <nav aria-label={t("Steps")} className="hidden pt-12 lg:block">
      <ol className="sticky top-28 grid gap-1">
        {steps.map((step) => (
          <li key={step.id}>
            <a href={`#${step.id}`} className="flex min-h-11 items-center gap-3 font-semibold">
              <span
                className={`grid h-6 w-6 place-items-center rounded-full ${
                  step.done
                    ? "bg-ink text-canvas"
                    : `border-2 border-line-strong ${step.optional ? "border-dashed" : ""}`
                }`}
              >
                {step.done ? <Check size={13} weight="bold" aria-label={t("Done")} /> : null}
              </span>
              <span className={step.done ? "" : "text-ink-secondary"}>
                {step.label}
                {step.optional && !step.done ? (
                  <span className="block text-sm font-normal">{t("Optional")}</span>
                ) : null}
              </span>
            </a>
          </li>
        ))}
      </ol>
    </nav>
    <div className="min-w-0 max-w-[720px] pb-24">{children}</div>
  </div>
);
