import React from "react";
import { t } from "../lib/i18n.js";

interface ErrorBoundaryProps {
  title?: string;
  /** Shown instead of the message, for parts of a page that are not worth one. */
  fallback?: React.ReactNode;
  /** Tries again by itself when this changes, such as when another page opens. */
  resetKey?: string;
  children: React.ReactNode;
}

/** Keeps an error in one part of the page from taking the rest down. */
export class ErrorBoundary extends React.Component<ErrorBoundaryProps, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  override componentDidCatch(error: unknown): void {
    console.error("[Motivebox]", error);
  }

  override componentDidUpdate(previous: ErrorBoundaryProps): void {
    if (this.state.failed && previous.resetKey !== this.props.resetKey) {
      this.setState({ failed: false });
    }
  }

  override render(): React.ReactNode {
    if (!this.state.failed) return this.props.children;
    if (this.props.fallback !== undefined) return this.props.fallback;
    return (
      <div
        role="alert"
        className="flex min-h-[200px] flex-col items-center justify-center p-6 text-center text-ink"
      >
        <p className="text-lg font-bold">
          {this.props.title ?? t("This part could not be shown.")}
        </p>
        <p className="mt-1.5 max-w-[44ch] text-[15px] text-ink-secondary">
          {t("Everything you saved is safe.")}
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <button
            type="button"
            onClick={() => this.setState({ failed: false })}
            className="mb-btn mb-btn-primary"
          >
            {t("Try again")}
          </button>
          <button type="button" onClick={() => window.location.reload()} className="mb-btn">
            {t("Reload the page")}
          </button>
        </div>
      </div>
    );
  }
}
