import React from "react";

interface ErrorBoundaryProps {
  fallbackTitle?: string;
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : "Unexpected rendering error.",
    };
  }

  override componentDidCatch(error: unknown): void {
    // Keep console diagnostic visible for debugging without crashing the entire tab
    console.error("[Motivebox ErrorBoundary]", error);
  }

  override render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="flex min-h-[200px] flex-col items-center justify-center rounded-2xl border border-line bg-surface p-6 text-center text-ink"
        >
          <p className="text-sm font-semibold">
            {this.props.fallbackTitle ?? "Something went wrong while rendering this view."}
          </p>
          <p className="mt-1.5 max-w-md text-xs text-ink-secondary">{this.state.message}</p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, message: "" })}
            className="mt-4 rounded-full border border-line-strong bg-elevated px-4 py-1.5 text-xs font-semibold text-ink hover:border-accent"
          >
            Try again
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
